import { Router } from 'express'
import { z } from 'zod'
import { db } from '../../src/prisma/db'
import { mainQueryPool } from '../db/main-query.pool'
import { getFolderAffectedMediaIds } from '../storage/content-visibility.service'
import { reconcileMediaPublication } from '../storage/media-publication.service'

const router = Router()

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

export default router
