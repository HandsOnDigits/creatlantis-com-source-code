import { Router } from 'express'
import { z } from 'zod'
import { db } from '../../src/prisma/db'
import { mainQueryPool } from '../db/main-query.pool'
import { requireAuth } from '../auth/auth.middleware'

import { getFolderAffectedMediaIds } from '../storage/content-visibility.service'

import { reconcileMediaPublication } from '../storage/media-publication.service'

const router = Router()

router.use(requireAuth)

router.get('/', async (req, res) => {
  const userId = req.auth!.userId

  const folders = await db.orm.public.Folder.where({
    ownerId: userId,
  })
    .select(
      'id',
      'parentId',
      'name',
      'description',
      'visibility',
      'sortOrder',
      'createdAt',
      'updatedAt',
    )
    .orderBy((folder) => folder.sortOrder.asc())
    .all()

  res.json({ data: folders })
})

const createFolderSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).nullable().optional(),
  parentId: z.string().uuid().nullable().optional(),
  visibility: z.enum(['PRIVATE', 'PUBLIC']).default('PRIVATE'),
})

router.post('/', async (req, res) => {
  const parsed = createFolderSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid folder data.',
      details: parsed.error.flatten(),
    })
  }

  const userId = req.auth!.userId
  const { name, description, parentId, visibility } = parsed.data

  const client = await mainQueryPool.connect()
  let transactionStarted = false

  try {
    await client.query('BEGIN')
    transactionStarted = true

    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [
      124657902,
      userId,
    ])

    const parentResult = await client.query<{
      parentExists: boolean
      parentDepth: number
    }>(
      `
      WITH RECURSIVE parent_chain AS (
        SELECT
          "id",
          "parentId",
          1 AS depth
        FROM public."Folder"
        WHERE "id" = $1::text
          AND "ownerId" = $2
          AND $1::text IS NOT NULL

        UNION ALL

        SELECT
          parent."id",
          parent."parentId",
          parent_chain.depth + 1
        FROM public."Folder" parent
        INNER JOIN parent_chain
          ON parent."id" = parent_chain."parentId"
        WHERE parent."ownerId" = $2
      )
      SELECT
        CASE
          WHEN $1::text IS NULL THEN TRUE
          ELSE EXISTS (SELECT 1 FROM parent_chain)
        END AS "parentExists",
        COALESCE(
          (SELECT MAX(depth) FROM parent_chain),
          0
        )::int AS "parentDepth"
      `,
      [parentId ?? null, userId],
    )

    const parent = parentResult.rows[0]

    if (!parent.parentExists) {
      await client.query('ROLLBACK')
      transactionStarted = false
      return res.status(404).json({
        error: 'Parent folder not found.',
      })
    }

    if (parent.parentDepth + 1 > 12) {
      await client.query('ROLLBACK')
      transactionStarted = false
      return res.status(400).json({
        error: 'Creating this folder would exceed the maximum depth of 12.',
      })
    }

    const result = await client.query(
      `
      INSERT INTO public."Folder" (
        "ownerId",
        "parentId",
        "name",
        "description",
        "visibility",
        "sortOrder"
      )
      VALUES ($1, $2, $3, $4, $5, 0)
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
      [userId, parentId ?? null, name, description || null, visibility],
    )

    await client.query('COMMIT')
    transactionStarted = false

    return res.status(201).json({ data: result.rows[0] })
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK')
    }

    console.error('Failed to create folder:', error)
    return res.status(500).json({ error: 'Failed to create folder.' })
  } finally {
    client.release()
  }
})

const updateFolderSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    visibility: z.enum(['PRIVATE', 'PUBLIC']).optional(),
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

  try {
    await client.query('BEGIN')
    transactionStarted = true

    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [
      124657902,
      userId,
    ])

    const existingResult = await client.query<{
      id: string
      visibility: 'PRIVATE' | 'PUBLIC'
    }>(
      `
      SELECT "id", "visibility"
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
        'sortOrder',
        'createdAt',
        'updatedAt',
      )
      .first()

    return res.json({ data: folder })
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK').catch(() => undefined)
    }

    console.error('Failed to update folder:', error)
    return res.status(500).json({ error: 'Failed to update folder.' })
  } finally {
    client.release()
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

  const client = await mainQueryPool.connect()
  let transactionStarted = false

  try {
    await client.query('BEGIN')
    transactionStarted = true

    // Serialize folder moves belonging to this user.
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [
      124657902,
      userId,
    ])

    const hierarchyResult = await client.query<{
      folderExists: boolean
      destinationExists: boolean
      createsCycle: boolean
      subtreeDepth: number
      destinationDepth: number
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
        )::int AS "destinationDepth"
      `,
      [folderId, parentId, userId],
    )

    const hierarchy = hierarchyResult.rows[0]

    if (!hierarchy.folderExists) {
      await client.query('ROLLBACK')
      transactionStarted = false
      return res.status(404).json({ error: 'Folder not found.' })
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

    return res.json({ data: result.rows[0] })
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK')
    }

    console.error('Failed to move folder:', error)
    return res.status(500).json({ error: 'Failed to move folder.' })
  } finally {
    client.release()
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
  let transactionStarted = false

  try {
    await client.query('BEGIN')
    transactionStarted = true

    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [
      124657902,
      userId,
    ])

    const deleted = await db.transaction(async (tx) => {
      const folder = await tx.orm.public.Folder.where({
        id: folderId,
        ownerId: userId,
      })
        .select('id', 'parentId')
        .first()

      if (!folder) {
        return false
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

    await client.query('COMMIT')
    transactionStarted = false

    if (!deleted) {
      return res.status(404).json({ error: 'Folder not found.' })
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
    if (transactionStarted) {
      await client.query('ROLLBACK').catch(() => undefined)
    }

    console.error('Failed to delete folder:', error)
    return res.status(500).json({ error: 'Failed to delete folder.' })
  } finally {
    client.release()
  }
})

export default router
