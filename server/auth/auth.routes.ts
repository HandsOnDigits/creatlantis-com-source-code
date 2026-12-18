import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'

import { db } from '../../src/prisma/db'
import { getPublicObjectUrl } from '../storage/b2.client'

import {
  loginSchema,
  registerSchema,
  changePasswordSchema,
  resendVerificationSchema,
  verifyEmailSchema,
} from './auth.schemas'

import {
  changeUserPassword,
  InvalidInviteKeyError,
  loginUser,
  logoutUser,
  refreshUserSession,
  registerUser,
  resendUserVerification,
  sendVerificationEmail,
  verifyUserEmail,
} from './auth.service'
import { requireAuth } from './auth.middleware'

const router = Router()

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: 'Too many authentication attempts. Please try again later.',
  },
})

const resendVerificationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: 'Too many requests. Please try again later.',
  },
})

const refreshCookieOptions = {
  httpOnly: true,
  secure: process.env['NODE_ENV'] === 'production',
  sameSite: 'lax' as const,
  path: '/api/auth',
}

router.post('/register', authLimiter, async (req, res, next) => {
  const parsed = registerSchema.safeParse(req.body)

  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid registration data',
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    })
    return
  }

  try {
    const result = await registerUser(parsed.data)

    let emailSent = true

    try {
      await sendVerificationEmail(result.user.email, result.verificationToken)
    } catch (error) {
      emailSent = false
      console.error('Registration verification email failed:', error)
    }

    res.status(201).json({
      data: {
        user: result.user,
        message: emailSent
          ? 'Account created. Please check your email to verify your address.'
          : 'Account created, but the verification email could not be sent. Please request a new verification email.',
      },
    })
  } catch (error) {
    if (error instanceof InvalidInviteKeyError) {
      res.status(400).json({
        error: 'Invalid or expired invite key',
      })
      return
    }

    if (
      typeof error === 'object' &&
      error !== null &&
      'sqlState' in error &&
      error.sqlState === '23505'
    ) {
      res.status(409).json({
        error: 'Email or username is already taken',
      })
      return
    }

    next(error)
  }
})

router.post('/verify-email', authLimiter, async (req, res) => {
  const parsed = verifyEmailSchema.safeParse(req.body)

  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid verification token',
    })
    return
  }

  const verified = await verifyUserEmail(parsed.data.token)

  if (!verified) {
    res.status(400).json({
      error:
        'This verification link is invalid, expired, or has already been used.',
    })
    return
  }

  res.json({
    message: 'Your email address has been verified. You can now log in.',
  })
})

router.post(
  '/resend-verification',
  resendVerificationLimiter,
  async (req, res, next) => {
    const parsed = resendVerificationSchema.safeParse(req.body)

    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid email address' })
      return
    }

    try {
      const result = await resendUserVerification(parsed.data.email)

      if (result) {
        await sendVerificationEmail(result.email, result.token)
      }

      res.json({
        message:
          'If an unverified account exists for that email, a verification message will be sent.',
      })
    } catch (error) {
      next(error)
    }
  },
)

// Refresh access token and rotate refresh token
router.post('/refresh', authLimiter, async (req, res) => {
  const refreshToken = req.cookies?.refreshToken

  if (typeof refreshToken !== 'string' || !refreshToken) {
    res.status(401).json({
      error: 'Invalid or expired session',
    })
    return
  }

  const result = await refreshUserSession(refreshToken)

  if (!result) {
    res.clearCookie('refreshToken', refreshCookieOptions)

    res.status(401).json({
      error: 'Invalid or expired session',
    })
    return
  }

  res.cookie('refreshToken', result.refreshToken, {
    ...refreshCookieOptions,
    maxAge:
      Number(process.env['REFRESH_TOKEN_TTL_DAYS'] ?? 30) * 24 * 60 * 60 * 1000,
  })

  res.json({
    data: {
      accessToken: result.accessToken,
      tokenType: 'Bearer',
      expiresIn: process.env['ACCESS_TOKEN_TTL'] ?? '15m',
      user: result.user,
    },
  })
})

// Revoke current session
router.post('/logout', async (req, res) => {
  const refreshToken = req.cookies?.refreshToken

  await logoutUser(typeof refreshToken === 'string' ? refreshToken : undefined)

  res.clearCookie('refreshToken', refreshCookieOptions)

  res.status(204).send()
})

router.post('/login', authLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body)

  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid login data',
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    })
    return
  }

  const result = await loginUser(parsed.data)

  if (!result) {
    res.status(401).json({
      error: 'Invalid email or password',
    })
    return
  }

  if (result.status === 'email-not-verified') {
    res.status(403).json({
      code: 'EMAIL_NOT_VERIFIED',
      error: 'Please verify your email address before logging in.',
    })
    return
  }

  if (result.status === 'blocked') {
    res.clearCookie('refreshToken', refreshCookieOptions)

    if (result.bannedAt !== null) {
      res.status(403).json({
        code: 'ACCOUNT_BANNED',
        error: 'Your account has been permanently banned.',
      })
      return
    }

    res.status(403).json({
      code: 'ACCOUNT_TIMEOUT',
      error: `Your account is temporarily suspended until ${new Date(result.timeoutUntil!).toLocaleString()}.`,
      timeoutUntil: result.timeoutUntil,
    })
    return
  }

  const refreshTokenTtlDays = Number(
    process.env['REFRESH_TOKEN_TTL_DAYS'] ?? 30,
  )

  res.cookie('refreshToken', result.refreshToken, {
    ...refreshCookieOptions,
    maxAge: refreshTokenTtlDays * 24 * 60 * 60 * 1000,
  })

  res.json({
    data: {
      accessToken: result.accessToken,
      tokenType: 'Bearer',
      expiresIn: process.env['ACCESS_TOKEN_TTL'] ?? '15m',
      user: result.user,
    },
  })
})

router.get('/me', requireAuth, async (req, res) => {
  const [user, avatar] = await Promise.all([
    db.orm.public.User.where({ id: req.auth!.userId })
      .select(
        'id',
        'identityId',
        'email',
        'username',
        'name',
        'nameIsPublic',
        'createdAt',
        'canInviteUsers',
      )
      .first(),

    db.orm.public.UserAvatar.where({
      userId: req.auth!.userId,
      status: 'APPROVED',
    })
      .select('publicObjectKey', 'status')
      .first(),
  ])

  if (!user) {
    res.status(404).json({ error: 'User not found' })
    return
  }

  res.json({
    data: {
      ...user,
      avatarUrl: avatar?.publicObjectKey
        ? getPublicObjectUrl(avatar.publicObjectKey)
        : null,
    },
  })
})

router.post('/change-password', requireAuth, authLimiter, async (req, res) => {
  const parsed = changePasswordSchema.safeParse(req.body)

  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid password data',
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    })
    return
  }

  const { currentPassword, newPassword } = parsed.data

  const changed = await changeUserPassword(
    req.auth!.userId,
    currentPassword,
    newPassword,
  )

  if (!changed) {
    res.status(400).json({
      error: 'Current password is incorrect or password could not be changed.',
    })
    return
  }

  res.clearCookie('refreshToken', refreshCookieOptions)

  res.json({
    message: 'Password changed successfully. Please log in again.',
  })
})

export default router
