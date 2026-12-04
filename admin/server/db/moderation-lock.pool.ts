import { Pool } from 'pg'

const databaseUrl = process.env['MAIN_DATABASE_URL']

if (!databaseUrl) {
  throw new Error('MAIN_DATABASE_URL is not configured.')
}

const databaseName = decodeURIComponent(
  new URL(databaseUrl).pathname.replace(/^\/+/, ''),
)

if (databaseName !== 'creatlantis') {
  throw new Error('Admin moderation lock pool must connect to creatlantis.')
}

export const moderationLockPool = new Pool({
  connectionString: databaseUrl,
  max: 3,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 5000,
  statement_timeout: 5000,
  query_timeout: 6000,
  application_name: 'creatlantis-admin-moderation-lock',
})

export async function closeModerationLockPool(): Promise<void> {
  await moderationLockPool.end()
}
