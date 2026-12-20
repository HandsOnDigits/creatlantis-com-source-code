import { Router } from 'express'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { db } from '../../src/prisma/db'
import { mainQueryPool } from '../db/main-query.pool'

import { verifyStagingObject } from '../storage/b2.staging'
import { verifyPublicObject } from '../storage/b2.public'

import { requireAuth } from '../auth/auth.middleware'

import {
  createOriginalDownloadUrl,
  createOriginalUploadUrl,
  deleteOriginalObject,
  deletePublicObject,
  getOriginalObjectMetadata,
  getPublicObjectUrl,
} from '../storage/b2.client'

import { withMediaPublicationLock } from '../storage/media-publication-lock'

import {
  isMediaPubliclyEligible,
  isMediaFullyPubliclyEligible,
  getPubliclyEligibleVariantIds,
} from '../storage/content-visibility.service'

const router = Router()

const MAX_FILE_SIZE = 12 * 1024 * 1024
const RESERVATION_LIFETIME_MS = 15 * 60 * 1000

const allowedContentTypes = ['image/jpeg', 'image/png', 'image/webp'] as const

const createUploadSchema = z.object({
  filename: z.string().trim().min(1).max(255),
  contentType: z.enum(allowedContentTypes),
  size: z.number().int().positive().max(MAX_FILE_SIZE),
  folderId: z.string().uuid().nullable().optional(),
})

const mediaLibraryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(30),
})

// List all of the current user's READY images, including images without folders.
router.get('/', requireAuth, async (req, res) => {
  const userId = req.auth!.userId
  const parsed = mediaLibraryQuerySchema.safeParse(req.query)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid pagination parameters.',
      details: parsed.error.flatten(),
    })
  }

  const { page, limit } = parsed.data

  const result = await mainQueryPool.query<{ id: string }>(
    `
      SELECT m."id"
      FROM public."Media" m
      WHERE m."userId" = $1
        AND m."status" = 'READY'
        AND NOT EXISTS (
          SELECT 1
          FROM public."PostMedia" pm
          JOIN public."Post" p ON p."id" = pm."postId"
          WHERE pm."mediaId" = m."id"
            AND p."publicationStatus" = 'REJECTED'
        )
      ORDER BY m."createdAt" DESC, m."id" DESC
      LIMIT $2
      OFFSET $3
    `,
    [userId, limit + 1, (page - 1) * limit],
  )

  const media = await Promise.all(
    result.rows.slice(0, limit).map(async ({ id }) => {
      const item = await db.orm.public.Media.where({
        id,
        userId,
        status: 'READY',
      })
        .select('id', 'originalFilename', 'width', 'height', 'createdAt')
        .first()

      if (!item) return null

      const isPublic = await isMediaPubliclyEligible(db, id)

      const variants = await db.orm.public.MediaVariant.where({
        mediaId: id,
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

      const fullyPublic = await isMediaFullyPubliclyEligible(db, id)

      const publiclyEligibleVariantIds = new Set(
        fullyPublic
          ? variants.map((variant) => variant.id)
          : await getPubliclyEligibleVariantIds(db, id),
      )

      const variantData = await Promise.all(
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
              format: variant.format,
              width: variant.width,
              height: variant.height,
              size,
              url: getPublicObjectUrl(variant.publicObjectKey),
              expiresIn: null,
            }
          }

          const available = await verifyStagingObject(
            variant.objectKey,
            size,
            contentType,
          )

          if (!available) return null

          return {
            format: variant.format,
            width: variant.width,
            height: variant.height,
            size,
            url: await createOriginalDownloadUrl(variant.objectKey),
            expiresIn: 120,
          }
        }),
      )

      if (variantData.some((variant) => variant === null)) {
        return null
      }

      return {
        ...item,
        isPubliclyEligible: isPublic,
        variants: variantData,
      }
    }),
  )

  res.setHeader('Cache-Control', 'no-store')

  return res.json({
    data: media.filter((item) => item !== null),
    pagination: {
      page,
      limit,
      hasMore: result.rows.length > limit,
    },
  })
})

// Retrieve media processing status and available variants.
router.get('/:id/status', requireAuth, async (req, res) => {
  const mediaId = req.params.id
  const userId = req.auth?.userId

  if (!userId) {
    return res.status(401).json({
      error: 'Authentication required',
    })
  }

  if (
    typeof mediaId !== 'string' ||
    !z.string().uuid().safeParse(mediaId).success
  ) {
    return res.status(400).json({
      error: 'Invalid media ID',
    })
  }

  try {
    const result = await (async () => {
      const media = await db.orm.public.Media.where({
        id: mediaId,
        userId,
      }).first()

      if (!media || media.status === 'DELETING') {
        return { status: 404 as const }
      }

      const postMedia = await db.orm.public.PostMedia.where({
        mediaId,
      }).first()

      const post = postMedia
        ? await db.orm.public.Post.where({
            id: postMedia.postId,
          })
            .select('publicationStatus')
            .first()
        : null

      if (post?.publicationStatus === 'REJECTED') {
        return { status: 404 as const }
      }

      const variants = await db.orm.public.MediaVariant.where({ mediaId })
        .orderBy((variant) => variant.width.asc())
        .all()

      const fullyPublic = await isMediaFullyPubliclyEligible(db, mediaId)

      const publiclyEligibleVariantIds = new Set(
        fullyPublic
          ? variants.map((variant) => variant.id)
          : await getPubliclyEligibleVariantIds(db, mediaId),
      )

      const variantData = await Promise.all(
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
              format: variant.format,
              width: variant.width,
              height: variant.height,
              size,
              url: getPublicObjectUrl(variant.publicObjectKey),
              expiresIn: null,
            }
          }

          const available = await verifyStagingObject(
            variant.objectKey,
            size,
            contentType,
          )

          if (!available) return null

          return {
            format: variant.format,
            width: variant.width,
            height: variant.height,
            size,
            url: await createOriginalDownloadUrl(variant.objectKey),
            expiresIn: 120,
          }
        }),
      )

      if (variantData.some((variant) => variant === null)) {
        return { status: 409 as const }
      }

      return {
        status: 200 as const,
        data: {
          id: media.id,
          status: media.status,
          width: media.width,
          height: media.height,
          processingAttempts: media.processingAttempts,
          processingError: media.processingError,
          processedAt: media.processedAt,
          variants: variantData,
        },
      }
    })()

    if (result.status === 404) {
      return res.status(404).json({
        error: 'Media not found',
      })
    }

    if (result.status === 409) {
      return res.status(409).json({
        error: 'Published media is not fully available yet.',
      })
    }

    res.setHeader('Cache-Control', 'no-store')

    return res.status(200).json({
      data: result.data,
    })
  } catch (error) {
    console.error('Failed to retrieve media status:', error)

    return res.status(500).json({
      error: 'Failed to retrieve media status.',
    })
  }
})

// Retrieve an original image.
router.get('/:id/original', requireAuth, async (req, res) => {
  const mediaId = req.params.id
  const userId = req.auth?.userId

  if (!userId) {
    return res.status(401).json({
      error: 'Authentication required',
    })
  }

  if (
    typeof mediaId !== 'string' ||
    !z.string().uuid().safeParse(mediaId).success
  ) {
    return res.status(400).json({
      error: 'Invalid media ID',
    })
  }

  const media = await db.orm.public.Media.where({
    id: mediaId,
    userId,
  }).first()

  if (!media || media.status === 'DELETING') {
    return res.status(404).json({
      error: 'Media not found',
    })
  }

  const postMedia = await db.orm.public.PostMedia.where({
    mediaId,
  }).first()

  const post = postMedia
    ? await db.orm.public.Post.where({
        id: postMedia.postId,
      })
        .select('publicationStatus')
        .first()
    : null

  if (post?.publicationStatus === 'REJECTED') {
    return res.status(404).json({
      error: 'Original image not found',
    })
  }

  const fullyPublic = await isMediaFullyPubliclyEligible(db, mediaId)

  let downloadUrl: string
  let expiresIn: number | null

  if (fullyPublic) {
    if (!media.publicOriginalKey) {
      return res.status(409).json({
        error: 'Published original image is not available yet.',
      })
    }

    const available = await verifyPublicObject(
      media.publicOriginalKey,
      Number(media.originalSize),
      media.originalMimeType,
    )

    if (!available) {
      return res.status(409).json({
        error: 'Published original image is not available yet.',
      })
    }

    downloadUrl = getPublicObjectUrl(media.publicOriginalKey)
    expiresIn = null
  } else {
    if (!media.originalFileId) {
      return res.status(404).json({
        error: 'Original image not found',
      })
    }

    const available = await verifyStagingObject(
      media.originalKey,
      Number(media.originalSize),
      media.originalMimeType,
    )

    if (!available) {
      return res.status(409).json({
        error: 'Original image is not available yet.',
      })
    }

    downloadUrl = await createOriginalDownloadUrl(media.originalKey)
    expiresIn = 120
  }

  res.setHeader('Cache-Control', 'no-store')

  return res.status(200).json({
    data: {
      url: downloadUrl,
      expiresIn,
    },
  })
})

// Create a temporary upload reservation.
router.post('/uploads', requireAuth, async (req, res) => {
  const parsed = createUploadSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid upload request.',
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    })
  }

  const { filename, contentType, size, folderId } = parsed.data
  const userId = req.auth?.userId

  if (!userId) {
    return res.status(401).json({
      error: 'Authentication required',
    })
  }

  if (folderId) {
    const folder = await db.orm.public.Folder.where({
      id: folderId,
      ownerId: userId,
    })
      .select('id')
      .first()

    if (!folder) {
      return res.status(404).json({
        error: 'Folder not found.',
      })
    }
  }

  const reservationId = randomUUID()
  const objectKey = `originals/${reservationId}/source`
  const expiresAt = new Date(Date.now() + RESERVATION_LIFETIME_MS).toISOString()

  await db.orm.public.UploadReservation.create({
    id: reservationId,
    userId,
    objectKey,
    filename,
    contentType,
    size: BigInt(size),
    expiresAt,
    folderId: folderId ?? null,
  })

  try {
    const uploadUrl = await createOriginalUploadUrl(
      objectKey,
      contentType,
      size,
    )

    res.setHeader('Cache-Control', 'no-store')

    return res.status(201).json({
      data: {
        id: reservationId,
        uploadUrl,
        method: 'PUT',
        headers: {
          'Content-Type': contentType,
        },
        expiresIn: 300,
      },
    })
  } catch (error) {
    console.error('Failed to create B2 upload URL:', error)

    await db.orm.public.UploadReservation.where({
      id: reservationId,
    }).delete()

    return res.status(500).json({
      error: 'Failed to prepare the upload.',
    })
  }
})

router.delete('/uploads/:id', requireAuth, async (req, res) => {
  const reservationId = req.params.id
  const userId = req.auth?.userId

  if (!userId) {
    return res.status(401).json({
      error: 'Authentication required',
    })
  }

  if (
    typeof reservationId !== 'string' ||
    !z.string().uuid().safeParse(reservationId).success
  ) {
    return res.status(400).json({
      error: 'Invalid upload reservation ID',
    })
  }

  const reservation = await db.orm.public.UploadReservation.where({
    id: reservationId,
  }).first()

  if (!reservation || reservation.userId !== userId) {
    return res.status(404).json({
      error: 'Upload reservation not found',
    })
  }

  // Atomically claim cancellation.
  // If completion has already consumed the reservation, this returns null.
  const cancelledReservation = await db.orm.public.UploadReservation.where({
    id: reservationId,
    userId,
    expiresAt: reservation.expiresAt,
  }).update({
    expiresAt: new Date().toISOString(),
  })

  if (!cancelledReservation) {
    return res.status(404).json({
      error: 'Upload reservation not found',
    })
  }

  try {
    // Delete the staging object if the upload reached B2.
    await deleteOriginalObject(reservation.objectKey)
  } catch (error) {
    console.error('Failed to delete cancelled upload from B2:', error)

    return res.status(500).json({
      error: 'Failed to clean up the cancelled upload.',
    })
  }

  return res.status(204).send()
})

// Verify the B2 upload and create permanent media metadata.
router.post('/:id/complete', requireAuth, async (req, res) => {
  const reservationId = req.params.id
  const userId = req.auth?.userId

  if (!userId) {
    return res.status(401).json({
      error: 'Authentication required',
    })
  }

  if (
    typeof reservationId !== 'string' ||
    !z.string().uuid().safeParse(reservationId).success
  ) {
    return res.status(400).json({
      error: 'Invalid upload reservation ID',
    })
  }

  const existingMedia = await db.orm.public.Media.where({
    id: reservationId,
  }).first()

  if (existingMedia) {
    if (existingMedia.userId !== userId) {
      return res.status(404).json({
        error: 'Upload reservation not found',
      })
    }

    // Clean up a leftover reservation from a previous completion.
    await db.orm.public.UploadReservation.where({
      id: reservationId,
    }).delete()

    return res.status(200).json({
      data: {
        id: existingMedia.id,
        status: existingMedia.status,
      },
    })
  }

  const reservation = await db.orm.public.UploadReservation.where({
    id: reservationId,
  }).first()

  if (!reservation || reservation.userId !== userId) {
    return res.status(404).json({
      error: 'Upload reservation not found',
    })
  }

  if (new Date(reservation.expiresAt).getTime() <= Date.now()) {
    return res.status(410).json({
      error: 'Upload reservation has expired',
    })
  }

  let metadata

  try {
    metadata = await getOriginalObjectMetadata(reservation.objectKey)
  } catch (error) {
    console.error('B2 metadata verification failed:', error)

    return res.status(500).json({
      error: 'B2 metadata verification failed.',
    })
  }

  if (
    metadata.fileName !== reservation.objectKey ||
    metadata.contentType !== reservation.contentType ||
    metadata.contentLength == null ||
    BigInt(metadata.contentLength) !== BigInt(reservation.size) ||
    !metadata.fileId
  ) {
    return res.status(422).json({
      error: 'Uploaded file does not match the reserved upload',
    })
  }

  // Recheck expiry before attempting to consume the reservation.
  if (new Date(reservation.expiresAt).getTime() <= Date.now()) {
    return res.status(410).json({
      error: 'Upload reservation has expired',
    })
  }

  const completed = await db.transaction(async (tx) => {
    // Atomically claim the reservation using its original expiry value.
    const claimedReservation = await tx.orm.public.UploadReservation.where({
      id: reservation.id,
      userId,
      expiresAt: reservation.expiresAt,
    }).update({
      expiresAt: new Date().toISOString(),
    })

    if (!claimedReservation) {
      return false
    }

    await tx.orm.public.Media.create({
      id: reservation.id,
      userId: reservation.userId,
      folderId: reservation.folderId,
      originalKey: reservation.objectKey,
      originalFileId: metadata.fileId,
      originalFilename: reservation.filename,
      originalMimeType: reservation.contentType,
      originalSize: BigInt(reservation.size),
      status: 'UPLOADED',
    })

    await tx.orm.public.UploadReservation.where({
      id: reservation.id,
    }).delete()

    return true
  })

  if (!completed) {
    return res.status(410).json({
      error: 'Upload reservation has expired or was cancelled',
    })
  }

  res.setHeader('Cache-Control', 'no-store')

  return res.status(200).json({
    data: {
      id: reservation.id,
      status: 'UPLOADED',
    },
  })
})

// Permanently delete standalone media and all its stored objects.
router.delete('/:id', requireAuth, async (req, res) => {
  const mediaId = req.params.id
  const userId = req.auth?.userId

  if (!userId) {
    return res.status(401).json({
      error: 'Authentication required',
    })
  }

  if (
    typeof mediaId !== 'string' ||
    !z.string().uuid().safeParse(mediaId).success
  ) {
    return res.status(400).json({
      error: 'Invalid media ID',
    })
  }

  try {
    const result = await withMediaPublicationLock(userId, async () => {
      const media = await db.orm.public.Media.where({
        id: mediaId,
        userId,
      }).first()

      if (!media) {
        return 'NOT_FOUND' as const
      }

      // Never delete media that belongs to a post.
      const postMedia = await db.orm.public.PostMedia.where({
        mediaId,
      }).first()

      if (postMedia) {
        return 'ATTACHED_TO_POST' as const
      }

      // DELETING is also accepted so a failed deletion can be retried.
      if (media.status !== 'DELETING') {
        await db.orm.public.Media.where({
          id: mediaId,
          userId,
        }).update({
          status: 'DELETING',
        })
      }

      const variants = await db.orm.public.MediaVariant.where({
        mediaId,
      }).all()

      // stagingCleanedAt means the staging original and variants
      // have already been cleaned up.
      if (!media.stagingCleanedAt) {
        await deleteOriginalObject(media.originalKey)

        for (const variant of variants) {
          await deleteOriginalObject(variant.objectKey)
        }
      }

      if (media.publicOriginalKey) {
        await deletePublicObject(media.publicOriginalKey)
      }

      for (const variant of variants) {
        if (variant.publicObjectKey) {
          await deletePublicObject(variant.publicObjectKey)
        }
      }

      // Relations configured with onDelete: Cascade / SetNull
      // are handled by the database.
      await db.orm.public.Media.where({
        id: mediaId,
        userId,
        status: 'DELETING',
      }).delete()

      return 'DELETED' as const
    })

    if (result === 'NOT_FOUND') {
      return res.status(404).json({
        error: 'Media not found',
      })
    }

    if (result === 'ATTACHED_TO_POST') {
      return res.status(409).json({
        error: 'Media attached to a post cannot be deleted independently.',
      })
    }

    return res.status(204).send()
  } catch (error) {
    console.error('Failed to permanently delete media:', error)

    // Keep DELETING status so the operation can be retried.
    return res.status(500).json({
      error: 'Failed to permanently delete media. Please try again.',
    })
  }
})

export default router
