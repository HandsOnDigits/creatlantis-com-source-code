import { Router } from 'express'
import { z } from 'zod'

import { db } from '../../src/prisma/db'
import { mainDb } from '../../src/prisma/main-db'

import { requireMfaVerifiedAdmin } from '../middleware/auth.middleware'
import { requireModerator } from '../middleware/require-moderator'

import {
  createOriginalDownloadUrl,
  getPublicObjectUrl,
} from '../../../server/storage/b2.client'

import { verifyStagingObject } from '../../../server/storage/b2.staging'
import { verifyPublicObject } from '../../../server/storage/b2.public'

import {
  isMediaFullyPubliclyEligible,
  getPubliclyEligibleVariantIds,
} from '../../../server/storage/content-visibility.service'

import { renderContent } from '../../../server/utils/rendering'

const router = Router()

router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store')
  next()
})

async function getReportMediaPreview(
  mediaId: string,
  publicationStatus: string | null,
) {
  const record = await mainDb.orm.public.Media.where({
    id: mediaId,
  })
    .select(
      'id',
      'originalKey',
      'originalFileId',
      'publicOriginalKey',
      'originalFilename',
      'originalMimeType',
      'originalSize',
      'width',
      'height',
      'status',
    )
    .first()

  if (!record) return null

  const base = {
    id: record.id,
    originalFilename: record.originalFilename,
    originalMimeType: record.originalMimeType,
    originalSize:
      record.originalSize === null ? null : Number(record.originalSize),
    width: record.width,
    height: record.height,
    status: record.status,
  }

  if (record.status !== 'READY') {
    return {
      ...base,
      originalUrl: null,
      variants: [],
    }
  }

  if (
    publicationStatus !== 'APPROVED' &&
    publicationStatus !== 'PENDING_APPROVAL'
  ) {
    return {
      ...base,
      originalUrl: null,
      variants: [],
    }
  }

  const fullyPublic =
    publicationStatus === 'APPROVED' &&
    (await isMediaFullyPubliclyEligible(mainDb, record.id))

  const publiclyEligibleVariantIds = new Set(
    fullyPublic
      ? (
          await mainDb.orm.public.MediaVariant.where({
            mediaId: record.id,
          })
            .select('id')
            .all()
        ).map((variant) => variant.id)
      : publicationStatus === 'APPROVED'
        ? await getPubliclyEligibleVariantIds(mainDb, record.id)
        : [],
  )

  let originalUrl: string | null = null

  if (
    fullyPublic &&
    record.publicOriginalKey &&
    record.originalSize !== null &&
    record.originalMimeType
  ) {
    const available = await verifyPublicObject(
      record.publicOriginalKey,
      Number(record.originalSize),
      record.originalMimeType,
    )

    if (available) {
      originalUrl = getPublicObjectUrl(record.publicOriginalKey)
    }
  } else if (
    record.originalFileId &&
    record.originalSize !== null &&
    record.originalMimeType
  ) {
    const available = await verifyStagingObject(
      record.originalKey,
      Number(record.originalSize),
      record.originalMimeType,
    )

    if (available) {
      originalUrl = await createOriginalDownloadUrl(record.originalKey)
    }
  }

  const variants = await mainDb.orm.public.MediaVariant.where({
    mediaId: record.id,
  })
    .orderBy((variant) => variant.width.asc())
    .select(
      'id',
      'width',
      'height',
      'format',
      'size',
      'objectKey',
      'publicObjectKey',
    )
    .all()

  const previewVariants = await Promise.all(
    variants.map(async (variant) => {
      const size = Number(variant.size)
      const contentType = `image/${variant.format.toLowerCase()}`

      if (publiclyEligibleVariantIds.has(variant.id)) {
        if (!variant.publicObjectKey) return null

        const available = await verifyPublicObject(
          variant.publicObjectKey,
          size,
          contentType,
        )

        if (!available) return null

        return {
          width: variant.width,
          height: variant.height,
          format: variant.format,
          url: getPublicObjectUrl(variant.publicObjectKey),
        }
      }

      const available = await verifyStagingObject(
        variant.objectKey,
        size,
        contentType,
      )

      if (!available) return null

      return {
        width: variant.width,
        height: variant.height,
        format: variant.format,
        url: await createOriginalDownloadUrl(variant.objectKey),
      }
    }),
  )

  return {
    ...base,
    originalUrl,
    variants: previewVariants.filter((variant) => variant !== null),
  }
}

router.get(
  '/reports',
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

      const status = z
        .enum(['PENDING', 'REVIEWING', 'RESOLVED', 'DISMISSED'])
        .optional()
        .safeParse(req.query.status)

      const watchlist = z
        .enum(['true', 'false'])
        .optional()
        .safeParse(req.query.watchlist)

      if (
        !page.success ||
        !limit.success ||
        !status.success ||
        !watchlist.success
      ) {
        return res.status(400).json({
          error: 'Invalid report query parameters.',
        })
      }

      const matchingReportIds = await db.orm.public.Report.where(
        (fields, tools) =>
          tools.fns.and(
            ...(status.data ? [tools.fns.eq(fields.status, status.data)] : []),
            ...(watchlist.data === 'true'
              ? [fields.watchlistedAt.isNotNull()]
              : watchlist.data === 'false'
                ? [fields.watchlistedAt.isNull()]
                : []),
          ),
      )
        .select('id')
        .all()

      const total = matchingReportIds.length

      const reports = await db.orm.public.Report.where((fields, tools) =>
        tools.fns.and(
          ...(status.data ? [tools.fns.eq(fields.status, status.data)] : []),
          ...(watchlist.data === 'true'
            ? [fields.watchlistedAt.isNotNull()]
            : watchlist.data === 'false'
              ? [fields.watchlistedAt.isNull()]
              : []),
        ),
      )
        .select(
          'id',
          'reporterUserId',
          'targetType',
          'targetId',
          'reason',
          'description',
          'status',
          'assignedToAdminId',
          'createdAt',
          'updatedAt',
          'watchlistedAt',
        )
        .orderBy([
          (report) => report.createdAt.asc(),
          (report) => report.id.asc(),
        ])
        .limit(limit.data + 1)
        .offset((page.data - 1) * limit.data)
        .all()

      const hasMore = reports.length > limit.data

      return res.json({
        data: reports.slice(0, limit.data),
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

router.get(
  '/reports/:reportId',
  requireMfaVerifiedAdmin,
  requireModerator,
  async (req, res, next) => {
    try {
      const parsedId = z.string().uuid().safeParse(req.params.reportId)

      if (!parsedId.success) {
        return res.status(400).json({
          error: 'Invalid report ID.',
        })
      }

      const report = await db.orm.public.Report.where({
        id: parsedId.data,
      })
        .select(
          'id',
          'reporterUserId',
          'targetType',
          'targetId',
          'reason',
          'description',
          'status',
          'assignedToAdminId',
          'createdAt',
          'updatedAt',
          'watchlistedAt',
        )
        .first()

      if (!report) {
        return res.status(404).json({
          error: 'Report not found.',
        })
      }

      let target: unknown = null

      if (report.targetType === 'USER') {
        const userId = Number(report.targetId)

        if (Number.isSafeInteger(userId) && userId > 0) {
          const user = await mainDb.orm.public.User.where({
            id: userId,
          })
            .select(
              'id',
              'username',
              'name',
              'nameIsPublic',
              'tagline',
              'createdAt',
            )
            .first()

          const avatar = user
            ? await mainDb.orm.public.UserAvatar.where({
                userId: user.id,
              })
                .select('publicObjectKey', 'size', 'mimeType')
                .first()
            : null

          let avatarUrl: string | null = null

          if (
            avatar?.publicObjectKey &&
            avatar.size !== null &&
            avatar.mimeType
          ) {
            const available = await verifyPublicObject(
              avatar.publicObjectKey,
              Number(avatar.size),
              avatar.mimeType,
            )

            if (available) {
              avatarUrl = getPublicObjectUrl(avatar.publicObjectKey)
            }
          }

          if (user) {
            target = {
              id: user.id,
              username: user.username,
              name: user.nameIsPublic ? user.name : null,
              tagline: user.tagline,
              createdAt: user.createdAt,
              avatarUrl,
            }
          }
        }
      }

      if (report.targetType === 'POST') {
        const postId = Number(report.targetId)

        if (Number.isSafeInteger(postId) && postId > 0) {
          const post = await mainDb.orm.public.Post.where({
            id: postId,
          })
            .select(
              'id',
              'type',
              'title',
              'content',
              'authorId',
              'publicationStatus',
              'createdAt',
            )
            .first()

          if (post) {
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
              postMedia.map((item) =>
                getReportMediaPreview(item.mediaId, post.publicationStatus),
              ),
            )

            target = {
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
          }
        }
      }

      if (report.targetType === 'COMMENT') {
        const commentId = Number(report.targetId)

        if (Number.isSafeInteger(commentId) && commentId > 0) {
          const comment = await mainDb.orm.public.Comment.where({
            id: commentId,
          })
            .select(
              'id',
              'content',
              'authorId',
              'parentId',
              'postId',
              'profileId',
              'createdAt',
              'editedAt',
              'deletedAt',
            )
            .first()

          if (comment) {
            const author = await mainDb.orm.public.User.where({
              id: comment.authorId,
            })
              .select('id', 'username', 'name', 'nameIsPublic')
              .first()

            const parentComment = comment.parentId
              ? await mainDb.orm.public.Comment.where({
                  id: comment.parentId,
                })
                  .select('id', 'content', 'authorId', 'createdAt', 'deletedAt')
                  .first()
              : null

            const parentAuthor = parentComment
              ? await mainDb.orm.public.User.where({
                  id: parentComment.authorId,
                })
                  .select('id', 'username')
                  .first()
              : null

            const post = comment.postId
              ? await mainDb.orm.public.Post.where({
                  id: comment.postId,
                })
                  .select('id', 'title', 'publicationStatus')
                  .first()
              : null

            const profile = comment.profileId
              ? await mainDb.orm.public.User.where({
                  id: comment.profileId,
                })
                  .select('id', 'username')
                  .first()
              : null

            target = {
              id: comment.id,
              content: comment.content,
              createdAt: comment.createdAt,
              editedAt: comment.editedAt,
              deletedAt: comment.deletedAt,
              author: author
                ? {
                    id: author.id,
                    username: author.username,
                    name: author.nameIsPublic ? author.name : null,
                  }
                : null,
              parent: parentComment
                ? {
                    id: parentComment.id,
                    content: parentComment.content,
                    createdAt: parentComment.createdAt,
                    deletedAt: parentComment.deletedAt,
                    author: parentAuthor
                      ? {
                          id: parentAuthor.id,
                          username: parentAuthor.username,
                        }
                      : null,
                  }
                : null,
              post: post
                ? {
                    id: post.id,
                    title: post.title,
                    publicationStatus: post.publicationStatus,
                  }
                : null,
              profile: profile
                ? {
                    id: profile.id,
                    username: profile.username,
                  }
                : null,
            }
          }
        }
      }

      if (report.targetType === 'MEDIA') {
        const mediaRecord = await mainDb.orm.public.Media.where({
          id: report.targetId,
        })
          .select(
            'id',
            'userId',
            'originalFilename',
            'originalMimeType',
            'originalSize',
            'width',
            'height',
            'status',
            'createdAt',
          )
          .first()

        if (mediaRecord) {
          const postMedia = await mainDb.orm.public.PostMedia.where({
            mediaId: mediaRecord.id,
          })
            .select('postId')
            .first()

          const post = postMedia
            ? await mainDb.orm.public.Post.where({
                id: postMedia.postId,
              })
                .select('id', 'title', 'publicationStatus', 'authorId')
                .first()
            : null

          const preview = await getReportMediaPreview(
            mediaRecord.id,
            post?.publicationStatus ?? null,
          )

          target = {
            id: mediaRecord.id,
            userId: mediaRecord.userId,
            originalFilename: mediaRecord.originalFilename,
            originalMimeType: mediaRecord.originalMimeType,
            originalSize:
              mediaRecord.originalSize === null
                ? null
                : Number(mediaRecord.originalSize),
            width: mediaRecord.width,
            height: mediaRecord.height,
            status: mediaRecord.status,
            createdAt: mediaRecord.createdAt,
            originalUrl: preview?.originalUrl ?? null,
            variants: preview?.variants ?? [],
            post: post
              ? {
                  id: post.id,
                  title: post.title,
                  publicationStatus: post.publicationStatus,
                  authorId: post.authorId,
                }
              : null,
          }
        }
      }

      if (report.targetType === 'AVATAR') {
        const avatar = await mainDb.orm.public.UserAvatar.where({
          id: report.targetId,
        })
          .select(
            'id',
            'userId',
            'originalFilename',
            'mimeType',
            'size',
            'width',
            'height',
            'status',
            'rejectionReason',
            'reviewedAt',
            'createdAt',
            'publicObjectKey',
            'stagingObjectKey',
          )
          .first()

        if (avatar) {
          const author = await mainDb.orm.public.User.where({
            id: avatar.userId,
          })
            .select('id', 'username', 'name', 'nameIsPublic')
            .first()

          let previewUrl: string | null = null

          if (avatar.size !== null && avatar.mimeType) {
            if (avatar.stagingObjectKey) {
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
            } else if (avatar.publicObjectKey) {
              const available = await verifyPublicObject(
                avatar.publicObjectKey,
                Number(avatar.size),
                avatar.mimeType,
              )

              if (available) {
                previewUrl = getPublicObjectUrl(avatar.publicObjectKey)
              }
            }
          }

          target = {
            id: avatar.id,
            userId: avatar.userId,
            originalFilename: avatar.originalFilename,
            mimeType: avatar.mimeType,
            size: avatar.size === null ? null : Number(avatar.size),
            width: avatar.width,
            height: avatar.height,
            status: avatar.status,
            rejectionReason: avatar.rejectionReason,
            reviewedAt: avatar.reviewedAt,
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
        }
      }

      return res.json({
        data: {
          ...report,
          target,
          targetAvailable: target !== null,
        },
      })
    } catch (error) {
      next(error)
    }
  },
)

export default router
