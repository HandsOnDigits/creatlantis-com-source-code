import { Router } from 'express'
import { z } from 'zod'
import { createHash, randomBytes } from 'node:crypto'

import { db } from '../../src/prisma/db'
import { requireAuth } from '../auth/auth.middleware'
import { downloadOriginalBuffer } from '../storage/b2.client'
import { downloadPublicObjectBuffer } from '../storage/b2.public'

import { getOrCreateReferenceThumbnail } from './reference-thumbnail.service'
import { withMediaPublicationLock } from '../storage/media-publication-lock'
import {
  encryptDownloadToken,
  decryptDownloadToken,
} from './download-token-crypto'

const router = Router()

const MAX_THUMBNAIL_SIZE = 10 * 1024 * 1024
const MAX_DOWNLOAD_SIZE = 10 * 1024 * 1024

const expiryDurations = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
} as const

function createAttachmentDisposition(filename: string): string {
  const safeFilename =
    filename
      .replace(/[\r\n"]/g, '_')
      .replace(/[^\x20-\x7E]/g, '_')
      .trim() || 'download'

  return `attachment; filename="${safeFilename}"; filename*=UTF-8''${encodeURIComponent(filename)}`
}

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

    const buffer = variant.publicObjectKey
      ? await downloadPublicObjectBuffer(
          variant.publicObjectKey,
          Number(variant.size),
          'image/webp',
          MAX_THUMBNAIL_SIZE,
        )
      : await downloadOriginalBuffer(variant.objectKey, MAX_THUMBNAIL_SIZE)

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

  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return res.status(404).end()
  }

  try {
    const tokenHash = createHash('sha256').update(token).digest('hex')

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

    if (!media || !media.originalKey) {
      return res.status(404).end()
    }

    const buffer = await downloadOriginalBuffer(
      media.originalKey,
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
    const result = await withMediaPublicationLock(userId, async () => {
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

      const token = randomBytes(32).toString('base64url')
      const tokenHash = createHash('sha256').update(token).digest('hex')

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

router.get('/', async (req, res) => {
  const userId = req.auth!.userId
  const apiPublicUrl = process.env['API_PUBLIC_URL']?.replace(/\/+$/, '')

  if (!apiPublicUrl) {
    return res.status(500).json({
      error: 'API_PUBLIC_URL is not configured.',
    })
  }

  const references = await db.orm.public.MediaReference.where({
    ownerId: userId,
  })
    .select(
      'id',
      'mediaId',
      'variantId',
      'tokenCiphertext',
      'expiresAt',
      'revokedAt',
      'createdAt',
    )
    .orderBy((reference) => reference.createdAt.desc())
    .all()

  const data = await Promise.all(
    references.map(async (reference) => {
      const media = await db.orm.public.Media.where({
        id: reference.mediaId,
        userId,
      })
        .select('originalFilename')
        .first()

      let url: string | null = null

      if (reference.tokenCiphertext) {
        try {
          const token = decryptDownloadToken(reference.tokenCiphertext)

          if (/^[A-Za-z0-9_-]{43}$/.test(token)) {
            const tokenHash = createHash('sha256').update(token).digest('hex')

            if (
              tokenHash ===
              (
                await db.orm.public.MediaReference.where({
                  id: reference.id,
                  ownerId: userId,
                })
                  .select('tokenHash')
                  .first()
              )?.tokenHash
            ) {
              url = `${apiPublicUrl}/api/references/public/${token}`
            }
          }
        } catch (error) {
          console.error('Failed to recover media reference URL:', error)
        }
      }

      return {
        id: reference.id,
        mediaId: reference.mediaId,
        variantId: reference.variantId,
        filename: media?.originalFilename ?? 'Image',
        url,
        expiresAt: reference.expiresAt,
        revokedAt: reference.revokedAt,
        createdAt: reference.createdAt,
      }
    }),
  )

  res.setHeader('Cache-Control', 'no-store')

  return res.json({ data })
})

router.get('/downloads/:id/url', async (req, res) => {
  const userId = req.auth!.userId
  const referenceId = req.params.id

  if (!z.string().uuid().safeParse(referenceId).success) {
    return res.status(400).json({
      error: 'Invalid download reference ID.',
    })
  }

  const reference = await db.orm.public.MediaDownloadReference.where({
    id: referenceId,
    ownerId: userId,
  }).first()

  if (!reference) {
    return res.status(404).json({
      error: 'Download reference not found.',
    })
  }

  if (!reference.tokenCiphertext) {
    return res.status(409).json({
      error:
        'This link was created before URL recovery was supported. Create a new link to save its URL.',
    })
  }

  const apiPublicUrl = process.env['API_PUBLIC_URL']?.replace(/\/+$/, '')

  if (!apiPublicUrl) {
    return res.status(500).json({
      error: 'API_PUBLIC_URL is not configured.',
    })
  }

  try {
    const token = decryptDownloadToken(reference.tokenCiphertext)

    return res.json({
      data: {
        url: `${apiPublicUrl}/api/references/download/${token}`,
      },
    })
  } catch (error) {
    console.error('Failed to decrypt media download reference:', error)

    return res.status(500).json({
      error: 'Failed to recover download URL.',
    })
  }
})

router.get('/downloads', async (req, res) => {
  const references = await db.orm.public.MediaDownloadReference.where({
    ownerId: req.auth!.userId,
  })
    .select('id', 'mediaId', 'expiresAt', 'revokedAt', 'createdAt')
    .orderBy((reference) => reference.createdAt.desc())
    .all()

  return res.json({
    data: references,
  })
})

router.post('/downloads/:id/revoke', async (req, res) => {
  const id = req.params.id

  if (!z.string().uuid().safeParse(id).success) {
    return res.status(400).json({
      error: 'Invalid download reference ID.',
    })
  }

  const reference = await db.orm.public.MediaDownloadReference.where({
    id,
    ownerId: req.auth!.userId,
  }).first()

  if (!reference) {
    return res.status(404).json({
      error: 'Download reference not found.',
    })
  }

  if (reference.revokedAt === null) {
    await db.orm.public.MediaDownloadReference.where({
      id,
      ownerId: req.auth!.userId,
    }).update({
      revokedAt: new Date().toISOString(),
    })
  }

  return res.json({
    success: true,
  })
})

router.delete('/downloads/:id', async (req, res) => {
  const id = req.params.id

  if (!z.string().uuid().safeParse(id).success) {
    return res.status(400).json({
      error: 'Invalid download reference ID.',
    })
  }

  const reference = await db.orm.public.MediaDownloadReference.where({
    id,
    ownerId: req.auth!.userId,
  }).first()

  if (!reference) {
    return res.status(404).json({
      error: 'Download reference not found.',
    })
  }

  await db.orm.public.MediaDownloadReference.where({
    id,
    ownerId: req.auth!.userId,
  }).delete()

  return res.json({
    success: true,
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
