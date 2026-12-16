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
    thumbnailPostId: z.number().int().positive().nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided.',
  })
  .refine(
    (data) =>
      !(
        data.thumbnailPostId != null &&
        (data.thumbnailMediaId != null || data.thumbnailReferenceId != null)
      ),
    {
      message: 'Select either a journal or media thumbnail, not both.',
    },
  )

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
      thumbnailPostId: number | null
    }>(
      `
      SELECT
        "id",
        "visibility",
        "systemType",
        "thumbnailMediaId",
        "thumbnailPostId"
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

    if (parsed.data.thumbnailPostId) {
      const thumbnailPostResult = await client.query(
        `
        SELECT "id"
        FROM public."Post"
        WHERE "id" = $1
          AND "authorId" = $2
          AND "type" = 'JOURNAL'
        `,
        [parsed.data.thumbnailPostId, userId],
      )

      if (thumbnailPostResult.rowCount === 0) {
        await client.query('ROLLBACK')
        transactionStarted = false
        return res.status(400).json({
          error: 'Thumbnail must be a journal owned by you.',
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

    const selectingJournal =
      parsed.data.thumbnailPostId !== null &&
      parsed.data.thumbnailPostId !== undefined

    if (parsed.data.thumbnailPostId !== undefined) {
      values.push(parsed.data.thumbnailPostId)
      updates.push(`"thumbnailPostId" = $${values.length}`)
    } else if (parsed.data.thumbnailMediaId !== undefined) {
      // Selecting or clearing media removes the journal selection.
      updates.push('"thumbnailPostId" = NULL')
    }

    if (selectingJournal) {
      // A journal thumbnail replaces any existing media thumbnail.
      updates.push('"thumbnailMediaId" = NULL')
      updates.push('"thumbnailReferenceId" = NULL')
    } else {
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
        'thumbnailPostId',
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

export default router
