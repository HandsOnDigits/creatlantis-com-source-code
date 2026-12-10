import { Router } from 'express'
import { z } from 'zod'

import { mainQueryPool } from '../db/main-query.pool'
import { db } from '../../src/prisma/db'
import { getPublicObjectUrl } from '../storage/b2.client'

const router = Router()

const userDirectoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(24),
  sort: z.enum(['newest', 'oldest', 'alphabetical']).default('newest'),
  search: z.string().trim().min(1).max(50).optional(),
})

// Browse public users.
router.get('/', async (req, res) => {
  const parsed = userDirectoryQuerySchema.safeParse(req.query)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid directory query',
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    })
  }

  const { page, limit, sort, search } = parsed.data
  const offset = (page - 1) * limit

  const orderBy =
    sort === 'alphabetical'
      ? '"username" ASC, "id" ASC'
      : sort === 'oldest'
        ? '"createdAt" ASC, "id" ASC'
        : '"createdAt" DESC, "id" DESC'

  const result = await mainQueryPool.query<{
    id: number
    username: string
    name: string | null
    nameIsPublic: boolean
    tagline: string | null
    createdAt: Date
  }>(
    `
      SELECT
        "id",
        "username",
        "name",
        "nameIsPublic",
        "tagline",
        "createdAt"
      FROM public."User"
      WHERE (
        $1::text IS NULL
        OR strpos(lower("username"), lower($1)) > 0
      )
      ORDER BY ${orderBy}
      LIMIT $2
      OFFSET $3
    `,
    [search ?? null, limit + 1, offset],
  )

  const users = result.rows
  const hasMore = users.length > limit
  const pageUsers = users.slice(0, limit)

  const data = await Promise.all(
    pageUsers.map(async (user) => {
      const avatar = await db.orm.public.UserAvatar.where({
        userId: user.id,
        status: 'APPROVED',
      })
        .select('publicObjectKey')
        .first()

      return {
        id: user.id,
        username: user.username,
        ...(user.nameIsPublic && user.name !== null ? { name: user.name } : {}),
        tagline: user.tagline,
        createdAt: user.createdAt.toISOString(),
        avatarUrl: avatar?.publicObjectKey
          ? getPublicObjectUrl(avatar.publicObjectKey)
          : null,
      }
    }),
  )

  return res.json({
    data,
    pagination: {
      page,
      limit,
      hasMore,
    },
  })
})

export default router
