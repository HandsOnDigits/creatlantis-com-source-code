import { Router } from 'express'
import { z } from 'zod'

import { mainDb } from '../../src/prisma/main-db'
import { requireMfaVerifiedAdmin } from '../middleware/auth.middleware'
import { requireModerator } from '../middleware/require-moderator'

import {
  banUser,
  issueUserWarning,
  listUserWarnings,
  removeUserTimeout,
  revokeUserWarning,
  timeoutUser,
  unbanUser,
} from './user-moderation.service'

const router = Router()

router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store')
  next()
})

router.use(requireMfaVerifiedAdmin, requireModerator)

const reasonSchema = z.string().trim().min(1).max(2000)
const warningIdSchema = z.string().uuid()

const timeoutSchema = z.object({
  until: z.string().datetime({ offset: true }),
  reason: reasonSchema,
})

const reasonBodySchema = z.object({
  reason: reasonSchema,
})

function parseUserId(value: string | string[] | undefined): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    return null
  }

  const id = Number(value)
  return Number.isSafeInteger(id) ? id : null
}

function sendActionError(error: unknown, res: import('express').Response) {
  const message =
    error instanceof Error ? error.message : 'Moderation action failed.'

  if (message === 'User not found.' || message === 'Warning not found.') {
    return res.status(404).json({ error: message })
  }

  if (message === 'Warning already revoked.') {
    return res.status(409).json({ error: message })
  }

  if (
    message.includes('reason') ||
    message.includes('expiration') ||
    message.includes('timeout')
  ) {
    return res.status(400).json({ error: message })
  }

  throw error
}

// List and search users
router.get('/', async (req, res, next) => {
  try {
    const page = z.coerce
      .number()
      .int()
      .min(1)
      .safeParse(req.query.page ?? 1)
    const limit = z.coerce
      .number()
      .int()
      .min(1)
      .max(50)
      .safeParse(req.query.limit ?? 20)

    const search = z
      .string()
      .trim()
      .max(100)
      .safeParse(req.query.search ?? '')

    if (!page.success || !limit.success || !search.success) {
      return res.status(400).json({
        error: 'Invalid search or pagination parameters.',
      })
    }

    const term = search.data
    const numericId = /^[1-9]\d*$/.test(term) ? Number(term) : null

    const where = term
      ? (user: any, { fns }: any) =>
          fns.or(
            user.username.like(`%${term}%`),
            user.email.like(`%${term}%`),
            ...(numericId !== null && Number.isSafeInteger(numericId)
              ? [user.id.eq(numericId)]
              : []),
          )
      : undefined

    const query = where
      ? mainDb.orm.public.User.where(where)
      : mainDb.orm.public.User

    const users = await query
      .select(
        'id',
        'username',
        'email',
        'name',
        'createdAt',
        'bannedAt',
        'banReason',
        'timeoutUntil',
        'timeoutReason',
      )
      .orderBy([(user) => user.createdAt.desc(), (user) => user.id.desc()])
      .limit(limit.data + 1)
      .offset((page.data - 1) * limit.data)
      .all()

    const hasMore = users.length > limit.data

    return res.json({
      data: users.slice(0, limit.data),
      pagination: {
        page: page.data,
        limit: limit.data,
        hasMore,
      },
    })
  } catch (error) {
    return next(error)
  }
})

// Apply timeout
router.post('/:id/timeout', async (req, res) => {
  const userId = parseUserId(req.params.id)

  if (userId === null) {
    return res.status(400).json({ error: 'Invalid user ID.' })
  }

  const parsed = timeoutSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid timeout data.',
      details: parsed.error.issues,
    })
  }

  try {
    await timeoutUser(userId, parsed.data.until, parsed.data.reason)
    return res.json({ success: true })
  } catch (error) {
    return sendActionError(error, res)
  }
})

// Permanently ban
router.post('/:id/ban', async (req, res) => {
  const userId = parseUserId(req.params.id)

  if (userId === null) {
    return res.status(400).json({ error: 'Invalid user ID.' })
  }

  const parsed = reasonBodySchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'A valid reason is required.',
      details: parsed.error.issues,
    })
  }

  try {
    await banUser(userId, parsed.data.reason)
    return res.json({ success: true })
  } catch (error) {
    return sendActionError(error, res)
  }
})

// Unban
router.post('/:id/unban', async (req, res) => {
  const userId = parseUserId(req.params.id)

  if (userId === null) {
    return res.status(400).json({ error: 'Invalid user ID.' })
  }

  const parsed = reasonBodySchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'A valid reason is required.',
      details: parsed.error.issues,
    })
  }

  try {
    await unbanUser(userId, parsed.data.reason)
    return res.json({ success: true })
  } catch (error) {
    return sendActionError(error, res)
  }
})

// Remove timeout
router.post('/:id/remove-timeout', async (req, res) => {
  const userId = parseUserId(req.params.id)

  if (userId === null) {
    return res.status(400).json({ error: 'Invalid user ID.' })
  }

  const parsed = reasonBodySchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'A valid reason is required.',
      details: parsed.error.issues,
    })
  }

  try {
    await removeUserTimeout(userId, parsed.data.reason)
    return res.json({ success: true })
  } catch (error) {
    return sendActionError(error, res)
  }
})

// List a user's warnings
router.get('/:id/warnings', async (req, res) => {
  const userId = parseUserId(req.params.id)

  if (userId === null) {
    return res.status(400).json({ error: 'Invalid user ID.' })
  }

  try {
    const result = await listUserWarnings(userId)
    return res.json(result)
  } catch (error) {
    return sendActionError(error, res)
  }
})

// Issue a warning
router.post('/:id/warnings', async (req, res) => {
  const userId = parseUserId(req.params.id)

  if (userId === null) {
    return res.status(400).json({ error: 'Invalid user ID.' })
  }

  const parsed = reasonBodySchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'A valid reason is required.',
      details: parsed.error.issues,
    })
  }

  const adminId = req.adminAuth?.adminId

  if (!adminId) {
    return res.status(401).json({ error: 'Authentication required.' })
  }

  try {
    const result = await issueUserWarning(userId, adminId, parsed.data.reason)

    return res.json({
      success: true,
      ...result,
    })
  } catch (error) {
    return sendActionError(error, res)
  }
})

// Revoke a warning
router.post('/:id/warnings/:warningId/revoke', async (req, res) => {
  const userId = parseUserId(req.params.id)

  if (userId === null) {
    return res.status(400).json({ error: 'Invalid user ID.' })
  }

  const parsedWarningId = warningIdSchema.safeParse(req.params.warningId)

  if (!parsedWarningId.success) {
    return res.status(400).json({ error: 'Invalid warning ID.' })
  }

  const parsed = reasonBodySchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'A valid reason is required.',
      details: parsed.error.issues,
    })
  }

  const adminId = req.adminAuth?.adminId

  if (!adminId) {
    return res.status(401).json({ error: 'Authentication required.' })
  }

  try {
    await revokeUserWarning(
      userId,
      parsedWarningId.data,
      adminId,
      parsed.data.reason,
    )

    return res.json({ success: true })
  } catch (error) {
    return sendActionError(error, res)
  }
})

export default router
