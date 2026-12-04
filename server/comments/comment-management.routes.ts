import { Router } from 'express'

import { mainQueryPool } from '../db/main-query.pool'
import { requireAuth } from '../auth/auth.middleware'
import { renderContent } from '../utils/rendering'
import { parseId, updateCommentSchema } from './comments.helpers'

const router = Router()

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
