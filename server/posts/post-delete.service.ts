import { db } from '../../src/prisma/db'
import { mainQueryPool } from '../db/main-query.pool'
import { withMediaPublicationLock } from '../storage/media-publication-lock'

export async function deletePost(
  publicId: string,
  userId: number,
): Promise<boolean> {
  return withMediaPublicationLock(userId, async () => {
    const mediaIds = await db.transaction(async (tx) => {
      const post = await tx.orm.public.Post.where({
        publicId,
        authorId: userId,
      })
        .select('id')
        .first()

      if (!post) {
        return null
      }

      const postMedia = await tx.orm.public.PostMedia.where({
        postId: post.id,
      }).all()

      await tx.orm.public.Post.where({
        id: post.id,
        authorId: userId,
      }).delete()

      return postMedia.map((item) => item.mediaId)
    })

    if (mediaIds === null) {
      return false
    }

    // Mark newly unreferenced media for the existing 24-hour cleanup.
    if (mediaIds.length > 0) {
      await mainQueryPool.query(
        `
          UPDATE "Media" AS m
          SET "orphanedAt" = CASE
            WHEN
              m."folderId" IS NOT NULL
              OR EXISTS (
                SELECT 1 FROM "PostMedia" pm
                WHERE pm."mediaId" = m.id
              )
              OR EXISTS (
                SELECT 1 FROM "MediaReference" mr
                WHERE mr."mediaId" = m.id
              )
              OR EXISTS (
                SELECT 1 FROM "MediaDownloadReference" mdr
                WHERE mdr."mediaId" = m.id
              )
              OR EXISTS (
                SELECT 1 FROM "Folder" f
                WHERE f."thumbnailMediaId" = m.id
              )
            THEN NULL
            ELSE COALESCE(m."orphanedAt", NOW())
          END
          WHERE m.id = ANY($1::text[])
            AND m."userId" = $2
            AND m.status = 'READY'
        `,
        [mediaIds, userId],
      )
    }

    return true
  })
}
