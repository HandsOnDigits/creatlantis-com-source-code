import { Router } from 'express'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'

import { mainQueryPool } from '../db/main-query.pool'
import type { PoolClient } from 'pg'
import { requireAuth } from '../auth/auth.middleware'
import {
  insertNotificationInTransaction,
  dispatchCreatedNotification,
} from '../notifications/notifications.service'

const router = Router()

type MainQueryClient = PoolClient

function parseUserId(value: string | string[] | undefined): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    return null
  }

  const id = Number(value)
  return Number.isSafeInteger(id) ? id : null
}

// Serialize relationship changes for a pair of users.
// Every operation that creates or accepts a relationship must use this helper.
async function withLockedUserPair<T>(
  firstId: number,
  secondId: number,
  work: (client: MainQueryClient) => Promise<T>,
): Promise<{ found: boolean; value?: T }> {
  const client = await mainQueryPool.connect()

  try {
    await client.query('BEGIN')

    const locked = await client.query(
      `
        SELECT "id"
        FROM public."User"
        WHERE "id" = ANY($1::int[])
        ORDER BY "id"
        FOR UPDATE
      `,
      [[firstId, secondId]],
    )

    if ((locked.rowCount ?? 0) !== 2) {
      await client.query('ROLLBACK')
      return { found: false }
    }

    const value = await work(client)

    await client.query('COMMIT')
    return { found: true, value }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

async function hasBlockBetween(
  client: MainQueryClient,
  firstId: number,
  secondId: number,
): Promise<boolean> {
  const result = await client.query(
    `
      SELECT 1
      FROM public."UserBlock"
      WHERE
        ("blockerId" = $1 AND "blockedId" = $2)
        OR ("blockerId" = $2 AND "blockedId" = $1)
      LIMIT 1
    `,
    [firstId, secondId],
  )

  return (result.rowCount ?? 0) > 0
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

  const result = await withLockedUserPair(
    followerId,
    followedId,
    async (client) => {
      if (await hasBlockBetween(client, followerId, followedId)) {
        return { blocked: true as const, created: false as const }
      }

      const inserted = await client.query(
        `
        INSERT INTO public."UserFollow" ("followerId", "followedId")
        VALUES ($1, $2)
        ON CONFLICT ("followerId", "followedId") DO NOTHING
        RETURNING "followerId"
      `,
        [followerId, followedId],
      )

      if ((inserted.rowCount ?? 0) === 0) {
        return { blocked: false as const, created: false as const }
      }

      const notificationInput = {
        recipientId: followedId,
        actorId: followerId,
        type: 'FOLLOW' as const,
        title: 'New follower',
        message: 'Someone started following you.',
        data: { userId: followerId },
      }

      const notification = await insertNotificationInTransaction(
        client,
        notificationInput,
      )

      return {
        blocked: false as const,
        created: true as const,
        notificationInput,
        notification,
      }
    },
  )

  if (!result.found) {
    return res.status(404).json({ error: 'User not found' })
  }

  if (result.value!.blocked) {
    return res.status(403).json({ error: 'This relationship is unavailable' })
  }

  if (result.value!.created && result.value!.notification) {
    dispatchCreatedNotification(
      result.value!.notificationInput,
      result.value!.notification,
    )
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

// Get friend-request status between the authenticated user and another user.
router.get('/:id/friend-request', requireAuth, async (req, res) => {
  const otherUserId = parseUserId(req.params.id)
  const userId = req.auth!.userId

  if (otherUserId === null) {
    return res.status(400).json({ error: 'Invalid user ID' })
  }

  if (otherUserId === userId) {
    return res.json({
      data: {
        unavailable: false,
        request: null,
      },
    })
  }

  const blocked = await mainQueryPool.query(
    `
      SELECT EXISTS (
        SELECT 1
        FROM public."UserBlock"
        WHERE
          ("blockerId" = $1 AND "blockedId" = $2)
          OR ("blockerId" = $2 AND "blockedId" = $1)
      ) AS "blocked"
    `,
    [userId, otherUserId],
  )

  if (blocked.rows[0].blocked) {
    return res.json({
      data: {
        unavailable: true,
        request: null,
      },
    })
  }

  const result = await mainQueryPool.query(
    `
      SELECT
        "id",
        "senderId",
        "recipientId",
        "status",
        "createdAt"
      FROM public."FriendRequest"
      WHERE
        ("senderId" = $1 AND "recipientId" = $2)
        OR ("senderId" = $2 AND "recipientId" = $1)
      ORDER BY
        CASE "status"
          WHEN 'PENDING' THEN 0
          WHEN 'ACCEPTED' THEN 1
          ELSE 2
        END,
        "createdAt" DESC
      LIMIT 1
    `,
    [userId, otherUserId],
  )

  const request = result.rows[0]

  return res.json({
    data: {
      unavailable: false,
      request: request
        ? {
            requestId: request.id,
            senderId: request.senderId,
            recipientId: request.recipientId,
            status: request.status,
            direction: request.senderId === userId ? 'sent' : 'received',
          }
        : null,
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

  const result = await withLockedUserPair(
    senderId,
    recipientId,
    async (client) => {
      if (await hasBlockBetween(client, senderId, recipientId)) {
        return { blocked: true as const }
      }

      const inserted = await client.query(
        `
        INSERT INTO public."FriendRequest" AS existing (
          "id",
          "senderId",
          "recipientId",
          "status",
          "createdAt",
          "updatedAt"
        )
        VALUES (
          $1,
          $2,
          $3,
          'PENDING',
          NOW(),
          NOW()
        )
        ON CONFLICT ("senderId", "recipientId")
        DO UPDATE SET
          "status" = 'PENDING',
          "respondedAt" = NULL,
          "updatedAt" = NOW()
        WHERE existing."status" = 'DECLINED'
        RETURNING "id"
        `,
        [randomUUID(), senderId, recipientId],
      )

      if ((inserted.rowCount ?? 0) === 0) {
        return { blocked: false as const, duplicate: true as const }
      }

      const notificationInput = {
        recipientId,
        actorId: senderId,
        type: 'FRIEND_REQUEST' as const,
        title: 'New friend request',
        message: 'Someone sent you a friend request.',
        data: { userId: senderId },
      }

      const notification = await insertNotificationInTransaction(
        client,
        notificationInput,
      )

      return {
        blocked: false as const,
        duplicate: false as const,
        requestId: inserted.rows[0].id as string,
        notificationInput,
        notification,
      }
    },
  )

  if (!result.found) {
    return res.status(404).json({ error: 'User not found' })
  }

  if (result.value!.blocked) {
    return res.status(403).json({ error: 'This relationship is unavailable' })
  }

  if (result.value!.duplicate) {
    return res.status(409).json({ error: 'A friend request already exists' })
  }

  if (result.value!.notification) {
    dispatchCreatedNotification(
      result.value!.notificationInput,
      result.value!.notification,
    )
  }

  return res.status(201).json({
    data: { requestId: result.value!.requestId, status: 'PENDING' },
  })
})

// Remove an accepted friendship.
router.delete('/:id/friend-request', requireAuth, async (req, res) => {
  const otherUserId = parseUserId(req.params.id)
  const userId = req.auth!.userId

  if (otherUserId === null) {
    return res.status(400).json({ error: 'Invalid user ID' })
  }

  if (otherUserId === userId) {
    return res.status(400).json({ error: 'Invalid friendship' })
  }

  const result = await withLockedUserPair(
    userId,
    otherUserId,
    async (client) => {
      const deleted = await client.query(
        `
          DELETE FROM public."FriendRequest"
          WHERE "status" = 'ACCEPTED'
            AND (
              ("senderId" = $1 AND "recipientId" = $2)
              OR ("senderId" = $2 AND "recipientId" = $1)
            )
          RETURNING "id"
        `,
        [userId, otherUserId],
      )

      return (deleted.rowCount ?? 0) > 0
    },
  )

  if (!result.found) {
    return res.status(404).json({ error: 'User not found' })
  }

  if (!result.value) {
    return res.status(404).json({ error: 'Friendship not found' })
  }

  return res.json({ data: { friends: false } })
})

// Respond to a friend request.
router.patch('/friend-requests/:requestId', requireAuth, async (req, res) => {
  const requestId = req.params.requestId
  const recipientId = req.auth!.userId

  const parsed = z
    .object({
      status: z.enum(['ACCEPTED', 'DECLINED']),
    })
    .safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid friend request response' })
  }

  const existing = await mainQueryPool.query(
    `
      SELECT "senderId", "recipientId"
      FROM public."FriendRequest"
      WHERE "id" = $1
        AND "recipientId" = $2
        AND "status" = 'PENDING'
      LIMIT 1
    `,
    [requestId, recipientId],
  )

  if ((existing.rowCount ?? 0) === 0) {
    return res.status(404).json({ error: 'Pending friend request not found' })
  }

  const senderId = existing.rows[0].senderId as number

  const result = await withLockedUserPair(
    senderId,
    recipientId,
    async (client) => {
      if (await hasBlockBetween(client, senderId, recipientId)) {
        return { blocked: true as const }
      }

      const updated = await client.query(
        `
        UPDATE public."FriendRequest"
        SET
          "status" = $1,
          "respondedAt" = NOW(),
          "updatedAt" = NOW()
        WHERE "id" = $2
          AND "senderId" = $3
          AND "recipientId" = $4
          AND "status" = 'PENDING'
        RETURNING "id", "senderId", "recipientId", "status"
      `,
        [parsed.data.status, requestId, senderId, recipientId],
      )

      const request = updated.rows[0] ?? null

      if (!request || parsed.data.status !== 'ACCEPTED') {
        return {
          blocked: false as const,
          request,
          notification: null,
          notificationInput: null,
        }
      }

      const notificationInput = {
        recipientId: senderId,
        actorId: recipientId,
        type: 'FRIEND_REQUEST' as const,
        title: 'Friend request accepted',
        message: 'Your friend request was accepted.',
        data: { userId: recipientId },
      }

      const notification = await insertNotificationInTransaction(
        client,
        notificationInput,
      )

      return {
        blocked: false as const,
        request,
        notification,
        notificationInput,
      }
    },
  )

  if (!result.found || result.value!.blocked) {
    return res.status(404).json({
      error: 'Pending friend request not found',
    })
  }

  const friendRequest = result.value!.request

  if (!friendRequest) {
    return res.status(404).json({
      error: 'Pending friend request not found',
    })
  }

  if (result.value!.notification && result.value!.notificationInput) {
    dispatchCreatedNotification(
      result.value!.notificationInput,
      result.value!.notification,
    )
  }

  return res.json({
    data: {
      requestId: friendRequest.id,
      status: friendRequest.status,
    },
  })
})

// Block a user.
router.post('/:id/block', requireAuth, async (req, res) => {
  const blockedId = parseUserId(req.params.id)
  const blockerId = req.auth!.userId

  if (blockedId === null) {
    return res.status(400).json({ error: 'Invalid user ID' })
  }

  if (blockedId === blockerId) {
    return res.status(400).json({ error: 'You cannot block yourself' })
  }

  const result = await withLockedUserPair(
    blockerId,
    blockedId,
    async (client) => {
      await client.query(
        `
        INSERT INTO public."UserBlock" ("id", "blockerId", "blockedId")
        VALUES ($1, $2, $3)
        ON CONFLICT ("blockerId", "blockedId") DO NOTHING
      `,
        [randomUUID(), blockerId, blockedId],
      )

      // Remove unread relationship notifications in both directions.
      await client.query(
        `
        DELETE FROM public."Notification"
        WHERE "readAt" IS NULL
          AND "type" IN ('FOLLOW', 'FRIEND_REQUEST')
          AND (
            ("recipientId" = $1 AND "actorId" = $2)
            OR ("recipientId" = $2 AND "actorId" = $1)
          )
      `,
        [blockerId, blockedId],
      )

      // Remove follows in both directions.
      await client.query(
        `
        DELETE FROM public."UserFollow"
        WHERE
          ("followerId" = $1 AND "followedId" = $2)
          OR ("followerId" = $2 AND "followedId" = $1)
      `,
        [blockerId, blockedId],
      )

      // Cancel pending friend requests in both directions.
      // Accepted friendships are retained but cannot be used while blocked.
      await client.query(
        `
        DELETE FROM public."FriendRequest"
        WHERE "status" = 'PENDING'
          AND (
            ("senderId" = $1 AND "recipientId" = $2)
            OR ("senderId" = $2 AND "recipientId" = $1)
          )
      `,
        [blockerId, blockedId],
      )

      return true
    },
  )

  if (!result.found) {
    return res.status(404).json({ error: 'User not found' })
  }

  return res.json({ data: { blocked: true } })
})

// Unblock a user.
router.delete('/:id/block', requireAuth, async (req, res) => {
  const blockedId = parseUserId(req.params.id)
  const blockerId = req.auth!.userId

  if (blockedId === null) {
    return res.status(400).json({ error: 'Invalid user ID' })
  }

  if (blockedId === blockerId) {
    return res.status(400).json({ error: 'Invalid block relationship' })
  }

  await mainQueryPool.query(
    `
      DELETE FROM public."UserBlock"
      WHERE "blockerId" = $1 AND "blockedId" = $2
    `,
    [blockerId, blockedId],
  )

  return res.json({ data: { blocked: false } })
})

// Get block status from the authenticated user's perspective.
router.get('/:id/block', requireAuth, async (req, res) => {
  const otherUserId = parseUserId(req.params.id)
  const userId = req.auth!.userId

  if (otherUserId === null) {
    return res.status(400).json({ error: 'Invalid user ID' })
  }

  if (otherUserId === userId) {
    return res.json({
      data: { blocked: false, blockedBy: false },
    })
  }

  const result = await mainQueryPool.query(
    `
      SELECT
        EXISTS (
          SELECT 1
          FROM public."UserBlock"
          WHERE "blockerId" = $1 AND "blockedId" = $2
        ) AS "blocked",
        EXISTS (
          SELECT 1
          FROM public."UserBlock"
          WHERE "blockerId" = $2 AND "blockedId" = $1
        ) AS "blockedBy"
    `,
    [userId, otherUserId],
  )

  return res.json({ data: result.rows[0] })
})

export default router
