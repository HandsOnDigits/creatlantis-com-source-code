import 'dotenv/config'

import express from 'express'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import { rateLimit } from 'express-rate-limit'
import { db } from '../src/prisma/db'

import authRoutes from './auth/auth.routes'
import mfaRoutes from './auth/mfa.routes'
import sessionRoutes from './auth/session.routes'
import passkeyRoutes from './auth/passkeys.routes'
import categoriesRoutes from './categories/categories.routes'
import notificationsRoutes from './notifications/notifications.routes'
import notificationsInternalRoutes from './notifications/notifications.internal.routes'
import reportWatchlistRoutes from './moderation/report-watchlist.routes'
import reportStatusRoutes from './moderation/report-status.routes'
import reportRoutes from './moderation/report.routes'
import postQueueRoutes from './moderation/post-queue.routes'
import avatarModerationRoutes from './moderation/avatar-moderation.routes'
import postModerationRoutes from './moderation/post-moderation.routes'
import userModerationRoutes from './moderation/user-moderation.routes'
import { cleanupRevokedUserWarnings } from './moderation/user-warning-cleanup'
import { closeModerationLockPool } from './db/moderation-lock.pool'

const app = express()

const PORT = Number(process.env['ADMIN_API_PORT'] ?? 3001)
const FRONTEND_ORIGIN =
  process.env['ADMIN_FRONTEND_ORIGIN'] ?? 'http://localhost:5174'

app.disable('x-powered-by')

app.use(
  cors({
    origin: FRONTEND_ORIGIN,
    credentials: true,
  }),
)

app.use(express.json({ limit: '1mb' }))
app.use(cookieParser())

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 400,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: 'Too many requests. Please try again later.',
  },
})

app.use('/api', apiLimiter)
app.use('/api/auth', authRoutes)
app.use('/api/mfa', mfaRoutes)
app.use('/api/sessions', sessionRoutes)
app.use('/api/passkeys', passkeyRoutes)
app.use('/api/moderation', reportRoutes)
app.use('/api/moderation', reportWatchlistRoutes)
app.use('/api/moderation', reportStatusRoutes)
app.use('/api/moderation', postQueueRoutes)
app.use('/api/moderation', avatarModerationRoutes)
app.use('/api/moderation', postModerationRoutes)
app.use('/api/moderation', reportWatchlistRoutes)
app.use('/api/moderation/users', userModerationRoutes)
app.use('/api/categories', categoriesRoutes)
app.use('/api/notifications', notificationsRoutes)
app.use('/api/internal/notifications', notificationsInternalRoutes)

app.get('/api/health', async (_req, res, next) => {
  try {
    const query = db.raw.sql`
      SELECT 1 AS "ok"
    `
      .returnsRow({
        ok: 'pg/int4@1',
      })
      .build()

    await db.query(query)

    res.json({
      status: 'ok',
      service: 'creatlantis-admin-api',
      database: 'connected',
    })
  } catch (error) {
    next(error)
  }
})

app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    console.error('Admin API error:', err)

    if (res.headersSent) {
      return next(err)
    }

    res.status(500).json({
      error: 'Internal server error.',
    })
  },
)

const WARNING_CLEANUP_INTERVAL = 24 * 60 * 60 * 1000

async function runWarningCleanup(): Promise<void> {
  try {
    await cleanupRevokedUserWarnings()
  } catch (error) {
    console.error('[User warning cleanup] Failed:', error)
  }
}

// Run once at startup, then every 24 hours.
void runWarningCleanup()

const warningCleanupTimer = setInterval(
  () => void runWarningCleanup(),
  WARNING_CLEANUP_INTERVAL,
)

const server = app.listen(PORT, () => {
  console.log(`CreAtlantis Admin API listening on port ${PORT}`)
})

async function shutdown(signal: string): Promise<void> {
  console.log(`${signal} received. Shutting down admin API.`)

  clearInterval(warningCleanupTimer)

  server.close(async () => {
    try {
      await closeModerationLockPool()
      process.exit(0)
    } catch (error) {
      console.error('Failed to close moderation lock pool:', error)
      process.exit(1)
    }
  })
}

process.once('SIGINT', () => void shutdown('SIGINT'))
process.once('SIGTERM', () => void shutdown('SIGTERM'))
