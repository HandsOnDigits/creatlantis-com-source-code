import { timingSafeEqual } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'

import { db } from '../../src/prisma/db'
import { sendAdminPushNotification } from './push.service'

const router = Router()

const newPostSchema = z.object({
  publicId: z.string().min(1).max(32),
  title: z.string().trim().min(1).max(200),
})

function isAuthorized(req: import('express').Request): boolean {
  const secret = process.env['ADMIN_INTERNAL_SECRET']
  const authorization = req.headers.authorization

  if (!secret || !authorization?.startsWith('Bearer ')) {
    return false
  }

  const provided = Buffer.from(authorization.slice(7))
  const expected = Buffer.from(secret)

  return (
    provided.length === expected.length &&
    timingSafeEqual(provided, expected)
  )
}

router.post('/new-post', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  const parsed = newPostSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid post notification' })
  }

  try {
    const admins = await db.orm.public.AdminAccount.where({
      active: true,
    }).all()

    const recipients = admins.filter(
      (admin) =>
        admin.disabledAt === null &&
        (admin.role === 'ADMIN' || admin.role === 'MODERATOR'),
    )

    const results = await Promise.allSettled(
      recipients.map((admin) =>
        sendAdminPushNotification(admin.id, {
          title: 'New post awaiting moderation',
          body: parsed.data.title,
          url: '/posts',
          tag: `new-post-${parsed.data.publicId}`,
        }),
      ),
    )

    const failed = results.filter(
      (result) => result.status === 'rejected',
    ).length

    if (failed > 0) {
      console.error(
        `Failed to process admin push notifications for ${failed} recipient(s).`,
      )
    }

    return res.status(202).json({
      success: true,
      recipients: recipients.length,
      failed,
    })
  } catch (error) {
    console.error('Failed to notify admins about new post:', error)
    return res.status(500).json({
      error: 'Failed to send admin notifications.',
    })
  }
})

export default router