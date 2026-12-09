import { Router } from 'express'
import { z } from 'zod'
import { db } from '../../src/prisma/db'

import { requireMfaVerifiedAdmin } from '../middleware/auth.middleware'

const router = Router()

router.use(requireMfaVerifiedAdmin)

const subscriptionSchema = z.object({
  endpoint: z
    .string()
    .url()
    .refine((value) => new URL(value).protocol === 'https:'),
  keys: z.object({
    p256dh: z.string().min(1).max(200),
    auth: z.string().min(1).max(200),
  }),
})

const deleteSchema = z.object({
  endpoint: z.string().url(),
})

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'sqlState' in error &&
    error.sqlState === '23505'
  )
}

// Get this admin's registered devices
router.get('/', async (req, res) => {
  const subscriptions = await db.orm.public.AdminPushSubscription.where({
    adminId: req.adminAuth!.adminId,
  }).all()

  return res.json({
    data: {
      enabled: subscriptions.length > 0,
      deviceCount: subscriptions.length,
      publicKey: process.env['VAPID_PUBLIC_KEY'] ?? null,
    },
  })
})

// Register or update this admin's device

router.post('/', async (req, res) => {
  const parsed = subscriptionSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid push subscription.',
    })
  }

  const { endpoint, keys } = parsed.data
  const adminId = req.adminAuth!.adminId

  const existing = await db.orm.public.AdminPushSubscription.where({
    endpoint,
  }).first()

  if (existing && existing.adminId !== adminId) {
    return res.status(409).json({
      error: 'This device subscription belongs to another admin account.',
    })
  }

  if (existing) {
    await db.orm.public.AdminPushSubscription.where({
      id: existing.id,
      adminId,
    }).update({
      p256dh: keys.p256dh,
      auth: keys.auth,
    })

    return res.json({ data: { registered: true } })
  }

  try {
    await db.orm.public.AdminPushSubscription.create({
      adminId,
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
    })
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return res.status(409).json({
        error: 'This device subscription is already registered.',
      })
    }

    throw error
  }

  return res.status(201).json({
    data: { registered: true },
  })
})

// Remove this admin's device subscription

router.delete('/', async (req, res) => {
  const parsed = deleteSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid push subscription endpoint.',
    })
  }

  await db.orm.public.AdminPushSubscription.where({
    adminId: req.adminAuth!.adminId,
    endpoint: parsed.data.endpoint,
  }).delete()

  return res.status(204).send()
})

export default router
