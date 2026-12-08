import { mainQueryPool } from '../../db/main-query.pool'
import {
  deleteOriginalObject,
  deletePublicObject,
} from '../../storage/b2.client'
import { withMediaPublicationLock } from '../../storage/media-publication-lock'

const MEDIA_ORPHAN_GRACE_PERIOD = '24 hours'

type OrphanCandidate = {
  id: string
  originalKey: string
  publicOriginalKey: string | null
}

type MediaVariantKeys = {
  objectKey: string
  publicObjectKey: string | null
}

async function cleanupRejectedPosts(): Promise<void> {
  const result = await mainQueryPool.query(`
    DELETE FROM "Post"
    WHERE "publicationStatus" = 'REJECTED'
  `)

  const deleted = result.rowCount ?? 0

  if (deleted > 0) {
    console.log(`Deleted ${deleted} rejected posts`)
  }
}

async function markOrphanedMedia(userId: number): Promise<void> {
  await mainQueryPool.query(
    `
      UPDATE "Media" AS m
      SET "orphanedAt" = CASE
        WHEN
          m."folderId" IS NOT NULL
          OR EXISTS (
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
        THEN NULL
        ELSE COALESCE(m."orphanedAt", NOW())
      END
      WHERE m."userId" = $1
        AND m.status = 'READY'
    `,
    [userId],
  )
}

async function deleteExpiredOrphanedMedia(userId: number): Promise<number> {
  let deletedCount = 0

  while (true) {
    const client = await mainQueryPool.connect()

    try {
      await client.query('BEGIN')

      const candidateResult = await client.query<OrphanCandidate>(
        `
          SELECT
            m.id,
            m."originalKey",
            m."publicOriginalKey"
          FROM "Media" m
          WHERE m."userId" = $1
            AND m.status = 'READY'
            AND m."folderId" IS NULL
            AND m."orphanedAt" <=
              NOW() - ($2::interval)
          ORDER BY m."orphanedAt" ASC
          LIMIT 1
          FOR UPDATE SKIP LOCKED
        `,
        [userId, MEDIA_ORPHAN_GRACE_PERIOD],
      )

      const candidate = candidateResult.rows[0]

      if (!candidate) {
        await client.query('COMMIT')
        break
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
            OR EXISTS (
              SELECT 1
              FROM "Folder" f
              INNER JOIN "MediaReference" mr
                ON mr.id = f."thumbnailReferenceId"
              WHERE mr."mediaId" = m.id
            )
          ) AS referenced
          FROM "Media" m
          WHERE m.id = $1
        `,
        [candidate.id],
      )

      if (referenceResult.rows[0]?.referenced) {
        await client.query(
          `
            UPDATE "Media"
            SET "orphanedAt" = NULL
            WHERE id = $1
          `,
          [candidate.id],
        )

        await client.query('COMMIT')
        continue
      }

      const variantsResult = await client.query<MediaVariantKeys>(
        `
          SELECT "objectKey", "publicObjectKey"
          FROM "MediaVariant"
          WHERE "mediaId" = $1
        `,
        [candidate.id],
      )

      // Delete staging objects first. These operations are idempotent:
      // missing B2 objects are treated as already deleted.
      await deleteOriginalObject(candidate.originalKey)

      for (const variant of variantsResult.rows) {
        await deleteOriginalObject(variant.objectKey)
      }

      // Delete the public copies, if the media was published.
      if (candidate.publicOriginalKey) {
        await deletePublicObject(candidate.publicOriginalKey)
      }

      for (const variant of variantsResult.rows) {
        if (variant.publicObjectKey) {
          await deletePublicObject(variant.publicObjectKey)
        }
      }

      await client.query(
        `
          DELETE FROM "Media"
          WHERE id = $1
        `,
        [candidate.id],
      )

      await client.query('COMMIT')

      deletedCount += 1
      console.log(`Deleted orphaned media ${candidate.id}`)
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }

  return deletedCount
}

export async function cleanupOrphanedMedia(): Promise<void> {
  const usersResult = await mainQueryPool.query<{ userId: number }>(`
    SELECT DISTINCT "userId"
    FROM "Media"
    WHERE status = 'READY'
  `)

  let totalDeleted = 0

  for (const { userId } of usersResult.rows) {
    try {
      await withMediaPublicationLock(userId, async () => {
        await markOrphanedMedia(userId)

        totalDeleted += await deleteExpiredOrphanedMedia(userId)
      })
    } catch (error) {
      console.error(`Orphaned media cleanup failed for user ${userId}:`, error)
    }
  }

  if (totalDeleted > 0) {
    console.log(`Orphaned media cleanup deleted ${totalDeleted} media records`)
  }
}

export { cleanupRejectedPosts }
