import { Router } from 'express'
import { z } from 'zod'
import { hashReferenceToken, isReferenceToken } from './reference-token'

import { db } from '../../src/prisma/db'
import { decryptDownloadToken } from './download-token-crypto'

const router = Router()

// List image references.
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

          if (isReferenceToken(token)) {
            const tokenHash = hashReferenceToken(token)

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

// Recover a download URL.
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

// List download references.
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

// Revoke a download reference.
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

// Delete a download reference.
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

// Revoke an image reference.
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

// Delete an image reference.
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
