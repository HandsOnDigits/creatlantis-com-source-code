import { Router } from 'express'
import { z } from 'zod'
import { hashReferenceToken } from './reference-token'

import { db } from '../../src/prisma/db'
import { decryptDownloadToken } from './download-token-crypto'

const router = Router()

const resolveReferenceSchema = z.object({
  url: z.string().trim().url().max(2048),
})

router.post('/resolve', async (req, res) => {
  const parsed = resolveReferenceSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid media reference URL.',
    })
  }

  const apiPublicUrl = process.env['API_PUBLIC_URL']?.replace(/\/+$/, '')

  if (!apiPublicUrl) {
    return res.status(500).json({
      error: 'API_PUBLIC_URL is not configured.',
    })
  }

  const userId = req.auth!.userId

  try {
    const suppliedUrl = new URL(parsed.data.url)
    const configuredUrl = new URL(apiPublicUrl)

    if (
      suppliedUrl.origin !== configuredUrl.origin ||
      suppliedUrl.username ||
      suppliedUrl.password ||
      suppliedUrl.search ||
      suppliedUrl.hash
    ) {
      return res.status(400).json({
        error: 'Only CreAtlantis media-reference URLs are supported.',
      })
    }

    const match = suppliedUrl.pathname.match(
      /^\/api\/references\/public\/([A-Za-z0-9_-]{43})$/,
    )

    if (!match) {
      return res.status(400).json({
        error: 'Invalid CreAtlantis media-reference URL.',
      })
    }

    const token = match[1]
    const tokenHash = hashReferenceToken(token)

    const reference = await db.orm.public.MediaReference.where({
      tokenHash,
      ownerId: userId,
      revokedAt: null,
      expiresAt: null,
    }).first()

    if (!reference?.tokenCiphertext) {
      return res.status(404).json({
        error: 'Permanent active media reference not found.',
      })
    }

    const storedToken = decryptDownloadToken(reference.tokenCiphertext)

    if (storedToken !== token) {
      return res.status(404).json({
        error: 'Media reference not found.',
      })
    }

    const [media, variant] = await Promise.all([
      db.orm.public.Media.where({
        id: reference.mediaId,
        userId,
        status: 'READY',
      }).first(),

      db.orm.public.MediaVariant.where({
        id: reference.variantId,
        mediaId: reference.mediaId,
        format: 'WEBP',
      }).first(),
    ])

    if (!media || !variant) {
      return res.status(404).json({
        error: 'Referenced media is not available.',
      })
    }

    return res.json({
      data: {
        id: reference.id,
        mediaId: reference.mediaId,
        url: `${apiPublicUrl}/api/references/public/${token}`,
      },
    })
  } catch (error) {
    console.error('Failed to validate media reference URL:', error)

    return res.status(400).json({
      error: 'Invalid CreAtlantis media-reference URL.',
    })
  }
})

export default router
