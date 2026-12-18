import { Router } from 'express'
import { createHash } from 'node:crypto'
import { db } from '../../src/prisma/db'
import { requireAuth } from '../auth/auth.middleware'

import {
  DEFAULT_PROFILE_LAYOUT,
  updateCustomizationSchema,
  updateContentPreferencesSchema,
  updateProfileLayoutSchema,
  updateTaglineSchema,
} from './profiles.helpers'

import { decryptDownloadToken } from '../references/download-token-crypto'
import { getProfileBackgroundImageUrl } from './profile-background-reference'
import { getProfileLinkImageUrl } from './profile-links-media'

import { renderContent } from '../utils/rendering'

const router = Router()

// Get own content preferences
router.get('/me/content-preferences', requireAuth, async (req, res) => {
  const userId = req.auth!.userId

  const preferences = await db.orm.public.ContentPreferences.where({
    userId,
  }).first()

  res.json({
    data: {
      disabledTriggerWarningCategories:
        preferences?.disabledTriggerWarningCategories ?? [],
    },
  })
})

// Update own content preferences
router.put('/me/content-preferences', requireAuth, async (req, res) => {
  const parsed = updateContentPreferencesSchema.safeParse(req.body)

  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid content preferences',
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    })
    return
  }

  const userId = req.auth!.userId

  const existing = await db.orm.public.ContentPreferences.where({
    userId,
  }).first()

  const preferences = existing
    ? await db.orm.public.ContentPreferences.where({ userId }).update({
        disabledTriggerWarningCategories:
          parsed.data.disabledTriggerWarningCategories,
      })
    : await db.orm.public.ContentPreferences.create({
        userId,
        disabledTriggerWarningCategories:
          parsed.data.disabledTriggerWarningCategories,
      })

  if (!preferences) {
    res.status(500).json({
      error: 'Failed to save content preferences',
    })
    return
  }

  res.json({
    data: {
      disabledTriggerWarningCategories:
        preferences.disabledTriggerWarningCategories,
    },
  })
})

// Update own public profile tagline
router.put('/me/tagline', requireAuth, async (req, res) => {
  const parsed = updateTaglineSchema.safeParse(req.body)

  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid tagline',
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    })
    return
  }

  const userId = req.auth!.userId

  const user = await db.orm.public.User.where({ id: userId }).update({
    tagline: parsed.data.tagline,
  })

  if (!user) {
    res.status(404).json({
      error: 'User not found',
    })
    return
  }

  res.json({
    data: {
      tagline: user.tagline,
    },
  })
})

// Get own profile layout
router.get('/me/layout', requireAuth, async (req, res) => {
  const userId = req.auth!.userId

  const savedLayout = await db.orm.public.ProfileLayout.where({
    userId,
  }).first()

  res.json({
    data: {
      version: savedLayout?.version ?? 1,
      layout: savedLayout?.layout ?? DEFAULT_PROFILE_LAYOUT,
    },
  })
})

// Update own profile layout
router.put('/me/layout', requireAuth, async (req, res) => {
  const parsed = updateProfileLayoutSchema.safeParse(req.body)

  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid profile layout',
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    })
    return
  }

  const userId = req.auth!.userId

  const linksWidgets = parsed.data.layout.columns.flatMap((column) =>
    column.widgets.filter((widget) => widget.type === 'links'),
  )

  for (const widget of linksWidgets) {
    for (const [index, link] of (widget.config?.links ?? []).entries()) {
      if (link.type !== 'image' || link.imageSource !== 'media') {
        continue
      }

      if (!link.mediaId) {
        res.status(400).json({
          error: `Links widget image ${index + 1} requires a media ID`,
        })
        return
      }

      const resolvedImageUrl = await getProfileLinkImageUrl(
        link.mediaId,
        link.referenceId,
        userId,
      )

      if (!resolvedImageUrl) {
        res.status(400).json({
          error: `Links widget image ${index + 1} is invalid or its reference is unavailable`,
        })
        return
      }
    }
  }

  const existing = await db.orm.public.ProfileLayout.where({
    userId,
  }).first()

  const savedLayout = existing
    ? await db.orm.public.ProfileLayout.where({ userId }).update({
        layout: parsed.data.layout,
        version: 1,
      })
    : await db.orm.public.ProfileLayout.create({
        userId,
        layout: parsed.data.layout,
        version: 1,
      })

  if (!savedLayout) {
    res.status(500).json({
      error: 'Failed to save profile layout',
    })
    return
  }

  res.json({
    data: {
      version: savedLayout.version,
      layout: savedLayout.layout,
    },
  })
})

// Preview own profile description without saving
router.post('/me/customization/preview', requireAuth, (req, res) => {
  const description =
    typeof req.body?.description === 'string' ? req.body.description : null

  if (description === null || description.length > 20_000) {
    res.status(400).json({
      error: 'Invalid description',
    })
    return
  }

  const descriptionHtml = renderContent(description, {
    context: 'profile',
  })

  res.json({
    data: {
      descriptionHtml,
    },
  })
})

// Get own profile customization (editor)
router.get('/me/customization', requireAuth, async (req, res) => {
  const userId = req.auth!.userId

  const customization = await db.orm.public.ProfileCustomization.where({
    userId,
  }).first()

  const background = customization?.background

  const backgroundImageUrl =
    background &&
    typeof background === 'object' &&
    !Array.isArray(background) &&
    'type' in background &&
    background.type === 'image'
      ? 'imageUrl' in background && typeof background.imageUrl === 'string'
        ? background.imageUrl
        : await getProfileBackgroundImageUrl(
            customization?.backgroundReferenceId,
            userId,
          )
      : null

  res.json({
    data: {
      ...(customization ?? {
        description: '',
        moreInfo: {
          hobbies: [],
          interests: [],
          favoriteFoods: [],
          customFields: [],
        },
        customCss: '',
        background: { type: 'none' },
        backgroundMediaId: null,
        backgroundReferenceId: null,
      }),
      backgroundImageUrl,
    },
  })
})

// Update own profile customization
router.put('/me/customization', requireAuth, async (req, res) => {
  const parsed = updateCustomizationSchema.safeParse(req.body)

  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid profile customization',
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    })
    return
  }

  const userId = req.auth!.userId
  const data = { ...parsed.data }

  if (data.background?.type === 'image' && data.background.imageUrl) {
    data.backgroundMediaId = null
    data.backgroundReferenceId = null
  } else if (data.background?.type === 'image') {
    const mediaId = data.backgroundMediaId!
    const referenceId = data.backgroundReferenceId!

    const [media, reference] = await Promise.all([
      db.orm.public.Media.where({
        id: mediaId,
        userId,
        status: 'READY',
      })
        .select('id')
        .first(),

      db.orm.public.MediaReference.where({
        id: referenceId,
        mediaId,
        ownerId: userId,
        revokedAt: null,
        expiresAt: null,
      })
        .select('id', 'tokenHash', 'tokenCiphertext', 'variantId')
        .first(),
    ])

    if (!media || !reference?.tokenCiphertext) {
      res.status(400).json({
        error: 'Background image or reference is invalid',
      })
      return
    }

    try {
      const token = decryptDownloadToken(reference.tokenCiphertext)

      const tokenHash = createHash('sha256').update(token).digest('hex')

      if (
        !/^[A-Za-z0-9_-]{43}$/.test(token) ||
        tokenHash !== reference.tokenHash
      ) {
        res.status(400).json({
          error: 'Background image reference is invalid',
        })
        return
      }

      const variant = await db.orm.public.MediaVariant.where({
        id: reference.variantId,
        mediaId,
        format: 'WEBP',
      })
        .select('id')
        .first()

      if (!variant) {
        res.status(400).json({
          error: 'Background image reference has no valid preview',
        })
        return
      }
    } catch {
      res.status(400).json({
        error: 'Background image reference could not be verified',
      })
      return
    }
  }

  if (data.background && data.background.type !== 'image') {
    data.backgroundMediaId = null
    data.backgroundReferenceId = null
  }

  const existing = await db.orm.public.ProfileCustomization.where({
    userId,
  }).first()

  const customization = existing
    ? await db.orm.public.ProfileCustomization.where({ userId }).update(data)
    : await db.orm.public.ProfileCustomization.create({
        userId,
        description: data.description ?? '',
        moreInfo: data.moreInfo ?? {
          hobbies: [],
          interests: [],
          favoriteFoods: [],
          customFields: [],
        },
        customCss: data.customCss ?? '',
        background: data.background ?? { type: 'none' },
        backgroundMediaId: data.backgroundMediaId ?? null,
        backgroundReferenceId: data.backgroundReferenceId ?? null,
      })

  if (!customization) {
    res.status(500).json({
      error: 'Failed to save profile customization',
    })
    return
  }

  res.json({
    data: customization,
  })
})

export default router
