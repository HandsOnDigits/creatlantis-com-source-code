import { timingSafeEqual } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { db } from '../../src/prisma/db'
import { mainQueryPool } from '../db/main-query.pool'

import { isPostPubliclyEligible } from '../storage/content-visibility.service'
import {
  createNotification,
  notifyFollowersAboutPublishedPost,
} from '../notifications/notifications.service'
import { publishLiveEvent } from './live.service'

const router = Router()

const moderationEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('post.approved'),
    postId: z.number().int().positive(),
    authorId: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('post.rejected'),
    postId: z.number().int().positive(),
    authorId: z.number().int().positive(),
    reason: z.string().trim().min(1),
  }),
  z.object({
    type: z.literal('avatar.approved'),
    avatarId: z.string().uuid(),
    userId: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('avatar.rejected'),
    avatarId: z.string().uuid(),
    userId: z.number().int().positive(),
    reason: z.string().trim().min(1),
  }),
  z.object({
    type: z.literal('report.resolved'),
    reportId: z.string().uuid(),
    reporterUserId: z.number().int().positive(),
    reason: z.string().trim().min(1).max(2000),
  }),
  z.object({
    type: z.literal('report.dismissed'),
    reportId: z.string().uuid(),
    reporterUserId: z.number().int().positive(),
    reason: z.string().trim().min(1).max(2000),
  }),
])

function isAuthorized(req: import('express').Request): boolean {
  const secret = process.env.LIVE_INTERNAL_SECRET
  const authorization = req.headers.authorization

  if (!secret || !authorization?.startsWith('Bearer ')) {
    return false
  }

  const provided = Buffer.from(authorization.slice(7))
  const expected = Buffer.from(secret)

  return (
    provided.length === expected.length && timingSafeEqual(provided, expected)
  )
}

router.post('/moderation', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(401).json({
      error: 'Unauthorized',
    })
  }

  const parsed = moderationEventSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid moderation event',
    })
  }

  const event = parsed.data

  if (event.type === 'post.approved' || event.type === 'post.rejected') {
    publishLiveEvent(
      event.type,
      { postId: event.postId },
      {
        userIds: [event.authorId],
      },
    )

    if (event.type === 'post.approved') {
      publishLiveEvent(
        'post.created',
        { postId: event.postId },
        { audience: 'all-users' },
      )
    }

    try {
      await createNotification({
        recipientId: event.authorId,
        type:
          event.type === 'post.approved' ? 'POST_APPROVED' : 'POST_REJECTED',
        title:
          event.type === 'post.approved' ? 'Post approved' : 'Post rejected',
        message:
          event.type === 'post.approved'
            ? 'Your post has been approved and is now published.'
            : `Your post was rejected for the following reason: ${event.reason}`,
        data: {
          postId: event.postId,
        },
      })
    } catch (error) {
      // A notification failure must not interrupt a completed moderation action.
      console.error('Failed to create post moderation notification:', error)
    }

    try {
      const eligible = await isPostPubliclyEligible(db, event.postId)

      if (eligible) {
        const result = await mainQueryPool.query<{
          publicId: string
          authorId: number
        }>(
          `
            SELECT "publicId", "authorId"
            FROM public."Post"
            WHERE "id" = $1
            LIMIT 1
          `,
          [event.postId],
        )

        const post = result.rows[0]

        // Verify the event still refers to the expected author.
        if (post && post.authorId === event.authorId) {
          await notifyFollowersAboutPublishedPost({
            postId: event.postId,
            publicId: post.publicId,
            authorId: event.authorId,
          })
        }
      }
    } catch (error) {
      // Follower notification failures must not undo an approval.
      console.error('Failed to notify followers about published post:', error)
    }
  } else if (
    event.type === 'avatar.approved' ||
    event.type === 'avatar.rejected'
  ) {
    publishLiveEvent(
      event.type,
      event.type === 'avatar.rejected'
        ? { avatarId: event.avatarId, reason: event.reason }
        : { avatarId: event.avatarId },
      { userIds: [event.userId] },
    )

    try {
      await createNotification({
        recipientId: event.userId,
        type:
          event.type === 'avatar.approved'
            ? 'AVATAR_APPROVED'
            : 'AVATAR_REJECTED',
        title:
          event.type === 'avatar.approved'
            ? 'Avatar approved'
            : 'Avatar rejected',
        message:
          event.type === 'avatar.approved'
            ? 'Your avatar has been approved and is now active.'
            : `Your avatar was rejected for the following reason: ${event.reason}`,
        data: {
          avatarId: event.avatarId,
        },
      })
    } catch (error) {
      // A notification failure must not interrupt a completed moderation action.
      console.error('Failed to create avatar moderation notification:', error)
    }
  } else if (
    event.type === 'report.resolved' ||
    event.type === 'report.dismissed'
  ) {
    try {
      await createNotification({
        recipientId: event.reporterUserId,
        type:
          event.type === 'report.resolved'
            ? 'REPORT_RESOLVED'
            : 'REPORT_DISMISSED',
        title:
          event.type === 'report.resolved'
            ? 'Your report has been resolved'
            : 'Your report has been dismissed',
        message: event.reason,
        data: {
          reportId: event.reportId,
        },
      })
    } catch (error) {
      console.error('Failed to create report moderation notification:', error)
    }
  }

  return res.status(202).json({
    success: true,
  })
})

export default router
