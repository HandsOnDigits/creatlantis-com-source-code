import { Router } from 'express'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'

import { db } from '../../src/prisma/db'
import { mainQueryPool } from '../db/main-query.pool'
import { requireAuth } from '../auth/auth.middleware'

const router = Router()

router.use(requireAuth)

const notificationTypes = [
  'FOLLOW',
  'POST_LIKE',
  'POST_MENTION',
  'POST_COMMENT',
  'PROFILE_COMMENT',
  'COMMENT_REPLY',
  'POST_APPROVED',
  'POST_REJECTED',
  'AVATAR_APPROVED',
  'AVATAR_REJECTED',
  'PRIVATE_MESSAGE',
  'CHAT_ROOM_INVITATION',
  'CHAT_ROOM_MENTION',
  'REPORT_RESOLVED',
  'REPORT_DISMISSED',
  'SYSTEM',
] as const

const notificationTypeSchema = z.enum(notificationTypes)

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

const preferencesSchema = z
  .object({
    preferences: z
      .array(
        z.object({
          type: notificationTypeSchema,
          enabled: z.boolean(),
        }),
      )
      .min(1)
      .max(notificationTypes.length),
  })
  .strict()
  .superRefine((value, context) => {
    const types = value.preferences.map((item) => item.type)

    if (new Set(types).size !== types.length) {
      context.addIssue({
        code: 'custom',
        message: 'Duplicate notification types are not allowed',
        path: ['preferences'],
      })
    }
  })

function parseNotificationId(
  value: string | string[] | undefined,
): string | null {
  if (
    typeof value !== 'string' ||
    !z.string().uuid().safeParse(value).success
  ) {
    return null
  }

  return value
}

// List notifications belonging to the authenticated user.
router.get('/', async (req, res) => {
  const parsed = listQuerySchema.safeParse(req.query)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid notification list query',
      details: parsed.error.issues,
    })
  }

  const userId = req.auth!.userId
  const { page, limit } = parsed.data
  const offset = (page - 1) * limit

  const [notificationsResult, countResult, unreadResult] = await Promise.all([
    mainQueryPool.query(
      `
        SELECT
          n."id",
          n."type",
          n."title",
          n."message",
          n."data",
          n."readAt",
          n."createdAt",
          CASE
            WHEN actor."id" IS NULL THEN NULL
            ELSE json_build_object(
              'id', actor."id",
              'username', actor."username",
              'name',
                CASE
                  WHEN actor."nameIsPublic" THEN actor."name"
                  ELSE NULL
                END
            )
          END AS "actor"
        FROM public."Notification" n
        LEFT JOIN public."User" actor
          ON actor."id" = n."actorId"
        WHERE n."recipientId" = $1
        ORDER BY n."createdAt" DESC, n."id" DESC
        LIMIT $2
        OFFSET $3
      `,
      [userId, limit, offset],
    ),

    mainQueryPool.query(
      `
        SELECT COUNT(*) AS "total"
        FROM public."Notification"
        WHERE "recipientId" = $1
      `,
      [userId],
    ),

    mainQueryPool.query(
      `
        SELECT COUNT(*) AS "total"
        FROM public."Notification"
        WHERE "recipientId" = $1
          AND "readAt" IS NULL
      `,
      [userId],
    ),
  ])

  const total = Number(countResult.rows[0]?.['total'] ?? 0)
  const unreadCount = Number(unreadResult.rows[0]?.['total'] ?? 0)

  return res.json({
    data: notificationsResult.rows,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasMore: offset + notificationsResult.rows.length < total,
    },
    unreadCount,
  })
})

// Get the authenticated user's unread notification count.
router.get('/unread-count', async (req, res) => {
  const userId = req.auth!.userId

  const result = await mainQueryPool.query(
    `
      SELECT COUNT(*) AS "count"
      FROM public."Notification"
      WHERE "recipientId" = $1
        AND "readAt" IS NULL
    `,
    [userId],
  )

  return res.json({
    count: Number(result.rows[0]?.['count'] ?? 0),
  })
})

// Mark one notification as read.
router.patch('/:id/read', async (req, res) => {
  const id = parseNotificationId(req.params.id)

  if (!id) {
    return res.status(400).json({
      error: 'Invalid notification ID',
    })
  }

  const userId = req.auth!.userId

  const result = await mainQueryPool.query(
    `
      UPDATE public."Notification"
      SET "readAt" = NOW()
      WHERE "id" = $1
        AND "recipientId" = $2
        AND "readAt" IS NULL
      RETURNING "id"
    `,
    [id, userId],
  )

  if (result.rowCount === 0) {
    const existing = await db.orm.public.Notification.where({
      id,
      recipientId: userId,
    })
      .select('id')
      .first()

    if (!existing) {
      return res.status(404).json({
        error: 'Notification not found',
      })
    }
  }

  return res.json({
    success: true,
  })
})

// Mark all notifications as read.
router.patch('/read-all', async (req, res) => {
  const userId = req.auth!.userId

  const result = await mainQueryPool.query(
    `
      UPDATE public."Notification"
      SET "readAt" = NOW()
      WHERE "recipientId" = $1
        AND "readAt" IS NULL
    `,
    [userId],
  )

  return res.json({
    success: true,
    updatedCount: result.rowCount ?? 0,
  })
})

// Get notification preferences.
// Missing preferences default to enabled.
router.get('/preferences', async (req, res) => {
  const userId = req.auth!.userId

  const savedPreferences = await db.orm.public.NotificationPreference.where({
    userId,
  })
    .select('type', 'enabled')
    .all()

  const savedByType = new Map(
    savedPreferences.map((preference) => [preference.type, preference.enabled]),
  )

  const preferences = notificationTypes.map((type) => ({
    type,
    enabled: savedByType.get(type) ?? true,
  }))

  return res.json({
    data: preferences,
  })
})

// Update notification preferences.
router.patch('/preferences', async (req, res) => {
  const parsed = preferencesSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid notification preferences',
      details: parsed.error.issues,
    })
  }

  const userId = req.auth!.userId

  await db.transaction(async (tx) => {
    for (const preference of parsed.data.preferences) {
      const existing = await tx.orm.public.NotificationPreference.where({
        userId,
        type: preference.type,
      })
        .select('userId')
        .first()

      if (existing) {
        await tx.orm.public.NotificationPreference.where({
          userId,
          type: preference.type,
        }).update({
          enabled: preference.enabled,
        })
      } else {
        await tx.orm.public.NotificationPreference.create({
          userId,
          type: preference.type,
          enabled: preference.enabled,
        })
      }
    }
  })

  const savedPreferences = await db.orm.public.NotificationPreference.where({
    userId,
  })
    .select('type', 'enabled')
    .all()

  const savedByType = new Map(
    savedPreferences.map((preference) => [preference.type, preference.enabled]),
  )

  return res.json({
    data: notificationTypes.map((type) => ({
      type,
      enabled: savedByType.get(type) ?? true,
    })),
  })
})

const pushSubscriptionSchema = z
  .object({
    endpoint: z
      .string()
      .url()
      .max(2048)
      .refine((value) => new URL(value).protocol === 'https:'),
    expirationTime: z.number().nullable().optional(),
    keys: z
      .object({
        p256dh: z.string().min(1).max(200),
        auth: z.string().min(1).max(200),
      })
      .strict(),
  })
  .strict()

const pushUnsubscribeSchema = z
  .object({
    endpoint: z.string().url().max(2048),
  })
  .strict()

// Return the public VAPID key to the authenticated browser.
router.get('/push/vapid-public-key', (_req, res) => {
  const publicKey = process.env.VAPID_PUBLIC_KEY

  if (!publicKey) {
    return res.status(503).json({
      error: 'Push notifications are not configured',
    })
  }

  return res.json({ publicKey })
})

// Save or update this user's browser push subscription.
router.post('/push/subscribe', async (req, res) => {
  const parsed = pushSubscriptionSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid push subscription',
      details: parsed.error.issues,
    })
  }

  const userId = req.auth!.userId
  const { endpoint, keys } = parsed.data

  await mainQueryPool.query(
    `
      INSERT INTO public."PushSubscription" (
        "id",
        "userId",
        "endpoint",
        "p256dh",
        "auth",
        "createdAt",
        "updatedAt"
      )
      VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
      ON CONFLICT ("endpoint")
      DO UPDATE SET
        "userId" = EXCLUDED."userId",
        "p256dh" = EXCLUDED."p256dh",
        "auth" = EXCLUDED."auth",
        "updatedAt" = NOW()
    `,
    [randomUUID(), userId, endpoint, keys.p256dh, keys.auth],
  )

  return res.json({ success: true })
})

// Remove only this user's subscription for the supplied endpoint.
router.delete('/push/subscribe', async (req, res) => {
  const parsed = pushUnsubscribeSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid push subscription endpoint',
      details: parsed.error.issues,
    })
  }

  const result = await mainQueryPool.query(
    `
      DELETE FROM public."PushSubscription"
      WHERE "userId" = $1
        AND "endpoint" = $2
    `,
    [req.auth!.userId, parsed.data.endpoint],
  )

  return res.json({
    success: true,
    deleted: (result.rowCount ?? 0) > 0,
  })
})

export default router
