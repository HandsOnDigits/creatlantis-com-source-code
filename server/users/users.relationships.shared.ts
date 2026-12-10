import { mainQueryPool } from '../db/main-query.pool'
import type { PoolClient } from 'pg'

export type MainQueryClient = PoolClient

export function parseUserId(
  value: string | string[] | undefined,
): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    return null
  }

  const id = Number(value)
  return Number.isSafeInteger(id) ? id : null
}

// Serialize relationship changes for a pair of users.
export async function withLockedUserPair<T>(
  firstId: number,
  secondId: number,
  work: (client: MainQueryClient) => Promise<T>,
): Promise<{ found: boolean; value?: T }> {
  const client = await mainQueryPool.connect()

  try {
    await client.query('BEGIN')

    const locked = await client.query(
      `
        SELECT "id"
        FROM public."User"
        WHERE "id" = ANY($1::int[])
        ORDER BY "id"
        FOR UPDATE
      `,
      [[firstId, secondId]],
    )

    if ((locked.rowCount ?? 0) !== 2) {
      await client.query('ROLLBACK')
      return { found: false }
    }

    const value = await work(client)

    await client.query('COMMIT')
    return { found: true, value }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function hasBlockBetween(
  client: MainQueryClient,
  firstId: number,
  secondId: number,
): Promise<boolean> {
  const result = await client.query(
    `
      SELECT 1
      FROM public."UserBlock"
      WHERE
        ("blockerId" = $1 AND "blockedId" = $2)
        OR ("blockerId" = $2 AND "blockedId" = $1)
      LIMIT 1
    `,
    [firstId, secondId],
  )

  return (result.rowCount ?? 0) > 0
}
