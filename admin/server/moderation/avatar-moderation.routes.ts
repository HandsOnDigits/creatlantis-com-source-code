import { Router } from 'express'
import { z } from 'zod'

import { mainDb } from '../../src/prisma/main-db'

import { requireMfaVerifiedAdmin } from '../middleware/auth.middleware'
import { requireModerator } from '../middleware/require-moderator'

import { verifyStagingObject } from '../../../server/storage/b2.staging'

import { createOriginalDownloadUrl } from '../../../server/storage/b2.client'

import { approveAvatar, rejectAvatar } from './avatar-approval.service'

const router = Router()

router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store')
  next()
})

router.get(
  '/avatars/pending',
  requireMfaVerifiedAdmin,
  requireModerator,
  async (req, res, next) => {
    try {
      const page = z.coerce
        .number()
        .int()
        .min(1)
        .safeParse(req.query.page ?? 1)

      const limit = z.coerce
        .number()
        .int()
        .min(1)
        .max(50)
        .safeParse(req.query.limit ?? 10)

      if (!page.success || !limit.success) {
        return res.status(400).json({
          error: 'Invalid pagination parameters.',
        })
      }

      const pendingAvatarIds = await mainDb.orm.public.UserAvatar.where({
        status: 'PENDING_APPROVAL',
      })
        .select('id')
        .all()

      const total = pendingAvatarIds.length

      const avatars = await mainDb.orm.public.UserAvatar.where({
        status: 'PENDING_APPROVAL',
      })
        .select(
          'id',
          'userId',
          'stagingObjectKey',
          'originalFilename',
          'mimeType',
          'size',
          'width',
          'height',
          'createdAt',
        )
        .orderBy([
          (avatar) => avatar.createdAt.asc(),
          (avatar) => avatar.id.asc(),
        ])
        .limit(limit.data + 1)
        .offset((page.data - 1) * limit.data)
        .all()

      const hasMore = avatars.length > limit.data

      const data = await Promise.all(
        avatars.slice(0, limit.data).map(async (avatar) => {
          const author = await mainDb.orm.public.User.where({
            id: avatar.userId,
          })
            .select('id', 'username', 'name', 'nameIsPublic')
            .first()

          let previewUrl: string | null = null

          if (
            avatar.stagingObjectKey &&
            avatar.size !== null &&
            avatar.mimeType
          ) {
            const available = await verifyStagingObject(
              avatar.stagingObjectKey,
              Number(avatar.size),
              avatar.mimeType,
            )

            if (available) {
              previewUrl = await createOriginalDownloadUrl(
                avatar.stagingObjectKey,
              )
            }
          }

          return {
            id: avatar.id,
            originalFilename: avatar.originalFilename,
            mimeType: avatar.mimeType,
            size: avatar.size === null ? null : Number(avatar.size),
            width: avatar.width,
            height: avatar.height,
            createdAt: avatar.createdAt,
            previewUrl,
            author: author
              ? {
                  id: author.id,
                  username: author.username,
                  name: author.nameIsPublic ? author.name : null,
                }
              : null,
          }
        }),
      )

      return res.json({
        data,
        pagination: {
          page: page.data,
          limit: limit.data,
          hasMore,
          total,
        },
      })
    } catch (error) {
      next(error)
    }
  },
)

router.post(
  '/avatars/:avatarId/approve',
  requireMfaVerifiedAdmin,
  requireModerator,
  async (req, res, next) => {
    try {
      const parsedId = z.string().uuid().safeParse(req.params.avatarId)

      if (!parsedId.success) {
        return res.status(400).json({
          error: 'Invalid avatar ID.',
        })
      }

      if (!req.adminAuth) {
        return res.status(401).json({
          error: 'Authentication required.',
        })
      }

      await approveAvatar(parsedId.data, req.adminAuth.adminId)

      return res.json({
        success: true,
        avatarId: parsedId.data,
        status: 'APPROVED',
      })
    } catch (error) {
      next(error)
    }
  },
)

router.post(
  '/avatars/:avatarId/reject',
  requireMfaVerifiedAdmin,
  requireModerator,
  async (req, res, next) => {
    try {
      const parsedId = z.string().uuid().safeParse(req.params.avatarId)

      const parsedBody = z
        .object({
          reason: z.string().trim().min(1).max(2000),
        })
        .safeParse(req.body)

      if (!parsedId.success) {
        return res.status(400).json({
          error: 'Invalid avatar ID.',
        })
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

      await rejectAvatar(
        parsedId.data,
        req.adminAuth.adminId,
        parsedBody.data.reason,
      )

      return res.json({
        success: true,
        avatarId: parsedId.data,
        status: 'REJECTED',
      })
    } catch (error) {
      next(error)
    }
  },
)

export default router
