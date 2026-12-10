import { mainQueryPool } from '../../db/main-query.pool'
import {
  deleteOriginalObject,
  deletePublicObject,
} from '../../storage/b2.client'
import { withMediaPublicationLock } from '../../storage/media-publication-lock'

const MEDIA_ORPHAN_GRACE_PERIOD = '5 minutes'

type OrphanCandidate = {
  id: string
  originalKey: string
  publicOriginalKey: string | null
}

type MediaVariantKeys = {
  objectKey: string
  publicObjectKey: string | null
}

type RejectedPostMedia = {
  mediaId: string
  userId: number
}

async function cleanupRejectedPosts(): Promise<void> {
  const usersResult = await mainQueryPool.query<{ userId: number }>(`
    SELECT DISTINCT p."authorId" AS "userId"
    FROM "Post" p
    WHERE p."publicationStatus" = 'REJECTED'
  `)

  let totalDeletedPosts = 0
  let totalDeletedMedia = 0

  for (const { userId } of usersResult.rows) {
    try {
      await withMediaPublicationLock(userId, async () => {
        // Collect media while holding the same lock used by post edits
        // and other operations that can add media references.
        const mediaResult = await mainQueryPool.query<{ mediaId: string }>(
          `
            SELECT DISTINCT pm."mediaId"
            FROM "Post" p
            INNER JOIN "PostMedia" pm ON pm."postId" = p.id
            WHERE p."authorId" = $1
              AND p."publicationStatus" = 'REJECTED'
          `,
          [userId],
        )

        const deletedResult = await mainQueryPool.query(
          `
            DELETE FROM "Post"
            WHERE "authorId" = $1
              AND "publicationStatus" = 'REJECTED'
          `,
          [userId],
        )

        const deleted = deletedResult.rowCount ?? 0
        totalDeletedPosts += deleted

        if (deleted > 0) {
          totalDeletedMedia += await deleteUnreferencedMedia(
            mediaResult.rows.map((row) => row.mediaId),
            userId,
          )
        }
      })
    } catch (error) {
      console.error(`Rejected-post cleanup failed for user ${userId}:`, error)
    }
  }

  if (totalDeletedPosts > 0) {
    console.log(`Deleted ${totalDeletedPosts} rejected posts`)
  }

  if (totalDeletedMedia > 0) {
    console.log(
      `Immediately deleted ${totalDeletedMedia} unreferenced rejected media records`,
    )
  }
}

async function deleteUnreferencedMedia(
  mediaIds: string[],
  userId: number,
): Promise<number> {
  let deletedCount = 0

  for (const mediaId of [...new Set(mediaIds)]) {
    const client = await mainQueryPool.connect()

    let candidate: OrphanCandidate | undefined
    let variants: MediaVariantKeys[] = []

    try {
      await client.query('BEGIN')

      const candidateResult = await client.query<OrphanCandidate>(
        `
          SELECT
            m.id,
            m."originalKey",
            m."publicOriginalKey"
          FROM "Media" m
          WHERE m.id = $1
            AND m."userId" = $2
            AND m.status = 'READY'
            AND m."folderId" IS NULL
          FOR UPDATE
        `,
        [mediaId, userId],
      )

      candidate = candidateResult.rows[0]

      if (!candidate) {
        await client.query('COMMIT')
        continue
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

      variants = variantsResult.rows

      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }

    if (!candidate) {
      continue
    }

    // Delete storage objects outside the database transaction.
    // If any deletion fails, the Media record remains for retry.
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

    // Recheck references and remove the database record.
    // The per-user publication lock remains held throughout this function.
    const deleteClient = await mainQueryPool.connect()

    try {
      await deleteClient.query('BEGIN')

      const deleteResult = await deleteClient.query(
        `
          DELETE FROM "Media" m
          WHERE m.id = $1
            AND m."userId" = $2
            AND m.status = 'READY'
            AND m."folderId" IS NULL
            AND NOT EXISTS (
              SELECT 1
              FROM "PostMedia" pm
              WHERE pm."mediaId" = m.id
            )
            AND NOT EXISTS (
              SELECT 1
              FROM "MediaReference" mr
              WHERE mr."mediaId" = m.id
            )
            AND NOT EXISTS (
              SELECT 1
              FROM "MediaDownloadReference" mdr
              WHERE mdr."mediaId" = m.id
            )
            AND NOT EXISTS (
              SELECT 1
              FROM "Folder" f
              WHERE f."thumbnailMediaId" = m.id
            )
            AND NOT EXISTS (
              SELECT 1
              FROM "Folder" f
              INNER JOIN "MediaReference" mr
                ON mr.id = f."thumbnailReferenceId"
              WHERE mr."mediaId" = m.id
            )
        `,
        [candidate.id, userId],
      )

      await deleteClient.query('COMMIT')

      if ((deleteResult.rowCount ?? 0) > 0) {
        deletedCount += 1
        console.log(`Deleted rejected media ${candidate.id}`)
      }
    } catch (error) {
      await deleteClient.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      deleteClient.release()
    }
  }

  return deletedCount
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
          OR EXISTS (
            SELECT 1
            FROM "Folder" f
            INNER JOIN "MediaReference" mr
              ON mr.id = f."thumbnailReferenceId"
            WHERE mr."mediaId" = m.id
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
    let candidate: OrphanCandidate | undefined
    let variants: MediaVariantKeys[] = []

    // Phase 1: inspect and lock the candidate in the database.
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
            AND m."orphanedAt" <= NOW() - ($2::interval)
          ORDER BY m."orphanedAt" ASC
          LIMIT 1
          FOR UPDATE SKIP LOCKED
        `,
        [userId, MEDIA_ORPHAN_GRACE_PERIOD],
      )

      candidate = candidateResult.rows[0]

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

      variants = variantsResult.rows

      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }

    if (!candidate) {
      continue
    }

    // Phase 2: delete storage objects outside the database transaction.
    // If deletion fails, the Media record remains available for retry.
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

    // Phase 3: recheck references and delete the database record.
    const deleteClient = await mainQueryPool.connect()

    try {
      await deleteClient.query('BEGIN')

      const deleteResult = await deleteClient.query(
        `
          DELETE FROM "Media" m
          WHERE m.id = $1
            AND m."userId" = $2
            AND m.status = 'READY'
            AND m."folderId" IS NULL
            AND m."orphanedAt" <= NOW() - ($3::interval)
            AND NOT EXISTS (
              SELECT 1
              FROM "PostMedia" pm
              WHERE pm."mediaId" = m.id
            )
            AND NOT EXISTS (
              SELECT 1
              FROM "MediaReference" mr
              WHERE mr."mediaId" = m.id
            )
            AND NOT EXISTS (
              SELECT 1
              FROM "MediaDownloadReference" mdr
              WHERE mdr."mediaId" = m.id
            )
            AND NOT EXISTS (
              SELECT 1
              FROM "Folder" f
              WHERE f."thumbnailMediaId" = m.id
            )
            AND NOT EXISTS (
              SELECT 1
              FROM "Folder" f
              INNER JOIN "MediaReference" mr
                ON mr.id = f."thumbnailReferenceId"
              WHERE mr."mediaId" = m.id
            )
        `,
        [candidate.id, userId, MEDIA_ORPHAN_GRACE_PERIOD],
      )

      await deleteClient.query('COMMIT')

      if ((deleteResult.rowCount ?? 0) > 0) {
        deletedCount += 1
        console.log(`Deleted orphaned media ${candidate.id}`)
      }
    } catch (error) {
      await deleteClient.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      deleteClient.release()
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
