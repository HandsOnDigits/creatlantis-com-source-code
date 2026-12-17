import { Router } from 'express'
import { z } from 'zod'
import { db } from '../../src/prisma/db'
import { mainQueryPool } from '../db/main-query.pool'
import {
  getMediaVariantUrl,
  createOriginalDownloadUrl,
  getPublicObjectUrl,
} from '../storage/b2.client'
import { isMediaPubliclyEligible } from '../storage/content-visibility.service'
import { renderContent } from '../utils/rendering'

const router = Router()
const folderContentsQuerySchema = z.object({
  postsPage: z.coerce.number().int().min(1).default(1),
  mediaPage: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  includeAttachedMedia: z.coerce.boolean().default(false),
})

router.get('/:id/contents', async (req, res) => {
  const folderId = req.params.id

  if (
    typeof folderId !== 'string' ||
    !z.string().uuid().safeParse(folderId).success
  ) {
    return res.status(400).json({ error: 'Invalid folder ID.' })
  }

  const parsed = folderContentsQuerySchema.safeParse(req.query)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid pagination parameters.',
      details: parsed.error.flatten(),
    })
  }

  const userId = req.auth!.userId

  const { postsPage, mediaPage, limit, includeAttachedMedia } = parsed.data

  const folder = await db.orm.public.Folder.where({
    id: folderId,
    ownerId: userId,
  })
    .select(
      'id',
      'parentId',
      'name',
      'description',
      'visibility',
      'systemType',
      'sortOrder',
      'createdAt',
      'updatedAt',
    )
    .first()

  if (!folder) {
    return res.status(404).json({ error: 'Folder not found.' })
  }

  const [postResult, mediaResult] = await Promise.all([
    mainQueryPool.query<{ id: number }>(
      `
        SELECT p."id"
        FROM public."Post" p
        WHERE p."authorId" = $1
          AND p."folderId" = $2
        ORDER BY p."createdAt" DESC, p."id" DESC
        LIMIT $3
        OFFSET $4
      `,
      [userId, folderId, limit + 1, (postsPage - 1) * limit],
    ),

    mainQueryPool.query<{ id: string }>(
      `
        SELECT m."id"
        FROM public."Media" m
        WHERE m."userId" = $1
          AND m."folderId" = $2
          AND m."status" = 'READY'
          AND (
            $5::boolean = TRUE
            OR NOT EXISTS (
              SELECT 1
              FROM public."PostMedia" pm
              WHERE pm."mediaId" = m."id"
            )
          )
        ORDER BY m."createdAt" DESC, m."id" DESC
        LIMIT $3
        OFFSET $4
      `,
      [
        userId,
        folderId,
        limit + 1,
        (mediaPage - 1) * limit,
        includeAttachedMedia,
      ],
    ),
  ])

  const posts = await Promise.all(
    postResult.rows.slice(0, limit).map(async (row) => {
      const post = await db.orm.public.Post.where({
        id: row.id,
        authorId: userId,
        folderId,
      })
        .select(
          'id',
          'publicId',
          'type',
          'title',
          'content',
          'publicationStatus',
          'rejectionReason',
          'createdAt',
          'updatedAt',
        )
        .first()

      if (!post) return null

      const postMedia = await db.orm.public.PostMedia.where({
        postId: post.id,
      })
        .orderBy((item) => item.position.asc())
        .all()

      const images = await Promise.all(
        postMedia.map(async (postMediaItem) => {
          const imageResult = await mainQueryPool.query<{
            id: string
            width: number | null
            height: number | null
            originalKey: string
            publicOriginalKey: string | null
          }>(
            `
              SELECT
                "id",
                "width",
                "height",
                "originalKey",
                "publicOriginalKey"
              FROM public."Media"
              WHERE "id" = $1
                AND "userId" = $2
                AND "status" = 'READY'
              LIMIT 1
            `,
            [postMediaItem.mediaId, userId],
          )

          const image = imageResult.rows[0] ?? null

          if (!image) return null

          const isPublic = await isMediaPubliclyEligible(db, image.id)

          const variants = await db.orm.public.MediaVariant.where({
            mediaId: image.id,
          })
            .orderBy((variant) => variant.width.asc())
            .select('width', 'height', 'format', 'objectKey', 'publicObjectKey')
            .all()

          const originalUrl = isPublic
            ? image.publicOriginalKey
              ? getPublicObjectUrl(image.publicOriginalKey)
              : null
            : await createOriginalDownloadUrl(image.originalKey)

          const variantData = await Promise.all(
            variants.map(async (variant) => {
              if (isPublic) {
                if (!variant.publicObjectKey) return null

                return {
                  width: variant.width,
                  height: variant.height,
                  format: variant.format,
                  url: getMediaVariantUrl(variant.publicObjectKey),
                }
              }

              return {
                width: variant.width,
                height: variant.height,
                format: variant.format,
                url: await createOriginalDownloadUrl(variant.objectKey),
              }
            }),
          )

          return {
            id: image.id,
            width: image.width,
            height: image.height,
            isPubliclyEligible: isPublic,
            originalUrl,
            variants: variantData.filter((variant) => variant !== null),
          }
        }),
      )

      return {
        ...post,
        contentHtml: post.content
          ? renderContent(post.content, { context: 'post' })
          : '',
        images: images.filter((image) => image !== null),
      }
    }),
  )

  const media = await Promise.all(
    mediaResult.rows.slice(0, limit).map(async (row) => {
      const item = await db.orm.public.Media.where({
        id: row.id,
        userId,
        folderId,
        status: 'READY',
      })
        .select(
          'id',
          'originalFilename',
          'width',
          'height',
          'createdAt',
          'originalKey',
          'publicOriginalKey',
          'originalSize',
          'originalMimeType',
        )
        .first()

      if (!item) return null

      const {
        originalKey,
        publicOriginalKey,
        originalSize,
        originalMimeType,
        ...mediaItem
      } = item

      const isPublic = await isMediaPubliclyEligible(db, item.id)

      const variants = await db.orm.public.MediaVariant.where({
        mediaId: item.id,
      })
        .orderBy((variant) => variant.width.asc())
        .select(
          'width',
          'height',
          'format',
          'size',
          'objectKey',
          'publicObjectKey',
        )
        .all()

      if (variants.length === 0) {
        const originalVariant = isPublic
          ? item.publicOriginalKey
            ? {
                format: item.originalMimeType === 'image/png' ? 'PNG' : 'WEBP',
                width: item.width,
                height: item.height,
                size: Number(item.originalSize),
                url: getPublicObjectUrl(item.publicOriginalKey),
                expiresIn: null,
              }
            : null
          : {
              format: item.originalMimeType === 'image/png' ? 'PNG' : 'WEBP',
              width: item.width,
              height: item.height,
              size: Number(item.originalSize),
              url: await createOriginalDownloadUrl(item.originalKey),
              expiresIn: 120,
            }

        return {
          ...mediaItem,
          isPubliclyEligible: isPublic,
          variants: originalVariant ? [originalVariant] : [],
        }
      }

      const variantData = await Promise.all(
        variants.map(async (variant) => {
          if (isPublic) {
            if (!variant.publicObjectKey) return null

            return {
              format: variant.format,
              width: variant.width,
              height: variant.height,
              size: Number(variant.size),
              url: getMediaVariantUrl(variant.publicObjectKey),
              expiresIn: null,
            }
          }

          return {
            format: variant.format,
            width: variant.width,
            height: variant.height,
            size: Number(variant.size),
            url: await createOriginalDownloadUrl(variant.objectKey),
            expiresIn: 120,
          }
        }),
      )

      return {
        ...mediaItem,
        isPubliclyEligible: isPublic,
        variants: variantData.filter((variant) => variant !== null),
      }
    }),
  )

  res.setHeader('Cache-Control', 'no-store')

  return res.json({
    data: {
      folder,
      posts: posts.filter((post) => post !== null),
      media: media.filter((item) => item !== null),
    },
    pagination: {
      posts: {
        page: postsPage,
        limit,
        hasMore: postResult.rows.length > limit,
      },
      media: {
        page: mediaPage,
        limit,
        hasMore: mediaResult.rows.length > limit,
      },
    },
  })
})

export default router
