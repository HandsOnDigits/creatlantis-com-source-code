import { Router } from 'express'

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
        title: 'New watcher',
        message: 'Someone started watching you.',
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
         WHERE "followerId" = $1) AS "followingCount",
        (SELECT COUNT(*)::int
         FROM public."Post"
         WHERE "authorId" = $1) AS "creationsCount"
    `,
    [userId],
  )

  return res.json({
    data: {
      followersCount: result.rows[0].followersCount,
      followingCount: result.rows[0].followingCount,
      creationsCount: result.rows[0].creationsCount,
    },
  })
})

export default router
