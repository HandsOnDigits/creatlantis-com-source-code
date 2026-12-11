import { Router } from 'express'
import { z } from 'zod'
import { createReferenceToken, hashReferenceToken } from './reference-token'

import { db } from '../../src/prisma/db'
import {
  decryptDownloadToken,
  encryptDownloadToken,
} from './download-token-crypto'
import { getOrCreateReferenceThumbnail } from './reference-thumbnail.service'
import { withMediaPublicationLock } from '../storage/media-publication-lock'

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
      /^\/api\/references\/(public|download)\/([A-Za-z0-9_-]{43})$/,
    )

    if (!match) {
      return res.status(400).json({
        error: 'Invalid CreAtlantis media-reference URL.',
      })
    }

    const referenceType = match[1]
    const token = match[2]
    const tokenHash = hashReferenceToken(token)

    if (referenceType === 'public') {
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
    }

    // Download references are separate records. Convert a permanent
    // download reference into a permanent image-preview reference.
    const downloadReference = await db.orm.public.MediaDownloadReference.where({
      tokenHash,
      ownerId: userId,
      revokedAt: null,
      expiresAt: null,
    }).first()

    if (!downloadReference?.tokenCiphertext) {
      return res.status(404).json({
        error: 'Permanent active download reference not found.',
      })
    }

    const storedToken = decryptDownloadToken(downloadReference.tokenCiphertext)

    if (storedToken !== token) {
      return res.status(404).json({
        error: 'Download reference not found.',
      })
    }

    const result = await withMediaPublicationLock(userId, async () => {
      const media = await db.orm.public.Media.where({
        id: downloadReference.mediaId,
        userId,
        status: 'READY',
      }).first()

      if (!media) {
        return null
      }

      const variant = await getOrCreateReferenceThumbnail(
        downloadReference.mediaId,
        userId,
      )

      const { token: previewToken, tokenHash: previewTokenHash } =
        createReferenceToken()

      const reference = await db.orm.public.MediaReference.create({
        ownerId: userId,
        mediaId: downloadReference.mediaId,
        variantId: variant.id,
        tokenHash: previewTokenHash,
        tokenCiphertext: encryptDownloadToken(previewToken),
        expiresAt: null,
      })

      return {
        reference,
        token: previewToken,
      }
    })

    if (!result) {
      return res.status(404).json({
        error: 'Referenced media is not available.',
      })
    }

    return res.json({
      data: {
        id: result.reference.id,
        mediaId: downloadReference.mediaId,
        url: `${apiPublicUrl}/api/references/public/${result.token}`,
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
