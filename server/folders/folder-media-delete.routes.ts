import { z } from 'zod'
import { Router } from 'express'
import { mainQueryPool } from '../db/main-query.pool'
import { deleteOriginalObject, deletePublicObject } from '../storage/b2.client'
import { withMediaPublicationLock } from '../storage/media-publication-lock'

const router = Router()

type MediaCandidate = {
  id: string
  originalKey: string
  publicOriginalKey: string | null
}

type MediaVariantKeys = {
  objectKey: string
  publicObjectKey: string | null
}

// Permanently delete media stored directly in the owner's Private References folder.
router.delete('/private-references/media/:id', async (req, res) => {
  const parsedId = z.string().uuid().safeParse(req.params.id)

  if (!parsedId.success) {
    return res.status(400).json({ error: 'Invalid media ID.' })
  }

  const userId = req.auth!.userId
  const mediaId = parsedId.data

  try {
    const result = await withMediaPublicationLock(userId, async () => {
      const client = await mainQueryPool.connect()

      let candidate: MediaCandidate | undefined
      let variants: MediaVariantKeys[] = []
      let blocked = false

      try {
        await client.query('BEGIN')

        const candidateResult = await client.query<MediaCandidate>(
          `
            SELECT m.id, m."originalKey", m."publicOriginalKey"
            FROM "Media" m
            INNER JOIN "Folder" f
              ON f.id = m."folderId"
            WHERE m.id = $1
              AND m."userId" = $2
              AND m.status = 'READY'
              AND f."ownerId" = $2
              AND f."systemType" = 'PRIVATE_REFERENCES'
            FOR UPDATE OF m
          `,
          [mediaId, userId],
        )

        candidate = candidateResult.rows[0]

        if (!candidate) {
          await client.query('COMMIT')
          return { deleted: false as const }
        }

        const referenceResult = await client.query<{ referenced: boolean }>(
          `
            SELECT (
              EXISTS (
                SELECT 1
                FROM "PostMedia" pm
                WHERE pm."mediaId" = m.id
              )
              OR EXISTS (
                SELECT 1
                FROM "MediaReference" mr
                WHERE mr."mediaId" = m.id
              )
              OR EXISTS (
                SELECT 1
                FROM "MediaDownloadReference" mdr
                WHERE mdr."mediaId" = m.id
              )
              OR EXISTS (
                SELECT 1
                FROM "Folder" f
                WHERE f."thumbnailMediaId" = m.id
              )
            ) AS referenced
            FROM "Media" m
            WHERE m.id = $1
          `,
          [candidate.id],
        )

        blocked = referenceResult.rows[0]?.referenced ?? true

        if (blocked) {
          await client.query('COMMIT')
          return { deleted: false as const, blocked: true as const }
        }

        const variantsResult = await client.query<MediaVariantKeys>(
          `
            SELECT "objectKey", "publicObjectKey"
            FROM "MediaVariant"
            WHERE "mediaId" = $1
          `,
          [candidate.id],
        )

        variants = variantsResult.rows

        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined)
        throw error
      } finally {
        client.release()
      }

      if (!candidate || blocked) {
        return { deleted: false as const, blocked }
      }

      // Delete storage objects before deleting the database record.
      // If storage deletion fails, the Media record remains for retry.
      await deleteOriginalObject(candidate.originalKey)

      for (const variant of variants) {
        await deleteOriginalObject(variant.objectKey)
      }

      if (candidate.publicOriginalKey) {
        await deletePublicObject(candidate.publicOriginalKey)
      }

      for (const variant of variants) {
        if (variant.publicObjectKey) {
          await deletePublicObject(variant.publicObjectKey)
        }
      }

      const deleteClient = await mainQueryPool.connect()

      try {
        await deleteClient.query('BEGIN')

        const deleteResult = await deleteClient.query(
          `
            DELETE FROM "Media" m
            USING "Folder" f
            WHERE m.id = $1
              AND m."userId" = $2
              AND m.status = 'READY'
              AND m."folderId" = f.id
              AND f."ownerId" = $2
              AND f."systemType" = 'PRIVATE_REFERENCES'
              AND NOT EXISTS (
                SELECT 1 FROM "PostMedia" pm
                WHERE pm."mediaId" = m.id
              )
              AND NOT EXISTS (
                SELECT 1 FROM "MediaReference" mr
                WHERE mr."mediaId" = m.id
              )
              AND NOT EXISTS (
                SELECT 1 FROM "MediaDownloadReference" mdr
                WHERE mdr."mediaId" = m.id
              )
              AND NOT EXISTS (
                SELECT 1 FROM "Folder" thumbnailFolder
                WHERE thumbnailFolder."thumbnailMediaId" = m.id
              )
          `,
          [candidate.id, userId],
        )

        await deleteClient.query('COMMIT')

        return {
          deleted: (deleteResult.rowCount ?? 0) > 0,
        }
      } catch (error) {
        await deleteClient.query('ROLLBACK').catch(() => undefined)
        throw error
      } finally {
        deleteClient.release()
      }
    })

    if (result.blocked) {
      return res.status(409).json({
        error:
          'Media is still used by a post, reference, download link, or folder thumbnail.',
      })
    }

    if (!result.deleted) {
      return res.status(404).json({ error: 'Media not found.' })
    }

    return res.json({
      data: {
        mediaId,
        deleted: true,
      },
    })
  } catch (error) {
    console.error(
      'Failed to permanently delete Private References media:',
      error,
    )
    return res.status(500).json({ error: 'Failed to delete media.' })
  }
})

export default router
