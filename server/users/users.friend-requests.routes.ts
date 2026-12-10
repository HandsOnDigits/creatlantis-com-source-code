import { Router } from 'express'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'

import { mainQueryPool } from '../db/main-query.pool'
import { requireAuth } from '../auth/auth.middleware'
import {
  parseUserId,
  withLockedUserPair,
  hasBlockBetween,
} from './users.relationships.shared'
import {
  insertNotificationInTransaction,
  dispatchCreatedNotification,
} from '../notifications/notifications.service'

const router = Router()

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
          VALUES ($1, $2, $3, 'PENDING', NOW(), NOW())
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

export default router
