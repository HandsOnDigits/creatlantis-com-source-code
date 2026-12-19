import { Router } from 'express'
import { z } from 'zod'
import { createReferenceToken } from './reference-token'

import { db } from '../../src/prisma/db'
import { getOrCreateReferenceThumbnail } from './reference-thumbnail.service'
import { withMediaPublicationLock } from '../storage/media-publication-lock'
import { encryptDownloadToken } from './download-token-crypto'

import { isJournalReferenceEligible } from '../storage/content-visibility.service'

const router = Router()

const expiryDurations = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
} as const

const createReferenceSchema = z.object({
  expiresIn: z.enum(['1h', '24h', '7d']).nullable().default(null),
})

router.post('/media/:mediaId', async (req, res) => {
  const parsed = createReferenceSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid reference settings.',
      details: parsed.error.flatten(),
    })
  }

  const userId = req.auth!.userId
  const mediaId = req.params.mediaId

  if (!z.string().uuid().safeParse(mediaId).success) {
    return res.status(400).json({
      error: 'Invalid media ID.',
    })
  }

  const apiPublicUrl = process.env['API_PUBLIC_URL']?.replace(/\/+$/, '')

  if (!apiPublicUrl) {
    return res.status(500).json({
      error: 'API_PUBLIC_URL is not configured.',
    })
  }

  try {
    const result = await withMediaPublicationLock(userId, async () => {
      const variant = await getOrCreateReferenceThumbnail(mediaId, userId)

      const { token, tokenHash } = createReferenceToken()

      const expiresAt = parsed.data.expiresIn
        ? new Date(
            Date.now() + expiryDurations[parsed.data.expiresIn],
          ).toISOString()
        : null

      const reference = await db.orm.public.MediaReference.create({
        ownerId: userId,
        mediaId,
        variantId: variant.id,
        tokenHash,
        tokenCiphertext: encryptDownloadToken(token),
        expiresAt,
      })

      return { reference, token, expiresAt }
    })

    return res.status(201).json({
      data: {
        id: result.reference.id,
        mediaId,
        url: `${apiPublicUrl}/api/references/public/${result.token}`,
        expiresAt: result.expiresAt,
        createdAt: result.reference.createdAt,
      },
    })
  } catch (error) {
    console.error('Failed to create media reference:', error)

    return res.status(500).json({
      error: 'Failed to create media reference.',
    })
  }
})

router.post('/downloads/media/:mediaId', async (req, res) => {
  const parsed = createReferenceSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid download settings.',
      details: parsed.error.flatten(),
    })
  }

  const userId = req.auth!.userId
  const mediaId = req.params.mediaId

  if (!z.string().uuid().safeParse(mediaId).success) {
    return res.status(400).json({
      error: 'Invalid media ID.',
    })
  }

  const apiPublicUrl = process.env['API_PUBLIC_URL']?.replace(/\/+$/, '')

  if (!apiPublicUrl) {
    return res.status(500).json({
      error: 'API_PUBLIC_URL is not configured.',
    })
  }

  try {
    const result = await withMediaPublicationLock(userId, async () => {
      const media = await db.orm.public.Media.where({
        id: mediaId,
        userId,
        status: 'READY',
      }).first()

      if (!media || !media.originalKey) {
        return null
      }

      const { token, tokenHash } = createReferenceToken()

      const expiresAt = parsed.data.expiresIn
        ? new Date(
            Date.now() + expiryDurations[parsed.data.expiresIn],
          ).toISOString()
        : null

      const reference = await db.orm.public.MediaDownloadReference.create({
        ownerId: userId,
        mediaId,
        tokenHash,
        tokenCiphertext: encryptDownloadToken(token),
        expiresAt,
      })

      return { reference, token, expiresAt }
    })

    if (!result) {
      return res.status(404).json({
        error: 'Ready media not found.',
      })
    }

    return res.status(201).json({
      data: {
        id: result.reference.id,
        mediaId,
        url: `${apiPublicUrl}/api/references/download/${result.token}`,
        expiresAt: result.expiresAt,
        createdAt: result.reference.createdAt,
      },
    })
  } catch (error) {
    console.error('Failed to create media download reference:', error)

    return res.status(500).json({
      error: 'Failed to create media download reference.',
    })
  }
})

router.post('/journals/:postId', async (req, res) => {
  const parsed = createReferenceSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid journal reference settings.',
      details: parsed.error.flatten(),
    })
  }

  const userId = req.auth!.userId
  const postId = Number(req.params.postId)

  if (!Number.isSafeInteger(postId) || postId <= 0) {
    return res.status(400).json({
      error: 'Invalid journal ID.',
    })
  }

  const webPublicUrl = process.env['WEB_PUBLIC_URL']?.replace(/\/+$/, '')

  if (!webPublicUrl) {
    return res.status(500).json({
      error: 'WEB_PUBLIC_URL is not configured.',
    })
  }

  try {
    const post = await db.orm.public.Post.where({
      id: postId,
      authorId: userId,
      type: 'JOURNAL',
      publicationStatus: 'APPROVED',
    })
      .select('id')
      .first()

    if (!post || !(await isJournalReferenceEligible(db, post.id, userId))) {
      return res.status(404).json({
        error: 'Eligible journal not found.',
      })
    }

    const { token, tokenHash } = createReferenceToken()

    const expiresAt = parsed.data.expiresIn
      ? new Date(
          Date.now() + expiryDurations[parsed.data.expiresIn],
        ).toISOString()
      : null

    const reference = await db.orm.public.JournalReference.create({
      ownerId: userId,
      postId: post.id,
      tokenHash,
      tokenCiphertext: encryptDownloadToken(token),
      expiresAt,
    })

    return res.status(201).json({
      data: {
        id: reference.id,
        postId: post.id,
        url: `${webPublicUrl}/references/journal/${token}`,
        expiresAt,
        createdAt: reference.createdAt,
      },
    })
  } catch (error) {
    console.error('Failed to create journal reference:', error)

    return res.status(500).json({
      error: 'Failed to create journal reference.',
    })
  }
})

export default router
