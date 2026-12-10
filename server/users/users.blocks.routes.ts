import { Router } from 'express'
import { randomUUID } from 'node:crypto'

import { mainQueryPool } from '../db/main-query.pool'
import { requireAuth } from '../auth/auth.middleware'
import { parseUserId, withLockedUserPair } from './users.relationships.shared'

const router = Router()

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
