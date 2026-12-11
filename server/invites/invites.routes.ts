import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { createHash, randomBytes } from 'node:crypto'

import { db } from '../../src/prisma/db'
import { requireAuth } from '../auth/auth.middleware'

const router = Router()

const inviteLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: 'Too many invite keys created. Please try again later.',
  },
})

router.post('/', requireAuth, inviteLimiter, async (req, res, next) => {
  try {
    const user = await db.orm.public.User.where({
      id: req.auth!.userId,
    })
      .select('canInviteUsers')
      .first()

    if (!user?.canInviteUsers) {
      res.status(403).json({
        error: 'You do not have permission to create invite keys.',
      })
      return
    }

    const daysArgument = req.body?.expiresInDays

    let expiresAt: string | null = null

    if (daysArgument !== undefined && daysArgument !== null) {
      if (
        !Number.isSafeInteger(daysArgument) ||
        daysArgument < 1 ||
        daysArgument > 3650
      ) {
        res.status(400).json({
          error: 'Expiration must be between 1 and 3650 days.',
        })
        return
      }

      expiresAt = new Date(
        Date.now() + daysArgument * 24 * 60 * 60 * 1000,
      ).toISOString()
    }

    const inviteKey = randomBytes(32).toString('base64url')
    const keyHash = createHash('sha256').update(inviteKey).digest('hex')

    await db.orm.public.InviteKey.create({
      keyHash,
      createdByUserId: req.auth!.userId,
      expiresAt,
    })

    res.status(201).json({
      data: {
        inviteKey,
        expiresAt,
      },
    })
  } catch (error) {
    next(error)
  }
})

export default router
