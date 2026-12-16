import { mainQueryPool } from '../server/db/main-query.pool'

async function main() {
  const result = await mainQueryPool.query(
    `
      SELECT
        f."id",
        f."ownerId",
        f."thumbnailMediaId",
        f."thumbnailReferenceId",
        mr."ownerId" AS "referenceOwnerId",
        mr."variantId",
        mr."revokedAt",
        mr."expiresAt",
        m."userId" AS "mediaOwnerId",
        m."status" AS "mediaStatus",
        mv."format" AS "variantFormat",
        mv."publicObjectKey" AS "variantPublicObjectKey",
        mv."size" AS "variantSize"
      FROM public."Folder" f
      LEFT JOIN public."MediaReference" mr
        ON mr."id" = f."thumbnailReferenceId"
      LEFT JOIN public."Media" m
        ON m."id" = f."thumbnailMediaId"
      LEFT JOIN public."MediaVariant" mv
        ON mv."id" = mr."variantId"
       AND mv."mediaId" = f."thumbnailMediaId"
      WHERE f."id" = $1
    `,
    ['377df3bc-98bb-46d7-9e1c-98b6da94e982'],
  )

  console.log(JSON.stringify(result.rows, null, 2))
}

main()
  .catch(console.error)
  .finally(() => mainQueryPool.end())
