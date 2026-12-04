import { Router } from 'express'

import { db } from '../../src/prisma/db'
import { requireAuth } from '../auth/auth.middleware'
import {
  updateCustomizationSchema,
  updateProfileLayoutSchema,
  updateTaglineSchema,
} from './profiles.helpers'

const router = Router()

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

// Get own profile customization (editor)
router.get('/me/customization', requireAuth, async (req, res) => {
  const userId = req.auth!.userId

  const customization = await db.orm.public.ProfileCustomization.where({
    userId,
  }).first()

  res.json({
    data: customization ?? {
      description: '',
      customCss: '',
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

  const existing = await db.orm.public.ProfileCustomization.where({
    userId,
  }).first()

  const customization = existing
    ? await db.orm.public.ProfileCustomization.where({ userId }).update(
        parsed.data,
      )
    : await db.orm.public.ProfileCustomization.create({
        userId,
        description: parsed.data.description ?? '',
        customCss: parsed.data.customCss ?? '',
      })

  if (!customization) {
    res.status(404).json({
      error: 'Profile customization not found',
    })
    return
  }

  res.json({
    data: customization,
  })
})


export default router
