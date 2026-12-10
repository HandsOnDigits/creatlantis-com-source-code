import { Router } from 'express'
import { z } from 'zod'

import { mainQueryPool } from '../db/main-query.pool'
import { db } from '../../src/prisma/db'
import { requireAuth } from '../auth/auth.middleware'
import { createNotification } from '../notifications/notifications.service'

const router = Router()

function parseUserId(value: string | string[] | undefined): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    return null
  }

  const id = Number(value)
  return Number.isSafeInteger(id) ? id : null
}

// Follow a user.
router.post('/:id/follow', requireAuth, async (req, res) => {
  const followedId = parseUserId(req.params.id)
  const followerId = req.auth!.userId

  if (followedId === null) {
    return res.status(400).json({ error: 'Invalid user ID' })
  }

  if (followedId === followerId) {
    return res.status(400).json({ error: 'You cannot follow yourself' })
  }

  const target = await db.orm.public.User.where({ id: followedId })
    .select('id')
    .first()

  if (!target) {
    return res.status(404).json({ error: 'User not found' })
  }

  const result = await mainQueryPool.query(
    `
      INSERT INTO public."UserFollow" ("followerId", "followedId")
      VALUES ($1, $2)
      ON CONFLICT ("followerId", "followedId") DO NOTHING
      RETURNING "followerId"
    `,
    [followerId, followedId],
  )

  if ((result.rowCount ?? 0) > 0) {
    await createNotification({
      recipientId: followedId,
      actorId: followerId,
      type: 'FOLLOW',
      title: 'New follower',
      message: 'Someone started following you.',
      data: { userId: followerId },
    })
  }

  return res.json({ data: { following: true } })
})

// Unfollow a user.
router.delete('/:id/follow', requireAuth, async (req, res) => {
  const followedId = parseUserId(req.params.id)
  const followerId = req.auth!.userId

  if (followedId === null) {
    return res.status(400).json({ error: 'Invalid user ID' })
  }

  if (followedId === followerId) {
    return res.status(400).json({ error: 'Invalid follow relationship' })
  }

  await mainQueryPool.query(
    `
      DELETE FROM public."UserFollow"
      WHERE "followerId" = $1 AND "followedId" = $2
    `,
    [followerId, followedId],
  )

  return res.json({ data: { following: false } })
})

// Get follow status.
router.get('/:id/follow', requireAuth, async (req, res) => {
  const followedId = parseUserId(req.params.id)
  const followerId = req.auth!.userId

  if (followedId === null) {
    return res.status(400).json({ error: 'Invalid user ID' })
  }

  if (followedId === followerId) {
    return res.json({ data: { following: false } })
  }

  const result = await mainQueryPool.query(
    `
      SELECT 1
      FROM public."UserFollow"
      WHERE "followerId" = $1 AND "followedId" = $2
      LIMIT 1
    `,
    [followerId, followedId],
  )

  return res.json({
    data: { following: (result.rowCount ?? 0) > 0 },
  })
})

// Get follower and following counts.
router.get('/:id/follow-counts', async (req, res) => {
  const userId = parseUserId(req.params.id)

  if (userId === null) {
    return res.status(400).json({ error: 'Invalid user ID' })
  }

  const result = await mainQueryPool.query(
    `
      SELECT
        (SELECT COUNT(*)::int
         FROM public."UserFollow"
         WHERE "followedId" = $1) AS "followersCount",
        (SELECT COUNT(*)::int
         FROM public."UserFollow"
         WHERE "followerId" = $1) AS "followingCount"
    `,
    [userId],
  )

  return res.json({
    data: {
      followersCount: result.rows[0].followersCount,
      followingCount: result.rows[0].followingCount,
    },
  })
})

// Send a friend request.
router.post('/:id/friend-request', requireAuth, async (req, res) => {
  const recipientId = parseUserId(req.params.id)
  const senderId = req.auth!.userId

  if (recipientId === null) {
    return res.status(400).json({ error: 'Invalid user ID' })
  }

  if (recipientId === senderId) {
    return res.status(400).json({
      error: 'You cannot send a friend request to yourself',
    })
  }

  const recipient = await db.orm.public.User.where({ id: recipientId })
    .select('id')
    .first()

  if (!recipient) {
    return res.status(404).json({ error: 'User not found' })
  }

  const result = await mainQueryPool.query(
    `
      INSERT INTO public."FriendRequest" ("senderId", "recipientId")
      VALUES ($1, $2)
      ON CONFLICT ("senderId", "recipientId") DO NOTHING
      RETURNING "id"
    `,
    [senderId, recipientId],
  )

  if ((result.rowCount ?? 0) === 0) {
    return res.status(409).json({ error: 'A friend request already exists' })
  }

  await createNotification({
    recipientId,
    actorId: senderId,
    type: 'FRIEND_REQUEST',
    title: 'New friend request',
    message: 'Someone sent you a friend request.',
    data: { userId: senderId },
  })

  return res.status(201).json({
    data: { requestId: result.rows[0].id, status: 'PENDING' },
  })
})

// Respond to a friend request.
router.patch('/friend-requests/:requestId', requireAuth, async (req, res) => {
  const requestId = req.params.requestId
  const parsed = z
    .object({
      status: z.enum(['ACCEPTED', 'DECLINED']),
    })
    .safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid friend request response' })
  }

  const result = await mainQueryPool.query(
    `
      UPDATE public."FriendRequest"
      SET
        "status" = $1,
        "respondedAt" = NOW(),
        "updatedAt" = NOW()
      WHERE "id" = $2
        AND "recipientId" = $3
        AND "status" = 'PENDING'
      RETURNING "id", "senderId", "recipientId", "status"
    `,
    [parsed.data.status, requestId, req.auth!.userId],
  )

  if ((result.rowCount ?? 0) === 0) {
    return res.status(404).json({
      error: 'Pending friend request not found',
    })
  }

  const friendRequest = result.rows[0]

  if (parsed.data.status === 'ACCEPTED') {
    await createNotification({
      recipientId: friendRequest.senderId,
      actorId: friendRequest.recipientId,
      type: 'FRIEND_REQUEST',
      title: 'Friend request accepted',
      message: 'Your friend request was accepted.',
      data: { userId: friendRequest.recipientId },
    })
  }

  return res.json({
    data: {
      requestId: friendRequest.id,
      status: friendRequest.status,
    },
  })
})

export default router
