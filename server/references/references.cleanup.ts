import { db } from '../../src/prisma/db'

const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000
const BATCH_SIZE = 100

let cleanupRunning = false

export async function cleanupExpiredReferences(): Promise<void> {
  if (cleanupRunning) return

  cleanupRunning = true

  try {
    const cutoff = new Date(Date.now() - RETENTION_MS).toISOString()
    let deletedCount = 0

    while (true) {
      let batchDeleted = 0

      for (let i = 0; i < BATCH_SIZE; i++) {
        const reference = await db.orm.public.MediaReference.where(
          (r, { fns }) =>
            fns.and(r.expiresAt.isNotNull(), r.expiresAt.lte(cutoff)),
        )
          .orderBy((r) => r.expiresAt.asc())
          .first()

        if (!reference) break

        const deleted = await db.orm.public.MediaReference.where({
          id: reference.id,
          expiresAt: reference.expiresAt,
        }).delete()

        if (deleted) {
          batchDeleted++
          deletedCount++
        }
      }

      if (batchDeleted === 0) break
    }

    if (deletedCount > 0) {
      console.log(`Cleaned up ${deletedCount} expired references`)
    }
  } catch (error) {
    console.error('Failed to clean up expired references:', error)
  } finally {
    cleanupRunning = false
  }
}

export function startReferenceCleanup(): void {
  void cleanupExpiredReferences()

  const timer = setInterval(() => {
    void cleanupExpiredReferences()
  }, CLEANUP_INTERVAL_MS)

  timer.unref()
}
