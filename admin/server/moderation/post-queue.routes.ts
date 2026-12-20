import { Router } from 'express'
import { z } from 'zod'

import { mainDb } from '../../src/prisma/main-db'

import { requireMfaVerifiedAdmin } from '../middleware/auth.middleware'
import { requireModerator } from '../middleware/require-moderator'

import {
  getPublicObjectUrl,
  verifyPublicObject,
} from '../../../server/storage/b2.public'

import { renderContent } from '../../../server/utils/rendering'

const router = Router()

router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store')
  next()
})

router.get(
  '/pending',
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

      const pendingPostIds = await mainDb.orm.public.Post.where({
        publicationStatus: 'PENDING_APPROVAL',
      })
        .select('id')
        .all()

      const total = pendingPostIds.length

      const posts = await mainDb.orm.public.Post.where({
        publicationStatus: 'PENDING_APPROVAL',
      })
        .select('id', 'type', 'title', 'content', 'createdAt', 'authorId')
        .orderBy([(post) => post.createdAt.asc(), (post) => post.id.asc()])
        .limit(limit.data + 1)
        .offset((page.data - 1) * limit.data)
        .all()

      const hasMore = posts.length > limit.data

      const data = await Promise.all(
        posts.slice(0, limit.data).map(async (post) => {
          const author = await mainDb.orm.public.User.where({
            id: post.authorId,
          })
            .select('id', 'username', 'name', 'nameIsPublic')
            .first()

          const postMedia = await mainDb.orm.public.PostMedia.where({
            postId: post.id,
          })
            .orderBy((item) => item.position.asc())
            .all()

          const media = await Promise.all(
            postMedia.map(async (item) => {
              const record = await mainDb.orm.public.Media.where({
                id: item.mediaId,
                status: 'READY',
              })
                .select(
                  'id',
                  'publicOriginalKey',
                  'originalFilename',
                  'originalMimeType',
                  'originalSize',
                  'width',
                  'height',
                )
                .first()

              if (!record) return null

              const variants = await mainDb.orm.public.MediaVariant.where({
                mediaId: record.id,
              })
                .orderBy((variant) => variant.width.asc())
                .select('width', 'height', 'format', 'size', 'publicObjectKey')
                .all()

              const availableVariants: {
                width: number
                height: number
                format: string
                size: number
                url: string
              }[] = []

              for (const variant of variants) {
                if (!variant.publicObjectKey) continue

                const available = await verifyPublicObject(
                  variant.publicObjectKey,
                  Number(variant.size),
                  `image/${variant.format.toLowerCase()}`,
                )

                if (!available) continue

                availableVariants.push({
                  width: variant.width,
                  height: variant.height,
                  format: variant.format,
                  size: Number(variant.size),
                  url: getPublicObjectUrl(variant.publicObjectKey),
                })
              }

              let originalUrl: string | null = null

              if (record.publicOriginalKey) {
                const originalAvailable = await verifyPublicObject(
                  record.publicOriginalKey,
                  Number(record.originalSize),
                  record.originalMimeType,
                )

                if (originalAvailable) {
                  originalUrl = getPublicObjectUrl(record.publicOriginalKey)
                }
              }

              if (availableVariants.length === 0 && !originalUrl) {
                return null
              }

              return {
                id: record.id,
                originalFilename: record.originalFilename,
                originalMimeType: record.originalMimeType,
                originalSize: Number(record.originalSize),
                width: record.width,
                height: record.height,
                originalUrl,
                variants: availableVariants,
              }
            }),
          )

          return {
            ...post,
            contentHtml: post.content
              ? renderContent(post.content, { context: 'post' })
              : '',
            author: author
              ? {
                  id: author.id,
                  username: author.username,
                  name: author.nameIsPublic ? author.name : null,
                }
              : null,
            media: media.filter((item) => item !== null),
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

export default router
