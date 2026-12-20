import { db } from '../../src/prisma/db'

const CLEANUP_INTERVAL_MS = 15 * 60 * 1000
const ACCOUNT_EXPIRY_MS = 24 * 60 * 60 * 1000
const BATCH_SIZE = 100

let accountCleanupRunning = false
let inviteKeyCleanupRunning = false

export async function cleanupUnverifiedAccounts(): Promise<void> {
  if (accountCleanupRunning) return

  accountCleanupRunning = true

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
    accountCleanupRunning = false
  }
}

export async function cleanupExpiredInviteKeys(): Promise<void> {
  if (inviteKeyCleanupRunning) return

  inviteKeyCleanupRunning = true

  try {
    const now = new Date().toISOString()
    let deletedCount = 0

    while (true) {
      let batchDeleted = 0

      for (let i = 0; i < BATCH_SIZE; i++) {
        const deleted = await db.transaction(async (tx) => {
          const inviteKey = await tx.orm.public.InviteKey.where(
            (key, { fns }) =>
              fns.and(key.expiresAt.isNotNull(), key.expiresAt.lte(now)),
          )
            .orderBy((key) => key.expiresAt.asc())
            .forUpdate({ skipLocked: true })
            .first()

          if (!inviteKey) return false

          return tx.orm.public.InviteKey.where({
            id: inviteKey.id,
            expiresAt: inviteKey.expiresAt,
          }).delete()
        })

        if (!deleted) break

        batchDeleted++
        deletedCount++
      }

      if (batchDeleted === 0) break
    }

    if (deletedCount > 0) {
      console.log(`Cleaned up ${deletedCount} expired invite keys.`)
    }
  } catch (error) {
    console.error('Failed to clean up expired invite keys:', error)
  } finally {
    inviteKeyCleanupRunning = false
  }
}

export function startAccountCleanup(): void {
  void cleanupUnverifiedAccounts()
  void cleanupExpiredInviteKeys()

  const timer = setInterval(() => {
    void cleanupUnverifiedAccounts()
    void cleanupExpiredInviteKeys()
  }, CLEANUP_INTERVAL_MS)

  timer.unref()
}
