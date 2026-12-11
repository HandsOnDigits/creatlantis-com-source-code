import { Router } from 'express'
import { z } from 'zod'

import { mainQueryPool } from '../db/main-query.pool'
import { db } from '../../src/prisma/db'
import { getPublicObjectUrl } from '../storage/b2.client'
import { parseUserId } from './users.relationships.shared'

const router = Router()

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(24),
})

async function getPublicUsers(userIds: number[]): Promise<
  {
    id: number
    username: string
    name?: string
    tagline: string | null
    createdAt: string
    avatarUrl: string | null
  }[]
> {
  if (userIds.length === 0) return []

  const users = await mainQueryPool.query<{
    id: number
    username: string
    name: string | null
    nameIsPublic: boolean
    tagline: string | null
    createdAt: Date
  }>(
    `
      SELECT "id", "username", "name", "nameIsPublic", "tagline", "createdAt"
      FROM public."User"
      WHERE "id" = ANY($1::int[])
    `,
    [userIds],
  )

  const byId = new Map(users.rows.map((user) => [user.id, user]))

  return Promise.all(
    userIds.flatMap((id) => {
      const user = byId.get(id)
      if (!user) return []

      return [
        (async () => {
          const avatar = await db.orm.public.UserAvatar.where({
            userId: user.id,
            status: 'APPROVED',
          })
            .select('publicObjectKey')
            .first()

          return {
            id: user.id,
            username: user.username,
            ...(user.nameIsPublic && user.name !== null
              ? { name: user.name }
              : {}),
            tagline: user.tagline,
            createdAt: user.createdAt.toISOString(),
            avatarUrl: avatar?.publicObjectKey
              ? getPublicObjectUrl(avatar.publicObjectKey)
              : null,
          }
        })(),
      ]
    }),
  )
}

async function getRelationshipList(
  ownerId: number,
  page: number,
  limit: number,
  kind: 'friends' | 'watchers',
) {
  const offset = (page - 1) * limit

  const result =
    kind === 'friends'
      ? await mainQueryPool.query<{ id: number }>(
          `
            SELECT
              CASE
                WHEN fr."senderId" = $1 THEN fr."recipientId"
                ELSE fr."senderId"
              END AS id
            FROM public."FriendRequest" fr
            JOIN public."User" u
              ON u."id" = CASE
                WHEN fr."senderId" = $1 THEN fr."recipientId"
                ELSE fr."senderId"
              END
            WHERE
              fr."status" = 'ACCEPTED'
              AND (fr."senderId" = $1 OR fr."recipientId" = $1)
              AND NOT EXISTS (
                SELECT 1
                FROM public."UserBlock" b
                WHERE
                  (b."blockerId" = $1 AND b."blockedId" = u."id")
                  OR (b."blockerId" = u."id" AND b."blockedId" = $1)
              )
            ORDER BY u."username" ASC, u."id" ASC
            LIMIT $2 OFFSET $3
          `,
          [ownerId, limit + 1, offset],
        )
      : await mainQueryPool.query<{ id: number }>(
          `
            SELECT follower."id"
            FROM public."UserFollow" f
            JOIN public."User" follower
              ON follower."id" = f."followerId"
            WHERE
              f."followedId" = $1
              AND NOT EXISTS (
                SELECT 1
                FROM public."UserBlock" b
                WHERE
                  (b."blockerId" = $1 AND b."blockedId" = follower."id")
                  OR (b."blockerId" = follower."id" AND b."blockedId" = $1)
              )
            ORDER BY follower."username" ASC, follower."id" ASC
            LIMIT $2 OFFSET $3
          `,
          [ownerId, limit + 1, offset],
        )

  const hasMore = result.rows.length > limit
  const pageIds = result.rows.slice(0, limit).map((row) => row.id)

  return {
    data: await getPublicUsers(pageIds),
    pagination: { page, limit, hasMore },
  }
}

for (const kind of ['friends', 'watchers'] as const) {
  router.get('/:id/' + kind, async (req, res) => {
    const ownerId = parseUserId(req.params.id)
    const parsed = listQuerySchema.safeParse(req.query)

    if (ownerId === null) {
      return res.status(400).json({ error: 'Invalid user ID' })
    }

    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid list query' })
    }

    const exists = await mainQueryPool.query(
      'SELECT 1 FROM public."User" WHERE "id" = $1',
      [ownerId],
    )

    if ((exists.rowCount ?? 0) === 0) {
      return res.status(404).json({ error: 'User not found' })
    }

    return res.json({
      ...(await getRelationshipList(
        ownerId,
        parsed.data.page,
        parsed.data.limit,
        kind,
      )),
    })
  })
}

export default router
