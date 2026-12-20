import { db } from '../../src/prisma/db'

const CLEANUP_INTERVAL_MS = 15 * 60 * 1000
const ACCOUNT_EXPIRY_MS = 24 * 60 * 60 * 1000
const BATCH_SIZE = 100

let cleanupRunning = false

export async function cleanupUnverifiedAccounts(): Promise<void> {
  if (cleanupRunning) return

  cleanupRunning = true

  try {
    const cutoff = new Date(Date.now() - ACCOUNT_EXPIRY_MS).toISOString()
    let deletedCount = 0

    while (true) {
      let batchDeleted = 0

      for (let i = 0; i < BATCH_SIZE; i++) {
        const deleted = await db.transaction(async (tx) => {
          const user = await tx.orm.public.User.where((u, { fns }) =>
            fns.and(u.emailVerifiedAt.isNull(), u.createdAt.lte(cutoff)),
          )
            .orderBy((u) => u.createdAt.asc())
            .forUpdate({ skipLocked: true })
            .first()

          if (!user) return false

          // These relations do not currently cascade on user deletion.
          // An unverified account should not have been able to create them.
          const [post, media] = await Promise.all([
            tx.orm.public.Post.where({ authorId: user.id })
              .select('id')
              .first(),

            tx.orm.public.Media.where({ userId: user.id }).select('id').first(),
          ])

          if (post || media) {
            console.error(
              `Skipping expired unverified account ${user.id}: unexpected posts or media exist.`,
            )
            return false
          }

          return tx.orm.public.User.where({
            id: user.id,
            emailVerifiedAt: null,
            createdAt: user.createdAt,
          }).delete()
        })

        if (!deleted) break

        batchDeleted++
        deletedCount++
      }

      if (batchDeleted === 0) break
    }

    if (deletedCount > 0) {
      console.log(
        `Cleaned up ${deletedCount} unverified accounts older than 24 hours.`,
      )
    }
  } catch (error) {
    console.error('Failed to clean up unverified accounts:', error)
  } finally {
    cleanupRunning = false
  }
}

export function startAccountCleanup(): void {
  void cleanupUnverifiedAccounts()

  const timer = setInterval(() => {
    void cleanupUnverifiedAccounts()
  }, CLEANUP_INTERVAL_MS)

  timer.unref()
}
