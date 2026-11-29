import { db } from '../../src/prisma/db'

const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000
const BATCH_SIZE = 100

let cleanupRunning = false

export async function cleanupReadNotifications(): Promise<void> {
  if (cleanupRunning) return

  cleanupRunning = true

  try {
    const cutoff = new Date(Date.now() - RETENTION_MS).toISOString()
    let deletedCount = 0

    while (true) {
      let batchDeleted = 0

      for (let i = 0; i < BATCH_SIZE; i++) {
        const notification = await db.orm.public.Notification.where(
          (n, { fns }) => fns.and(n.readAt.isNotNull(), n.readAt.lte(cutoff)),
        )
          .orderBy((n) => n.readAt.asc())
          .first()

        if (!notification) break

        const deleted = await db.orm.public.Notification.where({
          id: notification.id,
          readAt: notification.readAt,
        }).delete()

        if (deleted) {
          batchDeleted++
          deletedCount++
        }
      }

      if (batchDeleted === 0) break
    }

    if (deletedCount > 0) {
      console.log(`Cleaned up ${deletedCount} read notifications`)
    }
  } catch (error) {
    console.error('Failed to clean up read notifications:', error)
  } finally {
    cleanupRunning = false
  }
}

export function startNotificationCleanup(): void {
  void cleanupReadNotifications()

  const timer = setInterval(() => {
    void cleanupReadNotifications()
  }, CLEANUP_INTERVAL_MS)

  timer.unref()
}
