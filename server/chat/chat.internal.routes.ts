import { timingSafeEqual } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'

import { getPublicObjectUrl } from '../storage/b2.client'
import { db } from '../../src/prisma/db'

import { publishLiveEvent } from '../live/live.service'

import { createNotification } from '../notifications/notifications.service'

const router = Router()

const recipientSchema = z.object({
  identityId: z.string().uuid(),
})

const recipientsSchema = z.object({
  identityIds: z.array(z.string().uuid()).max(100),
})

const privateMessageNotificationSchema = z.object({
  senderIdentityId: z.string().uuid(),
  recipientIdentityId: z.string().uuid(),
  conversationId: z.string().uuid(),
})

function isAuthorized(req: import('express').Request): boolean {
  const secret = process.env.CHAT_INTERNAL_SECRET
  const authorization = req.headers.authorization

  if (!secret || !authorization?.startsWith('Bearer ')) {
    return false
  }

  const provided = Buffer.from(authorization.slice(7))
  const expected = Buffer.from(secret)

  return (
    provided.length === expected.length && timingSafeEqual(provided, expected)
  )
}

router.post('/notify-message', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  const parsed = privateMessageNotificationSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid message notification' })
  }

  try {
    const [sender, recipient] = await Promise.all([
      db.orm.public.User.where({
        identityId: parsed.data.senderIdentityId,
      })
        .select('id', 'username')
        .first(),

      db.orm.public.User.where({
        identityId: parsed.data.recipientIdentityId,
      })
        .select('id')
        .first(),
    ])

    if (!sender || !recipient) {
      return res.status(404).json({ error: 'User not found' })
    }

    publishLiveEvent(
      'notes.message.created',
      {
        conversationId: parsed.data.conversationId,
        senderUserId: sender.id,
        recipientUserId: recipient.id,
      },
      {
        userIds: [sender.id, recipient.id],
      },
    )

    const notification = await createNotification({
      recipientId: recipient.id,
      actorId: sender.id,
      type: 'PRIVATE_MESSAGE',
      title: `New message from ${sender.username}`,
      message: 'You received a new private message.',
      data: {
        conversationId: parsed.data.conversationId,
      },
    })

    return res.status(202).json({
      success: true,
      notificationCreated: notification !== null,
    })
  } catch (error) {
    console.error('Failed to create private message notification:', error)
    return res.status(500).json({
      error: 'Failed to create notification',
    })
  }
})

router.post('/resolve-recipient', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  const parsed = recipientSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid recipient identity' })
  }

  try {
    const user = await db.orm.public.User.where({
      identityId: parsed.data.identityId,
    })
      .select('id', 'identityId', 'username', 'name', 'nameIsPublic')
      .first()

    if (!user) {
      return res.status(404).json({ error: 'Recipient not found' })
    }

    return res.json({
      recipient: {
        identityId: user.identityId,
        username: user.username,
        name: user.nameIsPublic ? user.name : null,
        avatarUrl: null,
      },
    })
  } catch (error) {
    console.error('Failed to resolve Chat recipient:', error)
    return res.status(500).json({ error: 'Failed to resolve recipient' })
  }
})

router.post('/resolve-recipients', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  const parsed = recipientsSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid recipient identities' })
  }

  try {
    const identityIds = [...new Set(parsed.data.identityIds)]

    const recipients = await Promise.all(
      identityIds.map(async (identityId) => {
        const user = await db.orm.public.User.where({ identityId })
          .select('id', 'identityId', 'username', 'name', 'nameIsPublic')
          .first()

        if (!user) return null

        const avatar = await db.orm.public.UserAvatar.where({
          userId: user.id,
        })
          .select('publicObjectKey')
          .first()

        return {
          identityId: user.identityId,
          username: user.username,
          name: user.nameIsPublic ? user.name : null,
          avatarUrl: avatar?.publicObjectKey
            ? getPublicObjectUrl(avatar.publicObjectKey)
            : null,
        }
      }),
    )

    return res.json({
      recipients: recipients.filter((recipient) => recipient !== null),
    })
  } catch (error) {
    console.error('Failed to resolve Chat recipients:', error)
    return res.status(500).json({ error: 'Failed to resolve recipients' })
  }
})

export default router
