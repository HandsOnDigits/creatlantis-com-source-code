import { Router } from 'express'
import { z } from 'zod'

import { requireMfaVerifiedAdmin } from '../middleware/auth.middleware'
import { requireModerator } from '../middleware/require-moderator'

import { approvePost, rejectPost } from './post-moderation.service'

const router = Router()

router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store')
  next()
})

router.post(
  '/:postId/approve',
  requireMfaVerifiedAdmin,
  requireModerator,
  async (req, res, next) => {
    try {
      const parsed = z.coerce
        .number()
        .int()
        .positive()
        .safeParse(req.params.postId)

      if (!parsed.success) {
        return res.status(400).json({
          error: 'Invalid post ID.',
        })
      }

      if (!req.adminAuth) {
        return res.status(401).json({
          error: 'Authentication required.',
        })
      }

      await approvePost(parsed.data, req.adminAuth.adminId)

      return res.json({
        success: true,
        postId: parsed.data,
        publicationStatus: 'APPROVED',
      })
    } catch (error) {
      next(error)
    }
  },
)

router.post(
  '/:postId/reject',
  requireMfaVerifiedAdmin,
  requireModerator,
  async (req, res, next) => {
    try {
      const parsedPostId = z.coerce
        .number()
        .int()
        .positive()
        .safeParse(req.params.postId)

      const parsedBody = z
        .object({
          reason: z.string().trim().min(1).max(2000),
        })
        .safeParse(req.body)

      if (!parsedPostId.success) {
        return res.status(400).json({ error: 'Invalid post ID.' })
      }

      if (!parsedBody.success) {
        return res.status(400).json({
          error: 'A rejection reason is required.',
        })
      }

      if (!req.adminAuth) {
        return res.status(401).json({
          error: 'Authentication required.',
        })
      }

      await rejectPost(
        parsedPostId.data,
        req.adminAuth.adminId,
        parsedBody.data.reason,
      )

      return res.json({
        success: true,
        postId: parsedPostId.data,
        publicationStatus: 'REJECTED',
      })
    } catch (error) {
      next(error)
    }
  },
)

export default router
