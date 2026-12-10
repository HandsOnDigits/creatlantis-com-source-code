import { z } from 'zod'
import { Router } from 'express'
import { db } from '../../src/prisma/db'
import { mainQueryPool } from '../db/main-query.pool'
import { getFolderAffectedMediaIds } from '../storage/content-visibility.service'
import { reconcileMediaPublication } from '../storage/media-publication.service'

const router = Router()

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
