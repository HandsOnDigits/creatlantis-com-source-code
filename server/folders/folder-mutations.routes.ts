import { Router } from 'express'
import { z } from 'zod'
import { db } from '../../src/prisma/db'
import { mainQueryPool } from '../db/main-query.pool'
import { getFolderAffectedMediaIds } from '../storage/content-visibility.service'
import { reconcileMediaPublication } from '../storage/media-publication.service'

const router = Router()
const updateFolderSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    visibility: z.enum(['PRIVATE', 'PUBLIC']).optional(),
    thumbnailMediaId: z.string().uuid().nullable().optional(),
    thumbnailReferenceId: z.string().uuid().nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided.',
  })

router.patch('/:id', async (req, res) => {
  const folderId = req.params.id

  if (
    typeof folderId !== 'string' ||
    !z.string().uuid().safeParse(folderId).success
  ) {
    return res.status(400).json({ error: 'Invalid folder ID.' })
  }

  const parsed = updateFolderSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid folder update.',
      details: parsed.error.flatten(),
    })
  }

  const userId = req.auth!.userId
  const client = await mainQueryPool.connect()
  let transactionStarted = false
  let advisoryLockAcquired = false
  let destroyClient = false

  try {
    await client.query('SELECT pg_advisory_lock($1, $2)', [124657902, userId])
    advisoryLockAcquired = true

    await client.query('BEGIN')
    transactionStarted = true

    const existingResult = await client.query<{
      id: string
      visibility: 'PRIVATE' | 'PUBLIC'
      systemType: 'PRIVATE_REFERENCES' | null
      thumbnailMediaId: string | null
    }>(
      `
      SELECT "id", "visibility", "systemType", "thumbnailMediaId"
        FROM public."Folder"
          WHERE "id" = $1 AND "ownerId" = $2
        FOR UPDATE
      `,
      [folderId, userId],
    )

    const existingFolder = existingResult.rows[0]

    if (!existingFolder) {
      await client.query('ROLLBACK')
      transactionStarted = false
      return res.status(404).json({ error: 'Folder not found.' })
    }

    if (existingFolder.systemType === 'PRIVATE_REFERENCES') {
      await client.query('ROLLBACK')
      transactionStarted = false
      return res.status(403).json({
        error: 'The Private References folder cannot be modified.',
      })
    }

    if (parsed.data.thumbnailMediaId) {
      const thumbnailResult = await client.query(
        `
        SELECT "id"
        FROM public."Media"
        WHERE "id" = $1
          AND "userId" = $2
          AND "status" = 'READY'
        `,
        [parsed.data.thumbnailMediaId, userId],
      )

      if (thumbnailResult.rowCount === 0) {
        await client.query('ROLLBACK')
        transactionStarted = false
        return res.status(400).json({
          error: 'Thumbnail must be ready media owned by you.',
        })
      }
    }

    const nextThumbnailMediaId =
      parsed.data.thumbnailMediaId !== undefined
        ? parsed.data.thumbnailMediaId
        : existingFolder.thumbnailMediaId

    if (parsed.data.thumbnailReferenceId) {
      if (!nextThumbnailMediaId) {
        await client.query('ROLLBACK')
        transactionStarted = false
        return res.status(400).json({
          error: 'A thumbnail reference requires a thumbnail media item.',
        })
      }

      const referenceResult = await client.query(
        `
        SELECT "id"
        FROM public."MediaReference"
        WHERE "id" = $1
          AND "ownerId" = $2
          AND "mediaId" = $3
          AND "revokedAt" IS NULL
          AND ("expiresAt" IS NULL OR "expiresAt" > NOW())
        `,
        [parsed.data.thumbnailReferenceId, userId, nextThumbnailMediaId],
      )

      if (referenceResult.rowCount === 0) {
        await client.query('ROLLBACK')
        transactionStarted = false
        return res.status(400).json({
          error:
            'Thumbnail reference must be active, unexpired, and belong to the selected media.',
        })
      }
    }

    const nextVisibility = parsed.data.visibility ?? existingFolder.visibility

    const updates: string[] = []
    const values: unknown[] = [folderId, userId]

    if (parsed.data.name !== undefined) {
      values.push(parsed.data.name)
      updates.push(`"name" = $${values.length}`)
    }

    if (parsed.data.description !== undefined) {
      values.push(parsed.data.description)
      updates.push(`"description" = $${values.length}`)
    }

    if (parsed.data.visibility !== undefined) {
      values.push(parsed.data.visibility)
      updates.push(`"visibility" = $${values.length}`)
    }

    if (parsed.data.thumbnailMediaId !== undefined) {
      values.push(parsed.data.thumbnailMediaId)
      updates.push(`"thumbnailMediaId" = $${values.length}`)
    }

    if (
      parsed.data.thumbnailReferenceId !== undefined ||
      (parsed.data.thumbnailMediaId !== undefined &&
        parsed.data.thumbnailMediaId !== existingFolder.thumbnailMediaId)
    ) {
      values.push(parsed.data.thumbnailReferenceId ?? null)
      updates.push(`"thumbnailReferenceId" = $${values.length}`)
    }

    if (updates.length > 0) {
      updates.push('"updatedAt" = NOW()')

      await client.query(
        `
        UPDATE public."Folder"
        SET ${updates.join(', ')}
        WHERE "id" = $1 AND "ownerId" = $2
        `,
        values,
      )
    }

    await client.query('COMMIT')
    transactionStarted = false

    const unlockResult = await client.query<{ unlocked: boolean }>(
      'SELECT pg_advisory_unlock($1, $2) AS unlocked',
      [124657902, userId],
    )

    advisoryLockAcquired = false

    if (!unlockResult.rows[0]?.unlocked) {
      destroyClient = true
      throw new Error(
        'Failed to release folder update lock before reconciliation.',
      )
    }

    if (existingFolder.visibility !== nextVisibility) {
      try {
        const mediaIds = await getFolderAffectedMediaIds(db, [folderId])

        for (const mediaId of mediaIds) {
          try {
            await reconcileMediaPublication(db, mediaId)
          } catch (publicationError) {
            console.error(
              `Failed to reconcile publication for media ${mediaId}:`,
              publicationError,
            )
          }
        }
      } catch (publicationError) {
        console.error(
          'Failed to retrieve folder media for publication reconciliation:',
          publicationError,
        )
      }
    }

    const folder = await db.orm.public.Folder.where({
      id: folderId,
      ownerId: userId,
    })
      .select(
        'id',
        'parentId',
        'name',
        'description',
        'visibility',
        'systemType',
        'sortOrder',
        'thumbnailMediaId',
        'createdAt',
        'updatedAt',
      )
      .first()

    return res.json({ data: folder })
  } catch (error) {
    console.error('Failed to update folder:', error)
    return res.status(500).json({ error: 'Failed to update folder.' })
  } finally {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK')
      } catch {
        destroyClient = true
      }
    }

    if (advisoryLockAcquired) {
      try {
        const result = await client.query<{ unlocked: boolean }>(
          'SELECT pg_advisory_unlock($1, $2) AS unlocked',
          [124657902, userId],
        )

        if (!result.rows[0]?.unlocked) {
          destroyClient = true
        }
      } catch (error) {
        console.error('Failed to release folder update lock:', error)
        destroyClient = true
      }
    }

    client.release(destroyClient)
  }
})

const moveFolderSchema = z.object({
  parentId: z.string().uuid().nullable(),
})

router.patch('/:id/move', async (req, res) => {
  const folderId = req.params.id

  if (
    typeof folderId !== 'string' ||
    !z.string().uuid().safeParse(folderId).success
  ) {
    return res.status(400).json({ error: 'Invalid folder ID.' })
  }

  const parsed = moveFolderSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid folder destination.',
      details: parsed.error.flatten(),
    })
  }

  const userId = req.auth!.userId
  const { parentId } = parsed.data
  let affectedMediaIds: string[] = []

  const client = await mainQueryPool.connect()
  let transactionStarted = false
  let advisoryLockAcquired = false
  let destroyClient = false

  try {
    await client.query('SELECT pg_advisory_lock($1, $2)', [124657902, userId])
    advisoryLockAcquired = true

    await client.query('BEGIN')
    transactionStarted = true

    const hierarchyResult = await client.query<{
      folderExists: boolean
      destinationExists: boolean
      createsCycle: boolean
      subtreeDepth: number
      destinationDepth: number
      systemType: 'PRIVATE_REFERENCES' | null
    }>(
      `
      WITH RECURSIVE subtree AS (
        SELECT
          "id",
          "parentId",
          0 AS relative_depth
        FROM public."Folder"
        WHERE "id" = $1
          AND "ownerId" = $3

        UNION ALL

        SELECT
          child."id",
          child."parentId",
          subtree.relative_depth + 1
        FROM public."Folder" child
        INNER JOIN subtree
          ON child."parentId" = subtree."id"
        WHERE child."ownerId" = $3
      ),
      destination_chain AS (
        SELECT
          "id",
          "parentId",
          1 AS depth
        FROM public."Folder"
        WHERE "id" = $2::text
          AND "ownerId" = $3
          AND $2::text IS NOT NULL

        UNION ALL

        SELECT
          parent."id",
          parent."parentId",
          destination_chain.depth + 1
        FROM public."Folder" parent
        INNER JOIN destination_chain
          ON parent."id" = destination_chain."parentId"
        WHERE parent."ownerId" = $3
      )
      SELECT
        EXISTS (
          SELECT 1 FROM subtree
        ) AS "folderExists",
        CASE
          WHEN $2::text IS NULL THEN TRUE
          ELSE EXISTS (
            SELECT 1 FROM destination_chain
          )
        END AS "destinationExists",
        EXISTS (
          SELECT 1
          FROM subtree
          WHERE "id" = $2::text
        ) AS "createsCycle",
        COALESCE(
          (SELECT MAX(relative_depth) FROM subtree),
          0
        )::int AS "subtreeDepth",
            COALESCE(
          (SELECT MAX(depth) FROM destination_chain),
          0
        )::int AS "destinationDepth",
        (
          SELECT "systemType"
          FROM public."Folder"
          WHERE "id" = $1
            AND "ownerId" = $3
        ) AS "systemType"
      `,
      [folderId, parentId, userId],
    )

    const hierarchy = hierarchyResult.rows[0]

    if (!hierarchy.folderExists) {
      await client.query('ROLLBACK')
      transactionStarted = false
      return res.status(404).json({ error: 'Folder not found.' })
    }

    if (hierarchy.systemType === 'PRIVATE_REFERENCES') {
      await client.query('ROLLBACK')
      transactionStarted = false
      return res.status(403).json({
        error: 'The Private References folder cannot be moved.',
      })
    }

    if (!hierarchy.destinationExists) {
      await client.query('ROLLBACK')
      transactionStarted = false
      return res.status(404).json({
        error: 'Destination folder not found.',
      })
    }

    if (hierarchy.createsCycle) {
      await client.query('ROLLBACK')
      transactionStarted = false
      return res.status(400).json({
        error:
          'A folder cannot be moved into itself or one of its descendants.',
      })
    }

    const resultingDepth =
      hierarchy.destinationDepth + 1 + hierarchy.subtreeDepth

    if (resultingDepth > 12) {
      await client.query('ROLLBACK')
      transactionStarted = false
      return res.status(400).json({
        error: 'Moving this folder would exceed the maximum depth of 12.',
      })
    }

    affectedMediaIds = await getFolderAffectedMediaIds(db, [folderId])

    const result = await client.query(
      `
      UPDATE public."Folder"
      SET
        "parentId" = $2,
        "updatedAt" = NOW()
      WHERE "id" = $1
        AND "ownerId" = $3
      RETURNING
        "id",
        "parentId",
        "name",
        "description",
        "visibility",
        "sortOrder",
        "createdAt",
        "updatedAt"
      `,
      [folderId, parentId, userId],
    )

    await client.query('COMMIT')
    transactionStarted = false

    const unlockResult = await client.query<{ unlocked: boolean }>(
      'SELECT pg_advisory_unlock($1, $2) AS unlocked',
      [124657902, userId],
    )

    advisoryLockAcquired = false

    if (!unlockResult.rows[0]?.unlocked) {
      destroyClient = true
      throw new Error(
        'Failed to release folder move lock before reconciliation.',
      )
    }

    for (const mediaId of affectedMediaIds) {
      try {
        await reconcileMediaPublication(db, mediaId)
      } catch (error) {
        console.error(
          `Failed to reconcile media ${mediaId} after moving folder ${folderId}:`,
          error,
        )
      }
    }

    return res.json({ data: result.rows[0] })
  } catch (error) {
    console.error('Failed to move folder:', error)
    return res.status(500).json({ error: 'Failed to move folder.' })
  } finally {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK')
      } catch {
        destroyClient = true
      }
    }

    if (advisoryLockAcquired) {
      try {
        const result = await client.query<{ unlocked: boolean }>(
          'SELECT pg_advisory_unlock($1, $2) AS unlocked',
          [124657902, userId],
        )

        if (!result.rows[0]?.unlocked) {
          destroyClient = true
        }
      } catch (error) {
        console.error('Failed to release folder move lock:', error)
        destroyClient = true
      }
    }

    client.release(destroyClient)
  }
})

router.delete('/:id', async (req, res) => {
  const folderId = req.params.id

  if (
    typeof folderId !== 'string' ||
    !z.string().uuid().safeParse(folderId).success
  ) {
    return res.status(400).json({ error: 'Invalid folder ID.' })
  }

  const userId = req.auth!.userId

  let affectedMediaIds: string[] = []
  const client = await mainQueryPool.connect()
  let advisoryLockAcquired = false
  let destroyClient = false

  try {
    await client.query('SELECT pg_advisory_lock($1, $2)', [124657902, userId])
    advisoryLockAcquired = true

    const deleted = await db.transaction(async (tx) => {
      const folder = await tx.orm.public.Folder.where({
        id: folderId,
        ownerId: userId,
      })
        .select('id', 'parentId', 'systemType')
        .first()

      if (!folder) {
        return false
      }

      if (folder.systemType === 'PRIVATE_REFERENCES') {
        return 'protected' as const
      }

      affectedMediaIds = await getFolderAffectedMediaIds(tx, [folderId])

      const parentId = folder.parentId

      await tx.orm.public.Folder.where({
        parentId: folderId,
        ownerId: userId,
      }).update({ parentId })

      await tx.orm.public.Post.where({
        folderId,
        authorId: userId,
      }).update({ folderId: parentId })

      await tx.orm.public.Media.where({
        folderId,
        userId,
      }).update({ folderId: parentId })

      await tx.orm.public.Folder.where({
        id: folderId,
        ownerId: userId,
      }).delete()

      return true
    })

    if (deleted === 'protected') {
      return res.status(403).json({
        error: 'The Private References folder cannot be deleted.',
      })
    }

    if (!deleted) {
      return res.status(404).json({ error: 'Folder not found.' })
    }

    const unlockResult = await client.query<{ unlocked: boolean }>(
      'SELECT pg_advisory_unlock($1, $2) AS unlocked',
      [124657902, userId],
    )

    advisoryLockAcquired = false

    if (!unlockResult.rows[0]?.unlocked) {
      destroyClient = true
      throw new Error(
        'Failed to release folder delete lock before reconciliation.',
      )
    }

    for (const mediaId of affectedMediaIds) {
      try {
        await reconcileMediaPublication(db, mediaId)
      } catch (publicationError) {
        console.error(
          `Failed to reconcile publication for media ${mediaId}:`,
          publicationError,
        )
      }
    }

    return res.json({ success: true })
  } catch (error) {
    console.error('Failed to delete folder:', error)
    return res.status(500).json({ error: 'Failed to delete folder.' })
  } finally {
    if (advisoryLockAcquired) {
      try {
        const result = await client.query<{ unlocked: boolean }>(
          'SELECT pg_advisory_unlock($1, $2) AS unlocked',
          [124657902, userId],
        )

        if (!result.rows[0]?.unlocked) {
          destroyClient = true
        }
      } catch (error) {
        console.error('Failed to release folder deletion lock:', error)
        destroyClient = true
      }
    }

    client.release(destroyClient)
  }
})


export default router

