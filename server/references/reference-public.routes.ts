import { Router } from 'express'
import { hashReferenceToken, isReferenceToken } from './reference-token'

import { db } from '../../src/prisma/db'
import { downloadPublicObjectBuffer } from '../storage/b2.public'

import { getJournalReferenceDetail } from '../posts/journal-reference-detail.service'
import { isJournalReferenceEligible } from '../storage/content-visibility.service'
import { downloadOriginalBuffer } from '../storage/b2.staging'

const router = Router()

const MAX_THUMBNAIL_SIZE = 10 * 1024 * 1024
const MAX_DOWNLOAD_SIZE = 12 * 1024 * 1024
const MAX_JOURNAL_MEDIA_SIZE = 12 * 1024 * 1024

const allowedJournalImageTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
])

async function isJournalReferenceMedia(
  reference: NonNullable<Awaited<ReturnType<typeof getActiveJournalReference>>>,
  mediaId: string,
): Promise<boolean> {
  const media = await db.orm.public.Media.where({
    id: mediaId,
    userId: reference.ownerId,
    status: 'READY',
  })
    .select('id')
    .first()

  if (!media) return false

  if (
    await db.orm.public.PostMedia.where({
      postId: reference.postId,
      mediaId,
    }).first()
  ) {
    return true
  }

  const post = await db.orm.public.Post.where({
    id: reference.postId,
    authorId: reference.ownerId,
    type: 'JOURNAL',
    publicationStatus: 'APPROVED',
    thumbnailMediaId: mediaId,
  })
    .select('id')
    .first()

  return Boolean(post)
}

async function isJournalReferenceThumbnailVariant(
  reference: NonNullable<Awaited<ReturnType<typeof getActiveJournalReference>>>,
  mediaId: string,
  variantId: string,
): Promise<boolean> {
  const post = await db.orm.public.Post.where({
    id: reference.postId,
    authorId: reference.ownerId,
    type: 'JOURNAL',
    publicationStatus: 'APPROVED',
  })
    .select('thumbnailReferenceId')
    .first()

  if (!post?.thumbnailReferenceId) return false

  const thumbnailReference = await db.orm.public.MediaReference.where({
    id: post.thumbnailReferenceId,
    ownerId: reference.ownerId,
    mediaId,
    expiresAt: null,
    revokedAt: null,
    variantId,
  })
    .select('id')
    .first()

  if (!thumbnailReference) return false

  const media = await db.orm.public.Media.where({
    id: mediaId,
    userId: reference.ownerId,
    status: 'READY',
  })
    .select('id')
    .first()

  if (!media) return false

  const variant = await db.orm.public.MediaVariant.where({
    id: variantId,
    mediaId,
  })
    .select('id', 'publicObjectKey')
    .first()

  return Boolean(variant?.publicObjectKey)
}

function sendJournalImage(
  res: import('express').Response,
  buffer: Buffer,
  contentType: string,
) {
  res
    .status(200)
    .set({
      'Content-Type': contentType,
      'Content-Length': String(buffer.length),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    })
    .send(buffer)
}

async function getActiveJournalReference(token: string) {
  if (!isReferenceToken(token)) return null

  const reference = await db.orm.public.JournalReference.where({
    tokenHash: hashReferenceToken(token),
    revokedAt: null,
  }).first()

  if (
    !reference ||
    (reference.expiresAt !== null &&
      new Date(reference.expiresAt).getTime() <= Date.now())
  ) {
    return null
  }

  if (
    !(await isJournalReferenceEligible(db, reference.postId, reference.ownerId))
  ) {
    return null
  }

  return reference
}

function createAttachmentDisposition(filename: string): string {
  const safeFilename =
    filename
      .replace(/[\r\n"]/g, '_')
      .replace(/[^\x20-\x7E]/g, '_')
      .trim() || 'download'

  return `attachment; filename="${safeFilename}"; filename*=UTF-8''${encodeURIComponent(filename)}`
}

// Public token endpoint. No authentication required.
router.get('/public/:token', async (req, res) => {
  const token = req.params.token

  if (!isReferenceToken(token)) {
    return res.status(404).end()
  }

  try {
    const tokenHash = hashReferenceToken(token)

    const reference = await db.orm.public.MediaReference.where({
      tokenHash,
    }).first()

    if (
      !reference ||
      reference.revokedAt !== null ||
      (reference.expiresAt !== null &&
        new Date(reference.expiresAt).getTime() <= Date.now())
    ) {
      return res.status(404).end()
    }

    const [media, variant] = await Promise.all([
      db.orm.public.Media.where({
        id: reference.mediaId,
        userId: reference.ownerId,
        status: 'READY',
      }).first(),

      db.orm.public.MediaVariant.where({
        id: reference.variantId,
        mediaId: reference.mediaId,
        format: 'WEBP',
      }).first(),
    ])

    if (!media || !variant) {
      return res.status(404).end()
    }

    if (!variant.publicObjectKey) {
      return res.status(404).end()
    }

    const buffer = await downloadPublicObjectBuffer(
      variant.publicObjectKey,
      Number(variant.size),
      'image/webp',
      MAX_THUMBNAIL_SIZE,
    )

    res.setHeader('Content-Type', 'image/webp')
    res.setHeader('Content-Length', buffer.byteLength)
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')

    return res.status(200).send(buffer)
  } catch (error) {
    console.error('Failed to resolve media reference:', error)

    return res.status(500).end()
  }
})

// Public download endpoint. The token grants access to the private original.
router.get('/download/:token', async (req, res) => {
  const token = req.params.token

  if (!isReferenceToken(token)) {
    return res.status(404).end()
  }

  try {
    const tokenHash = hashReferenceToken(token)

    const reference = await db.orm.public.MediaDownloadReference.where({
      tokenHash,
    }).first()

    if (
      !reference ||
      reference.revokedAt !== null ||
      (reference.expiresAt !== null &&
        new Date(reference.expiresAt).getTime() <= Date.now())
    ) {
      return res.status(404).end()
    }

    const media = await db.orm.public.Media.where({
      id: reference.mediaId,
      userId: reference.ownerId,
      status: 'READY',
    }).first()

    if (
      !media ||
      !media.publicOriginalKey ||
      !media.originalSize ||
      media.originalSize <= 0n ||
      media.originalSize > BigInt(MAX_DOWNLOAD_SIZE)
    ) {
      return res.status(404).end()
    }

    const buffer = await downloadPublicObjectBuffer(
      media.publicOriginalKey,
      Number(media.originalSize),
      media.originalMimeType,
      MAX_DOWNLOAD_SIZE,
    )

    res.setHeader('Content-Type', media.originalMimeType)
    res.setHeader('Content-Length', buffer.byteLength)
    res.setHeader(
      'Content-Disposition',
      createAttachmentDisposition(media.originalFilename),
    )
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')

    return res.status(200).send(buffer)
  } catch (error) {
    console.error('Failed to resolve media download reference:', error)

    return res.status(500).end()
  }
})

router.get('/journal/:token/media/:mediaId', async (req, res) => {
  try {
    const reference = await getActiveJournalReference(req.params.token)
    if (!reference) {
      res.sendStatus(404)
      return
    }

    const mediaId = req.params.mediaId
    if (!(await isJournalReferenceMedia(reference, mediaId))) {
      res.sendStatus(404)
      return
    }

    const media = await db.orm.public.Media.where({
      id: mediaId,
      userId: reference.ownerId,
      status: 'READY',
    })
      .select(
        'id',
        'originalKey',
        'publicOriginalKey',
        'originalMimeType',
        'originalSize',
      )
      .first()

    if (
      !media ||
      !allowedJournalImageTypes.has(media.originalMimeType) ||
      media.originalSize === null
    ) {
      res.sendStatus(404)
      return
    }

    const size = Number(media.originalSize)
    if (
      !Number.isSafeInteger(size) ||
      size <= 0 ||
      size > MAX_JOURNAL_MEDIA_SIZE
    ) {
      res.sendStatus(404)
      return
    }

    const buffer = media.publicOriginalKey
      ? await downloadPublicObjectBuffer(
          media.publicOriginalKey,
          size,
          media.originalMimeType,
          MAX_JOURNAL_MEDIA_SIZE,
        )
      : await downloadOriginalBuffer(media.originalKey, MAX_JOURNAL_MEDIA_SIZE)

    sendJournalImage(res, buffer, media.originalMimeType)
  } catch (error) {
    console.error('Failed to serve private journal media:', error)
    res.sendStatus(404)
  }
})

router.get('/journal/:token/variants/:variantId', async (req, res) => {
  try {
    const reference = await getActiveJournalReference(req.params.token)
    if (!reference) {
      res.sendStatus(404)
      return
    }

    const variant = await db.orm.public.MediaVariant.where({
      id: req.params.variantId,
    })
      .select('id', 'mediaId', 'format', 'size', 'objectKey', 'publicObjectKey')
      .first()

    if (!variant) {
      res.sendStatus(404)
      return
    }

    const hasFullMediaAccess = await isJournalReferenceMedia(
      reference,
      variant.mediaId,
    )

    const isSelectedThumbnail =
      !hasFullMediaAccess &&
      (await isJournalReferenceThumbnailVariant(
        reference,
        variant.mediaId,
        variant.id,
      ))

    if (!hasFullMediaAccess && !isSelectedThumbnail) {
      res.sendStatus(404)
      return
    }

    if (isSelectedThumbnail && !variant.publicObjectKey) {
      res.sendStatus(404)
      return
    }

    const size = Number(variant.size)
    if (
      !Number.isSafeInteger(size) ||
      size <= 0 ||
      size > MAX_JOURNAL_MEDIA_SIZE
    ) {
      res.sendStatus(404)
      return
    }

    const contentType =
      variant.format === 'WEBP'
        ? 'image/webp'
        : variant.format === 'AVIF'
          ? 'image/avif'
          : null

    if (!contentType) {
      res.sendStatus(404)
      return
    }

    const buffer = variant.publicObjectKey
      ? await downloadPublicObjectBuffer(
          variant.publicObjectKey,
          size,
          contentType,
          MAX_JOURNAL_MEDIA_SIZE,
        )
      : await downloadOriginalBuffer(variant.objectKey, MAX_JOURNAL_MEDIA_SIZE)

    sendJournalImage(res, buffer, contentType)
  } catch (error) {
    console.error('Failed to serve private journal variant:', error)
    res.sendStatus(404)
  }
})

// Public journal reference endpoint. The token grants access only while
// the reference remains active and the journal remains publicly eligible.
router.get('/journal/:token', async (req, res) => {
  const token = req.params.token

  try {
    const reference = await getActiveJournalReference(token)

    if (!reference) {
      return res.status(404).end()
    }

    const data = await getJournalReferenceDetail(
      reference.postId,
      reference.ownerId,
      token,
    )

    if (!data) {
      return res.status(404).end()
    }

    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')

    return res.json({ data })
  } catch (error) {
    console.error('Failed to resolve journal reference:', error)

    return res.status(500).end()
  }
})

export default router
