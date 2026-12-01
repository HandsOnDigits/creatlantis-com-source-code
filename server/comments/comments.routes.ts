import { Router } from 'express'
import { z } from 'zod'

import { mainQueryPool } from '../db/main-query.pool'
import { requireAuth, optionalAuth } from '../auth/auth.middleware'
import { createNotification } from '../notifications/notifications.service'
import { renderContent } from '../utils/rendering'
import { getPublicObjectUrl } from '../storage/b2.client'

const router = Router()

type CommentTarget = {
  column: 'postId' | 'profileId'
  id: number
  ownerId: number
  notificationType: 'POST_COMMENT' | 'PROFILE_COMMENT' | 'COMMENT_REPLY'
  notificationTitle: string
}

type CommentRow = {
  id: number
  authorId: number
  username: string
  name: string | null
  nameIsPublic: boolean
  publicObjectKey: string | null
  parentId: number | null
  content: string
  createdAt: Date
  editedAt: Date | null
  deletedAt: Date | null
  likeCount: number
  likedByMe: boolean
}

const commentSchema = z.object({
  content: z.string().trim().min(1).max(10_000),
  parentId: z.number().int().positive().optional(),
})

const updateCommentSchema = z.object({
  content: z.string().trim().min(1).max(10_000),
})

function parseId(value: string | string[] | undefined): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    return null
  }

  const id = Number(value)
  return Number.isSafeInteger(id) ? id : null
}

function parsePage(value: unknown, fallback: number, maximum: number): number {
  const parsed = Number(value)

  if (!Number.isInteger(parsed) || parsed < 1) {
    return fallback
  }

  return Math.min(parsed, maximum)
}

function serializeComment(row: CommentRow) {
  const deleted = row.deletedAt !== null

  return {
    id: row.id,
    author: {
      id: row.authorId,
      username: row.username,
      name: row.nameIsPublic ? row.name : null,
      avatarUrl: row.publicObjectKey
        ? getPublicObjectUrl(row.publicObjectKey)
        : null,
    },
    parentId: row.parentId,
    content: deleted ? '' : row.content,
    contentHtml: deleted
      ? ''
      : renderContent(row.content, { context: 'comment' }),
    isDeleted: deleted,
    createdAt: row.createdAt,
    editedAt: row.editedAt,
    likeCount: row.likeCount,
    likedByMe: row.likedByMe,
  }
}

const commentSelect = `
  SELECT
    c."id",
    c."authorId",
    u."username",
    u."name",
    u."nameIsPublic",
    ua."publicObjectKey",
    c."parentId",
    c."content",
    c."createdAt",
    c."editedAt",
    c."deletedAt",
    (
      SELECT COUNT(*)::int
      FROM public."CommentLike" cl
      WHERE cl."commentId" = c."id"
    ) AS "likeCount",
    EXISTS (
      SELECT 1
      FROM public."CommentLike" my_like
      WHERE my_like."commentId" = c."id"
        AND my_like."userId" = $2
    ) AS "likedByMe"
  FROM public."Comment" c
  INNER JOIN public."User" u
    ON u."id" = c."authorId"
  LEFT JOIN public."UserAvatar" ua
    ON ua."userId" = u."id"
    AND ua."status" = 'APPROVED'
    AND ua."publicObjectKey" IS NOT NULL
`

async function loadComments(
  target: CommentTarget,
  userId: number | null,
  page: number,
  limit: number,
  sort: 'newest' | 'oldest',
) {
  const offset = (page - 1) * limit
  const direction = sort === 'oldest' ? 'ASC' : 'DESC'
  const targetColumn = target.column

  const [rootsResult, countResult] = await Promise.all([
    mainQueryPool.query<CommentRow>(
      `
      ${commentSelect}
      WHERE c."${targetColumn}" = $1
        AND c."parentId" IS NULL
      ORDER BY c."createdAt" ${direction}, c."id" ${direction}
      LIMIT $3 OFFSET $4
      `,
      [target.id, userId, limit, offset],
    ),
    mainQueryPool.query<{ count: number }>(
      `
      SELECT COUNT(*)::int AS count
      FROM public."Comment"
      WHERE "${targetColumn}" = $1
        AND "parentId" IS NULL
      `,
      [target.id],
    ),
  ])

  const roots = rootsResult.rows

  if (roots.length === 0) {
    return {
      comments: [],
      pagination: {
        page,
        limit,
        total: countResult.rows[0]?.count ?? 0,
        hasMore: false,
      },
    }
  }

  const rootIds = roots.map((comment) => comment.id)

  const repliesResult = await mainQueryPool.query<CommentRow>(
    `
    ${commentSelect}
    WHERE c."parentId" = ANY($1::int[])
    ORDER BY c."createdAt" ASC, c."id" ASC
    `,
    [rootIds, userId],
  )

  const repliesByParent = new Map<number, CommentRow[]>()

  for (const reply of repliesResult.rows) {
    if (reply.parentId === null) continue

    const existing = repliesByParent.get(reply.parentId) ?? []
    existing.push(reply)
    repliesByParent.set(reply.parentId, existing)
  }

  const comments = roots.map((root) => ({
    ...serializeComment(root),
    replies: (repliesByParent.get(root.id) ?? []).map(serializeComment),
  }))

  const total = countResult.rows[0]?.count ?? 0

  return {
    comments,
    pagination: {
      page,
      limit,
      total,
      hasMore: offset + roots.length < total,
    },
  }
}

async function getPostTarget(postId: number): Promise<CommentTarget | null> {
  const result = await mainQueryPool.query<{ id: number; authorId: number }>(
    `
    SELECT "id", "authorId"
    FROM public."Post"
    WHERE "id" = $1
      AND "publicationStatus" = 'APPROVED'
    LIMIT 1
    `,
    [postId],
  )

  const post = result.rows[0]
  if (!post) return null

  return {
    column: 'postId',
    id: post.id,
    ownerId: post.authorId,
    notificationType: 'POST_COMMENT',
    notificationTitle: 'New comment on your post',
  }
}

async function getProfileTarget(
  username: string,
): Promise<CommentTarget | null> {
  if (!/^[a-zA-Z0-9_]+$/.test(username)) {
    return null
  }

  const result = await mainQueryPool.query<{ id: number }>(
    `
    SELECT "id"
    FROM public."User"
    WHERE LOWER("username") = LOWER($1)
    LIMIT 1
    `,
    [username],
  )

  const profile = result.rows[0]
  if (!profile) return null

  return {
    column: 'profileId',
    id: profile.id,
    ownerId: profile.id,
    notificationType: 'PROFILE_COMMENT',
    notificationTitle: 'New comment on your profile',
  }
}

async function createComment(
  req: Parameters<Parameters<typeof router.post>[1]>[0],
  res: Parameters<Parameters<typeof router.post>[1]>[1],
  target: CommentTarget,
) {
  const parsed = commentSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Comment must contain between 1 and 10000 characters',
    })
  }

  const authorId = req.auth!.userId
  const { content, parentId } = parsed.data

  let recipientId = target.ownerId
  let notificationType = target.notificationType
  let notificationTitle = target.notificationTitle

  if (parentId !== undefined) {
    const parentResult = await mainQueryPool.query<{
      id: number
      authorId: number
      parentId: number | null
    }>(
      `
      SELECT "id", "authorId", "parentId"
      FROM public."Comment"
      WHERE "id" = $1
        AND "${target.column}" = $2
        AND "deletedAt" IS NULL
      LIMIT 1
      `,
      [parentId, target.id],
    )

    const parent = parentResult.rows[0]

    if (!parent) {
      return res.status(404).json({ error: 'Parent comment not found' })
    }

    if (parent.parentId !== null) {
      return res.status(400).json({
        error: 'Replies can only be made to top-level comments',
      })
    }

    recipientId = parent.authorId
    notificationType = 'COMMENT_REPLY'
    notificationTitle = 'New reply to your comment'
  }

  const result = await mainQueryPool.query<{ id: number }>(
    `
    INSERT INTO public."Comment" (
      "authorId",
      "${target.column}",
      "parentId",
      "content",
      "updatedAt"
    )
    VALUES ($1, $2, $3, $4, NOW())
    RETURNING "id"
    `,
    [authorId, target.id, parentId ?? null, content],
  )

  const commentId = result.rows[0]!.id

  await createNotification({
    recipientId,
    actorId: authorId,
    type: notificationType,
    title: notificationTitle,
    message: content.slice(0, 200),
    data: {
      commentId,
      ...(target.column === 'postId'
        ? { postId: target.id }
        : { profileId: target.id }),
    },
  })

  return res.status(201).json({
    data: {
      id: commentId,
      content,
      contentHtml: renderContent(content, { context: 'comment' }),
      parentId: parentId ?? null,
      createdAt: new Date(),
    },
  })
}

// List comments on an approved post.
router.get('/posts/:id', optionalAuth, async (req, res) => {
  const postId = parseId(req.params.id)

  if (postId === null) {
    return res.status(400).json({ error: 'Invalid post ID' })
  }

  const target = await getPostTarget(postId)

  if (!target) {
    return res.status(404).json({ error: 'Post not found' })
  }

  const page = parsePage(req.query.page, 1, 1_000_000)
  const limit = parsePage(req.query.limit, 20, 50)
  const sort = req.query.sort === 'oldest' ? 'oldest' : 'newest'

  const data = await loadComments(
    target,
    req.auth?.userId ?? null,
    page,
    limit,
    sort,
  )

  return res.json({ data })
})

// Add a comment to an approved post.
router.post('/posts/:id', requireAuth, async (req, res) => {
  const postId = parseId(req.params.id)

  if (postId === null) {
    return res.status(400).json({ error: 'Invalid post ID' })
  }

  const target = await getPostTarget(postId)

  if (!target) {
    return res.status(404).json({ error: 'Post not found' })
  }

  return createComment(req, res, target)
})

// List comments on a public profile.
router.get('/profiles/:username', optionalAuth, async (req, res) => {
  const username = req.params.username

  if (typeof username !== 'string') {
    return res.status(400).json({ error: 'Invalid username' })
  }

  const target = await getProfileTarget(username)

  if (!target) {
    return res.status(404).json({ error: 'Profile not found' })
  }

  const page = parsePage(req.query.page, 1, 1_000_000)
  const limit = parsePage(req.query.limit, 20, 50)
  const sort = req.query.sort === 'oldest' ? 'oldest' : 'newest'

  const data = await loadComments(
    target,
    req.auth?.userId ?? null,
    page,
    limit,
    sort,
  )

  return res.json({ data })
})

// Add a comment to a profile.
router.post('/profiles/:username', requireAuth, async (req, res) => {
  const username = req.params.username

  if (typeof username !== 'string') {
    return res.status(400).json({ error: 'Invalid username' })
  }

  const target = await getProfileTarget(username)

  if (!target) {
    return res.status(404).json({ error: 'Profile not found' })
  }

  return createComment(req, res, target)
})

// Edit an existing comment. Only its author can edit it.
router.patch('/:id', requireAuth, async (req, res) => {
  const commentId = parseId(req.params.id)

  if (commentId === null) {
    return res.status(400).json({ error: 'Invalid comment ID' })
  }

  const parsed = updateCommentSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Comment must contain between 1 and 10000 characters',
    })
  }

  const result = await mainQueryPool.query(
    `
    UPDATE public."Comment"
    SET
      "content" = $1,
      "editedAt" = NOW(),
      "updatedAt" = NOW()
    WHERE "id" = $2
      AND "authorId" = $3
      AND "deletedAt" IS NULL
    RETURNING "id", "content", "editedAt"
    `,
    [parsed.data.content, commentId, req.auth!.userId],
  )

  if (result.rowCount === 0) {
    return res.status(404).json({
      error: 'Comment not found or you cannot edit it',
    })
  }

  const comment = result.rows[0]

  return res.json({
    data: {
      ...comment,
      contentHtml: renderContent(comment.content, { context: 'comment' }),
    },
  })
})

// Soft-delete a comment. Permanently remove the thread when all its comments are deleted.
router.delete('/:id', requireAuth, async (req, res) => {
  const commentId = parseId(req.params.id)

  if (commentId === null) {
    return res.status(400).json({ error: 'Invalid comment ID' })
  }

  const client = await mainQueryPool.connect()
  let transactionStarted = false

  try {
    await client.query('BEGIN')
    transactionStarted = true

    // Find the thread root. Replies share their parent's root.
    const initialResult = await client.query<{
      id: number
      parentId: number | null
    }>(
      `
      SELECT "id", "parentId"
      FROM public."Comment"
      WHERE "id" = $1
      `,
      [commentId],
    )

    const initialComment = initialResult.rows[0]

    if (!initialComment) {
      await client.query('ROLLBACK')
      transactionStarted = false
      return res.status(404).json({
        error: 'Comment not found or you cannot delete it',
      })
    }

    const rootId = initialComment.parentId ?? initialComment.id

    // Serialize deletions within this thread.
    const rootResult = await client.query(
      `
      SELECT "id"
      FROM public."Comment"
      WHERE "id" = $1
      FOR UPDATE
      `,
      [rootId],
    )

    if (rootResult.rowCount === 0) {
      await client.query('ROLLBACK')
      transactionStarted = false
      return res.status(404).json({
        error: 'Comment not found or you cannot delete it',
      })
    }

    // Re-check the comment and permissions after acquiring the thread lock.
    const commentResult = await client.query<{
      authorId: number
      profileId: number | null
    }>(
      `
      SELECT "authorId", "profileId"
      FROM public."Comment"
      WHERE "id" = $1
        AND "deletedAt" IS NULL
      `,
      [commentId],
    )

    const comment = commentResult.rows[0]

    if (
      !comment ||
      (comment.authorId !== req.auth!.userId &&
        comment.profileId !== req.auth!.userId)
    ) {
      await client.query('ROLLBACK')
      transactionStarted = false
      return res.status(404).json({
        error: 'Comment not found or you cannot delete it',
      })
    }

    // Soft-delete the requested comment.
    await client.query(
      `
      UPDATE public."Comment"
      SET
        "deletedAt" = NOW(),
        "updatedAt" = NOW()
      WHERE "id" = $1
      `,
      [commentId],
    )

    // Check whether any comment in this thread is still active.
    const remainingResult = await client.query<{ count: number }>(
      `
      SELECT COUNT(*)::int AS "count"
      FROM public."Comment"
      WHERE ("id" = $1 OR "parentId" = $1)
        AND "deletedAt" IS NULL
      `,
      [rootId],
    )

    if (remainingResult.rows[0].count === 0) {
      // ON DELETE CASCADE removes replies and associated likes.
      await client.query(
        `
        DELETE FROM public."Comment"
        WHERE "id" = $1
        `,
        [rootId],
      )
    }

    await client.query('COMMIT')
    transactionStarted = false

    return res.status(204).send()
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK')
    }

    throw error
  } finally {
    client.release()
  }
})

// Like a comment.
router.put('/:id/like', requireAuth, async (req, res) => {
  const commentId = parseId(req.params.id)

  if (commentId === null) {
    return res.status(400).json({ error: 'Invalid comment ID' })
  }

  const result = await mainQueryPool.query(
    `
    INSERT INTO public."CommentLike" ("commentId", "userId")
    SELECT "id", $2
    FROM public."Comment"
    WHERE "id" = $1
      AND "deletedAt" IS NULL
    ON CONFLICT ("commentId", "userId") DO NOTHING
    RETURNING "commentId"
    `,
    [commentId, req.auth!.userId],
  )

  if (result.rowCount === 0) {
    const exists = await mainQueryPool.query(
      `
      SELECT 1
      FROM public."Comment"
      WHERE "id" = $1
        AND "deletedAt" IS NULL
      LIMIT 1
      `,
      [commentId],
    )

    if (exists.rowCount === 0) {
      return res.status(404).json({ error: 'Comment not found' })
    }
  }

  return res.status(204).send()
})

// Remove the authenticated user's like.
router.delete('/:id/like', requireAuth, async (req, res) => {
  const commentId = parseId(req.params.id)

  if (commentId === null) {
    return res.status(400).json({ error: 'Invalid comment ID' })
  }

  await mainQueryPool.query(
    `
    DELETE FROM public."CommentLike"
    WHERE "commentId" = $1
      AND "userId" = $2
    `,
    [commentId, req.auth!.userId],
  )

  return res.status(204).send()
})

export default router
