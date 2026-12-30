import { Router } from 'express'
import { z } from 'zod'
import { hashReferenceToken, isReferenceToken } from './reference-token'

import { db } from '../../src/prisma/db'
import { decryptDownloadToken } from './download-token-crypto'
import { downloadOriginalBuffer } from '../storage/b2.staging'
import {
  permanentlyDeleteJournalFromReference,
  permanentlyDeleteMediaFromReference,
} from './reference-content-delete.service'

import { downloadPublicObjectBuffer } from '../storage/b2.public'

const allowedPreviewTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
])

const MAX_PREVIEW_SIZE = 10 * 1024 * 1024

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

// List journal references.
router.get('/journals', async (req, res) => {
  const userId = req.auth!.userId
  const apiPublicUrl = process.env['API_PUBLIC_URL']?.replace(/\/+$/, '')

  if (!apiPublicUrl) {
    return res.status(500).json({
      error: 'API_PUBLIC_URL is not configured.',
    })
  }

  const references = await db.orm.public.JournalReference.where({
    ownerId: userId,
  })
    .select(
      'id',
      'postId',
      'tokenHash',
      'tokenCiphertext',
      'expiresAt',
      'revokedAt',
      'createdAt',
    )
    .orderBy((reference) => reference.createdAt.desc())
    .all()

  const data = await Promise.all(
    references.map(async (reference) => {
      const post = await db.orm.public.Post.where({
        id: reference.postId,
        authorId: userId,
        type: 'JOURNAL',
      })
        .select('title')
        .first()

      let url: string | null = null

      if (reference.tokenCiphertext) {
        try {
          const token = decryptDownloadToken(reference.tokenCiphertext)

          if (
            isReferenceToken(token) &&
            hashReferenceToken(token) === reference.tokenHash
          ) {
            url = `${apiPublicUrl}/api/references/journal/${token}`
          }
        } catch (error) {
          console.error('Failed to recover journal reference URL:', error)
        }
      }

      return {
        id: reference.id,
        postId: reference.postId,
        title: post?.title ?? 'Journal',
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

// Owner-authenticated preview of a private original download.
router.get('/downloads/:id/preview', async (req, res) => {
  const userId = req.auth!.userId
  const referenceId = req.params.id

  if (!z.string().uuid().safeParse(referenceId).success) {
    return res.status(400).end()
  }

  try {
    const reference = await db.orm.public.MediaDownloadReference.where({
      id: referenceId,
      ownerId: userId,
    }).first()

    if (!reference) {
      console.error('[REFERENCE PREVIEW] Reference not found:', {
        referenceId,
        userId,
      })

      return res.status(404).end()
    }

    const media = await db.orm.public.Media.where({
      id: reference.mediaId,
      userId,
      status: 'READY',
    }).first()

    if (!media) {
      console.error('[REFERENCE PREVIEW] Media not found or not READY:', {
        referenceId,
        mediaId: reference.mediaId,
        userId,
      })

      return res.status(404).end()
    }

    // Only serve image files through the preview endpoint.
    const previewMimeType = media.originalMimeType.toLowerCase()

    if (!allowedPreviewTypes.has(previewMimeType)) {
      return res.status(415).end()
    }

    if (
      media.originalSize === null ||
      media.originalSize <= BigInt(0) ||
      media.originalSize > BigInt(MAX_PREVIEW_SIZE)
    ) {
      return res.status(413).end()
    }

    const buffer = media.publicOriginalKey
      ? await downloadPublicObjectBuffer(
          media.publicOriginalKey,
          Number(media.originalSize),
          previewMimeType,
          MAX_PREVIEW_SIZE,
        )
      : await downloadOriginalBuffer(media.originalKey, MAX_PREVIEW_SIZE)

    res.setHeader('Content-Type', previewMimeType)
    res.setHeader('Content-Length', buffer.byteLength)
    res.setHeader('Content-Disposition', 'inline')
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')

    return res.status(200).send(buffer)
  } catch (error) {
    console.error('Failed to serve owner original media preview:', error)
    return res.status(500).end()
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

// Owner-authenticated preview of a reference.
router.get('/:id/preview', async (req, res) => {
  const userId = req.auth!.userId
  const referenceId = req.params.id

  if (!z.string().uuid().safeParse(referenceId).success) {
    return res.status(400).end()
  }

  try {
    const reference = await db.orm.public.MediaReference.where({
      id: referenceId,
      ownerId: userId,
    }).first()

    if (!reference) {
      console.error('[IMAGE REFERENCE PREVIEW] Reference not found:', {
        referenceId,
        userId,
      })

      return res.status(404).end()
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

    if (!media) {
      console.error('[IMAGE REFERENCE PREVIEW] Media not found or not READY:', {
        referenceId,
        mediaId: reference.mediaId,
        userId,
      })

      return res.status(404).end()
    }

    let buffer: Buffer
    let contentType: string

    // Always preview the exact variant selected by the reference.
    if (!variant) {
      console.error('[IMAGE REFERENCE PREVIEW] Referenced variant not found:', {
        referenceId,
        mediaId: media.id,
        variantId: reference.variantId,
      })

      return res.status(404).end()
    }

    if (variant.size <= BigInt(0) || variant.size > BigInt(MAX_PREVIEW_SIZE)) {
      return res.status(413).end()
    }

    if (variant.publicObjectKey) {
      buffer = await downloadPublicObjectBuffer(
        variant.publicObjectKey,
        Number(variant.size),
        'image/webp',
        MAX_PREVIEW_SIZE,
      )
    } else {
      buffer = await downloadOriginalBuffer(variant.objectKey, MAX_PREVIEW_SIZE)
    }

    contentType = 'image/webp'

    res.setHeader('Content-Type', contentType)
    res.setHeader('Content-Length', buffer.byteLength)
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')

    return res.status(200).send(buffer)
  } catch (error) {
    console.error('Failed to serve owner reference preview:', error)
    return res.status(500).end()
  }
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

// Permanently delete media through a download reference.
router.delete('/downloads/:id/content', async (req, res) => {
  const userId = req.auth!.userId
  const id = req.params.id

  if (!z.string().uuid().safeParse(id).success) {
    return res.status(400).json({
      error: 'Invalid download reference ID.',
    })
  }

  const mediaId = await permanentlyDeleteMediaFromReference(
    userId,
    id,
    'download',
  )

  if (!mediaId) {
    return res.status(404).json({
      error: 'Download reference or media not found.',
    })
  }

  return res.json({
    data: {
      mediaId,
      deleted: true,
    },
  })
})

// Permanently delete a journal through a journal reference.
router.delete('/journals/:id/content', async (req, res) => {
  const userId = req.auth!.userId
  const id = req.params.id

  if (!z.string().uuid().safeParse(id).success) {
    return res.status(400).json({
      error: 'Invalid journal reference ID.',
    })
  }

  const postId = await permanentlyDeleteJournalFromReference(userId, id)

  if (postId === null) {
    return res.status(404).json({
      error: 'Journal reference or post not found.',
    })
  }

  return res.json({
    data: {
      postId,
      deleted: true,
    },
  })
})

// Permanently delete media through an image reference.
router.delete('/:id/content', async (req, res) => {
  const userId = req.auth!.userId
  const id = req.params.id

  if (!z.string().uuid().safeParse(id).success) {
    return res.status(400).json({
      error: 'Invalid reference ID.',
    })
  }

  const mediaId = await permanentlyDeleteMediaFromReference(userId, id, 'image')

  if (!mediaId) {
    return res.status(404).json({
      error: 'Reference or media not found.',
    })
  }

  return res.json({
    data: {
      mediaId,
      deleted: true,
    },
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

// Revoke a journal reference.
router.post('/journals/:id/revoke', async (req, res) => {
  const userId = req.auth!.userId
  const id = req.params.id

  if (!z.string().uuid().safeParse(id).success) {
    return res.status(400).json({
      error: 'Invalid journal reference ID.',
    })
  }

  const reference = await db.orm.public.JournalReference.where({
    id,
    ownerId: userId,
  }).first()

  if (!reference) {
    return res.status(404).json({
      error: 'Journal reference not found.',
    })
  }

  if (reference.revokedAt === null) {
    await db.orm.public.JournalReference.where({
      id,
      ownerId: userId,
      revokedAt: null,
    }).update({
      revokedAt: new Date().toISOString(),
    })
  }

  return res.json({
    data: {
      id,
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

// Delete a journal reference.
router.delete('/journals/:id', async (req, res) => {
  const userId = req.auth!.userId
  const id = req.params.id

  if (!z.string().uuid().safeParse(id).success) {
    return res.status(400).json({
      error: 'Invalid journal reference ID.',
    })
  }

  const reference = await db.orm.public.JournalReference.where({
    id,
    ownerId: userId,
  }).first()

  if (!reference) {
    return res.status(404).json({
      error: 'Journal reference not found.',
    })
  }

  await db.orm.public.JournalReference.where({
    id,
    ownerId: userId,
  }).delete()

  return res.json({
    data: {
      id,
      deleted: true,
    },
  })
})

export default router
