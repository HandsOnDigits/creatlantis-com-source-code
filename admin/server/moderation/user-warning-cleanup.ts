import { mainDb } from '../../src/prisma/main-db'

const BATCH_SIZE = 100

export async function cleanupRevokedUserWarnings(): Promise<void> {
  const query = mainDb.raw.sql`
    WITH stale_warnings AS (
      SELECT "id"
      FROM "public"."UserWarning"
      WHERE
        "revokedAt" IS NOT NULL
        AND "revokedAt" < NOW() - INTERVAL '30 days'
      ORDER BY "revokedAt" ASC
      LIMIT ${BATCH_SIZE}
      FOR UPDATE SKIP LOCKED
    ),
    deleted_warnings AS (
      DELETE FROM "public"."UserWarning" AS warning
      USING stale_warnings
      WHERE warning."id" = stale_warnings."id"
      RETURNING 1
    )
    SELECT COUNT(*)::int AS "deletedCount"
    FROM deleted_warnings
  `.returnsRow({
    deletedCount: 'pg/int4@1',
  }).build()

  const result = await mainDb.query(query)

  console.log('[User warning cleanup] Completed:', result)
}
