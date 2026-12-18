import { Router } from 'express'
import { hashReferenceToken, isReferenceToken } from './reference-token'

import { db } from '../../src/prisma/db'
import { downloadPublicObjectBuffer } from '../storage/b2.public'

import { getPublicPostDetail } from '../posts/public-post-detail.service'

const router = Router()

const MAX_THUMBNAIL_SIZE = 10 * 1024 * 1024
const MAX_DOWNLOAD_SIZE = 10 * 1024 * 1024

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

// Public journal reference endpoint. The token grants access only while
// the reference remains active and the journal remains publicly eligible.
router.get('/journal/:token', async (req, res) => {
  const token = req.params.token

  if (!isReferenceToken(token)) {
    return res.status(404).end()
  }

  try {
    const tokenHash = hashReferenceToken(token)

    const reference = await db.orm.public.JournalReference.where({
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

    const data = await getPublicPostDetail(
      reference.postId,
      reference.ownerId,
      'JOURNAL',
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
