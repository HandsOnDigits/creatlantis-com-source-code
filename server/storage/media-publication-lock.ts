import { mainQueryPool } from '../db/main-query.pool'

export async function withMediaPublicationLock<T>(
  userId: number,
  operation: () => Promise<T>,
): Promise<T> {
  const lockClient = await mainQueryPool.connect()
  let advisoryLockAcquired = false
  let destroyLockClient = false

  try {
    await lockClient.query('SELECT pg_advisory_lock($1, $2)', [
      124657902,
      userId,
    ])
    advisoryLockAcquired = true

    return await operation()
  } finally {
    if (advisoryLockAcquired) {
      try {
        const result = await lockClient.query<{ unlocked: boolean }>(
          'SELECT pg_advisory_unlock($1, $2) AS unlocked',
          [124657902, userId],
        )

        if (!result.rows[0]?.unlocked) {
          destroyLockClient = true
        }
      } catch (error) {
        console.error('Failed to release media publication lock:', error)
        destroyLockClient = true
      }
    }

    lockClient.release(destroyLockClient)
  }
}
