import { Router } from 'express'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'

import { mainQueryPool } from '../db/main-query.pool'
import { requireAuth, optionalAuth } from '../auth/auth.middleware'

const router = Router()

function parsePostId(value: string | string[] | undefined): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    return null
  }

  const id = Number(value)
  return Number.isSafeInteger(id) ? id : null
}

const ratingSchema = z.object({
  rating: z.number().int().min(1).max(5),
})

// Create or update the authenticated user's rating.
router.put('/:id/rating', requireAuth, async (req, res) => {
  const postId = parsePostId(req.params.id)

  if (postId === null) {
    return res.status(400).json({ error: 'Invalid post ID' })
  }

  const parsed = ratingSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Rating must be an integer between 1 and 5',
    })
  }

  const userId = req.auth!.userId

  const post = await mainQueryPool.query(
    `
    SELECT "id"
    FROM public."Post"
    WHERE "id" = $1
      AND "publicationStatus" = 'APPROVED'
    LIMIT 1
    `,
    [postId],
  )

  if (post.rowCount === 0) {
    return res.status(404).json({ error: 'Post not found' })
  }

  const result = await mainQueryPool.query<{
    postId: number
    userId: number
    rating: number
    createdAt: Date
    updatedAt: Date
  }>(
    `
    INSERT INTO public."PostRating" (
      "postId",
      "userId",
      "rating",
      "updatedAt"
    )
    VALUES ($1, $2, $3, NOW())
    ON CONFLICT ("postId", "userId")
    DO UPDATE SET
      "rating" = EXCLUDED."rating",
      "updatedAt" = NOW()
    RETURNING
      "postId",
      "userId",
      "rating",
      "createdAt",
      "updatedAt"
    `,
    [postId, userId, parsed.data.rating],
  )

  return res.json({
    data: result.rows[0],
  })
})

// Remove the authenticated user's rating.
router.delete('/:id/rating', requireAuth, async (req, res) => {
  const postId = parsePostId(req.params.id)

  if (postId === null) {
    return res.status(400).json({ error: 'Invalid post ID' })
  }

  await mainQueryPool.query(
    `
    DELETE FROM public."PostRating"
    WHERE "postId" = $1
      AND "userId" = $2
    `,
    [postId, req.auth!.userId],
  )

  return res.status(204).send()
})

async function isApprovedPost(postId: number): Promise<boolean> {
  const result = await mainQueryPool.query(
    `
    SELECT 1
    FROM public."Post"
    WHERE "id" = $1
      AND "publicationStatus" = 'APPROVED'
    LIMIT 1
    `,
    [postId],
  )

  return result.rowCount !== 0
}

// Add the authenticated user's favorite.
router.put('/:id/favorite', requireAuth, async (req, res) => {
  const postId = parsePostId(req.params.id)

  if (postId === null) {
    return res.status(400).json({ error: 'Invalid post ID' })
  }

  if (!(await isApprovedPost(postId))) {
    return res.status(404).json({ error: 'Post not found' })
  }

  await mainQueryPool.query(
    `
    INSERT INTO public."PostFavorite" ("postId", "userId")
    VALUES ($1, $2)
    ON CONFLICT ("postId", "userId") DO NOTHING
    `,
    [postId, req.auth!.userId],
  )

  return res.status(204).send()
})

// Remove the authenticated user's favorite.
router.delete('/:id/favorite', requireAuth, async (req, res) => {
  const postId = parsePostId(req.params.id)

  if (postId === null) {
    return res.status(400).json({ error: 'Invalid post ID' })
  }

  await mainQueryPool.query(
    `
    DELETE FROM public."PostFavorite"
    WHERE "postId" = $1
      AND "userId" = $2
    `,
    [postId, req.auth!.userId],
  )

  return res.status(204).send()
})

// Record one unique authenticated view.
router.post('/:id/view', optionalAuth, async (req, res) => {
  const postId = parsePostId(req.params.id)

  if (postId === null) {
    return res.status(400).json({ error: 'Invalid post ID' })
  }

  const post = await mainQueryPool.query(
    `
    SELECT "authorId"
    FROM public."Post"
    WHERE "id" = $1
      AND "publicationStatus" = 'APPROVED'
    LIMIT 1
    `,
    [postId],
  )

  if (post.rowCount === 0) {
    return res.status(404).json({ error: 'Post not found' })
  }

  // Don't count the author's own views.
  if (req.auth && post.rows[0].authorId === req.auth.userId) {
    return res.json({ data: { counted: false } })
  }

  if (!req.auth) {
    return res.json({ data: { counted: false } })
  }

  const result = await mainQueryPool.query(
    `
    INSERT INTO public."PostView" (
      "id",
      "postId",
      "userId",
      "viewerKey"
    )
    VALUES ($1, $2, $3, $4)
    ON CONFLICT ("postId", "viewerKey") DO NOTHING
    RETURNING "id"
    `,
    [randomUUID(), postId, req.auth.userId, `user:${req.auth.userId}`],
  )

  return res.json({
    data: {
      counted: result.rowCount === 1,
    },
  })
})

router.get('/:id/feedback', optionalAuth, async (req, res) => {
  const postId = parsePostId(req.params.id)

  if (postId === null) {
    return res.status(400).json({ error: 'Invalid post ID' })
  }

  const result = await mainQueryPool.query<{
    averageRating: string | null
    ratingCount: string
    favoriteCount: string
    viewCount: string
    userRating: number | null
    isFavorited: boolean
  }>(
    `
    SELECT
      (
        SELECT AVG("rating")::text
        FROM public."PostRating"
        WHERE "postId" = $1
      ) AS "averageRating",
      (
        SELECT COUNT(*)::text
        FROM public."PostRating"
        WHERE "postId" = $1
      ) AS "ratingCount",
      (
        SELECT COUNT(*)::text
        FROM public."PostFavorite"
        WHERE "postId" = $1
      ) AS "favoriteCount",
      (
        SELECT COUNT(*)::text
        FROM public."PostView"
        WHERE "postId" = $1
          AND "userId" IS DISTINCT FROM (
            SELECT "authorId"
            FROM public."Post"
            WHERE "id" = $1
          )
      ) AS "viewCount",
      (
        SELECT "rating"
        FROM public."PostRating"
        WHERE "postId" = $1
          AND "userId" = $2
      ) AS "userRating",
      EXISTS (
        SELECT 1
        FROM public."PostFavorite"
        WHERE "postId" = $1
          AND "userId" = $2
      ) AS "isFavorited"
    FROM public."Post"
    WHERE "id" = $1
      AND "publicationStatus" = 'APPROVED'
    `,
    [postId, req.auth?.userId ?? null],
  )

  if (result.rowCount === 0) {
    return res.status(404).json({ error: 'Post not found' })
  }

  const feedback = result.rows[0]

  return res.json({
    data: {
      averageRating:
        feedback.averageRating === null ? null : Number(feedback.averageRating),
      ratingCount: Number(feedback.ratingCount),
      favoriteCount: Number(feedback.favoriteCount),
      viewCount: Number(feedback.viewCount),
      userRating: feedback.userRating,
      isFavorited: feedback.isFavorited,
    },
  })
})

export default router
