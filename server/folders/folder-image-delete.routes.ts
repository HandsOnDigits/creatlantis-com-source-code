import { z } from 'zod'
import { Router } from 'express'
import { mainQueryPool } from '../db/main-query.pool'
import { deleteOriginalObject, deletePublicObject } from '../storage/b2.client'
import { withMediaPublicationLock } from '../storage/media-publication-lock'

const router = Router()

type ImagePost = {
  id: number
}

type MediaCandidate = {
  id: string
  originalKey: string
  publicOriginalKey: string | null
}

type MediaVariantKeys = {
  objectKey: string
  publicObjectKey: string | null
}

// Permanently delete an IMAGE post stored directly in Private References,
// including its attached media and all stored original/variant files.
router.delete('/private-references/images/:id', async (req, res) => {
  const parsedId = z.coerce.number().int().positive().safeParse(req.params.id)

  if (!parsedId.success) {
    return res.status(400).json({ error: 'Invalid image post ID.' })
  }

  const userId = req.auth!.userId
  const postId = parsedId.data

  try {
    const result = await withMediaPublicationLock(userId, async () => {
      const client = await mainQueryPool.connect()

      let media: MediaCandidate[] = []
      let variants: MediaVariantKeys[] = []
      let blocked = false

      try {
        await client.query('BEGIN')

        const postResult = await client.query<ImagePost>(
          `
            SELECT p.id
            FROM "Post" p
            INNER JOIN "Folder" f
              ON f.id = p."folderId"
            WHERE p.id = $1
              AND p."authorId" = $2
              AND p.type = 'IMAGE'
              AND f."ownerId" = $2
              AND f."systemType" = 'PRIVATE_REFERENCES'
            FOR UPDATE OF p
          `,
          [postId, userId],
        )

        if (!postResult.rows[0]) {
          await client.query('COMMIT')
          client.release()
          return { deleted: false as const }
        }

        const mediaResult = await client.query<MediaCandidate>(
          `
            SELECT m.id, m."originalKey", m."publicOriginalKey"
            FROM "PostMedia" pm
            INNER JOIN "Media" m
              ON m.id = pm."mediaId"
              WHERE pm."postId" = $1
                AND m."userId" = $2
                AND m.status = 'READY'
                AND (
                  m."folderId" IS NULL
                  OR m."folderId" = (
                    SELECT p."folderId"
                    FROM "Post" p
                    WHERE p.id = $1
                  )
                )
            ORDER BY m.id
            FOR UPDATE OF m
          `,
          [postId, userId],
        )

        media = mediaResult.rows

        const attachmentCountResult = await client.query<{ count: string }>(
          `
            SELECT COUNT(*)::text AS count
            FROM "PostMedia"
            WHERE "postId" = $1
          `,
          [postId],
        )

        if (
          Number(attachmentCountResult.rows[0]?.count ?? 0) !== media.length
        ) {
          await client.query('COMMIT')
          client.release()
          return { deleted: false as const, invalidMedia: true as const }
        }

        if (media.length > 0) {
          const mediaIds = media.map((item) => item.id)

          const referenceResult = await client.query<{ referenced: boolean }>(
            `
              SELECT EXISTS (
                SELECT 1
                FROM "PostMedia" pm
                WHERE pm."mediaId" = ANY($1::text[])
                  AND pm."postId" <> $2
              )
              OR EXISTS (
                SELECT 1
                FROM "MediaReference" mr
                WHERE mr."mediaId" = ANY($1::text[])
              )
              OR EXISTS (
                SELECT 1
                FROM "MediaDownloadReference" mdr
                WHERE mdr."mediaId" = ANY($1::text[])
              )
              OR EXISTS (
                SELECT 1
                FROM "Folder" f
                WHERE f."thumbnailMediaId" = ANY($1::text[])
              )
              OR EXISTS (
                SELECT 1
                FROM "ProfileCustomization" pc
                WHERE pc."backgroundMediaId" = ANY($1::text[])
              )
              OR EXISTS (
                SELECT 1
                FROM "Post" otherPost
                WHERE otherPost."thumbnailMediaId" = ANY($1::text[])
                  AND otherPost.id <> $2
              ) AS referenced
            `,
            [mediaIds, postId],
          )

          blocked = referenceResult.rows[0]?.referenced ?? true

          if (blocked) {
            await client.query('COMMIT')
            client.release()
            return { deleted: false as const, blocked: true as const }
          }

          const variantsResult = await client.query<MediaVariantKeys>(
            `
              SELECT "objectKey", "publicObjectKey"
              FROM "MediaVariant"
              WHERE "mediaId" = ANY($1::text[])
            `,
            [mediaIds],
          )

          variants = variantsResult.rows
        }

        // Keep the transaction and row locks open while storage is deleted.
        // Foreign-key references to these media rows must wait.
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined)
        client.release()
        throw error
      }

      try {
        for (const item of media) {
          await deleteOriginalObject(item.originalKey)
        }

        for (const variant of variants) {
          await deleteOriginalObject(variant.objectKey)
        }

        for (const item of media) {
          if (item.publicOriginalKey) {
            await deletePublicObject(item.publicOriginalKey)
          }
        }

        for (const variant of variants) {
          if (variant.publicObjectKey) {
            await deletePublicObject(variant.publicObjectKey)
          }
        }

        await client.query(
          `
            DELETE FROM "Post"
            WHERE id = $1
              AND "authorId" = $2
              AND type = 'IMAGE'
          `,
          [postId, userId],
        )

        if (media.length > 0) {
          await client.query(
            `
              DELETE FROM "Media"
              WHERE id = ANY($1::text[])
                AND "userId" = $2
                AND status = 'READY'
            `,
            [media.map((item) => item.id), userId],
          )
        }

        await client.query('COMMIT')

        return { deleted: true as const }
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined)
        throw error
      } finally {
        client.release()
      }
    })

    if (result.blocked) {
      return res.status(409).json({
        error:
          'The image uses media that is still referenced by another post, reference, download link, folder thumbnail, or profile background.',
      })
    }

    if (result.invalidMedia) {
      return res.status(409).json({
        error: 'The image has media that is not ready for permanent deletion.',
      })
    }

    if (!result.deleted) {
      return res.status(404).json({ error: 'Image post not found.' })
    }

    return res.json({
      data: {
        postId,
        deleted: true,
      },
    })
  } catch (error) {
    console.error(
      'Failed to permanently delete Private References image:',
      error,
    )
    return res.status(500).json({ error: 'Failed to delete image.' })
  }
})

export default router
