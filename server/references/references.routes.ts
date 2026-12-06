import { Router } from 'express'
import { z } from 'zod'
import { createHash, randomBytes } from 'node:crypto'

import { db } from '../../src/prisma/db'
import { requireAuth } from '../auth/auth.middleware'
import { downloadOriginalBuffer } from '../storage/b2.client'
import { getOrCreateReferenceThumbnail } from './reference-thumbnail.service'

const router = Router()

const MAX_THUMBNAIL_SIZE = 10 * 1024 * 1024

const expiryDurations = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
} as const

const createReferenceSchema = z.object({
  expiresIn: z.enum(['1h', '24h', '7d']).nullable().default(null),
})

// Public token endpoint. It deliberately appears before requireAuth.
router.get('/public/:token', async (req, res) => {
  const token = req.params.token

  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return res.status(404).end()
  }

  try {
    const tokenHash = createHash('sha256').update(token).digest('hex')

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

    const buffer = await downloadOriginalBuffer(
      variant.objectKey,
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

// All management endpoints below this point require authentication.
router.use(requireAuth)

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
    const variant = await getOrCreateReferenceThumbnail(mediaId, userId)

    const token = randomBytes(32).toString('base64url')
    const tokenHash = createHash('sha256').update(token).digest('hex')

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
      expiresAt,
    })

    return res.status(201).json({
      data: {
        id: reference.id,
        mediaId,
        url: `${apiPublicUrl}/api/references/public/${token}`,
        expiresAt,
        createdAt: reference.createdAt,
      },
    })
  } catch (error) {
    console.error('Failed to create media reference:', error)

    return res.status(500).json({
      error: 'Failed to create media reference.',
    })
  }
})

router.get('/', async (req, res) => {
  const references = await db.orm.public.MediaReference.where({
    ownerId: req.auth!.userId,
  })
    .select('id', 'mediaId', 'variantId', 'expiresAt', 'revokedAt', 'createdAt')
    .orderBy((reference) => reference.createdAt.desc())
    .all()

  return res.json({
    data: references,
  })
})

router.post('/:id/revoke', async (req, res) => {
  const userId = req.auth!.userId
  const referenceId = req.params.id

  if (!z.string().uuid().safeParse(referenceId).success) {
    return res.status(400).json({
      error: 'Invalid reference ID.',
    })
  }

  const reference = await db.orm.public.MediaReference.where({
    id: referenceId,
    ownerId: userId,
  }).first()

  if (!reference) {
    return res.status(404).json({
      error: 'Reference not found.',
    })
  }

  if (!reference.revokedAt) {
    await db.orm.public.MediaReference.where({
      id: referenceId,
      ownerId: userId,
      revokedAt: null,
    }).update({
      revokedAt: new Date().toISOString(),
    })
  }

  return res.json({
    data: {
      id: referenceId,
      revoked: true,
    },
  })
})

router.delete('/:id', async (req, res) => {
  const userId = req.auth!.userId
  const referenceId = req.params.id

  if (!z.string().uuid().safeParse(referenceId).success) {
    return res.status(400).json({
      error: 'Invalid reference ID.',
    })
  }

  const reference = await db.orm.public.MediaReference.where({
    id: referenceId,
    ownerId: userId,
  }).first()

  if (!reference) {
    return res.status(404).json({
      error: 'Reference not found.',
    })
  }

  await db.orm.public.MediaReference.where({
    id: referenceId,
    ownerId: userId,
  }).delete()

  return res.json({
    data: {
      id: referenceId,
      deleted: true,
    },
  })
})

export default router
