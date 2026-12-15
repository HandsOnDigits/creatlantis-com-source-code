import type { RequestHandler } from 'express'
import { jwtVerify } from 'jose'

import { db } from '../../src/prisma/db'

const jwtSecret = process.env['JWT_SECRET']

if (!jwtSecret || jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be configured with at least 32 characters')
}

const secret = new TextEncoder().encode(jwtSecret)

export interface AuthenticatedRequest {
  userId: number
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedRequest
    }
  }
}

async function verifyAccessToken(token: string): Promise<number | null> {
  const { payload } = await jwtVerify(token, secret, {
    issuer: 'creatlantis-api',
    audience: 'creatlantis-web',
    algorithms: ['HS256'],
  })

  const subject = payload.sub

  if (typeof subject !== 'string' || !/^[1-9]\d*$/.test(subject)) {
    return null
  }

  const userId = Number(subject)

  return Number.isSafeInteger(userId) ? userId : null
}

async function isAccountBlocked(userId: number): Promise<boolean> {
  const user = await db.orm.public.User.where({ id: userId })
    .select('bannedAt', 'timeoutUntil')
    .first()

  if (!user || user.bannedAt !== null) {
    return true
  }

  return (
    user.timeoutUntil !== null &&
    new Date(user.timeoutUntil).getTime() > Date.now()
  )
}

async function authenticateToken(token: string): Promise<number | null> {
  try {
    return await verifyAccessToken(token)
  } catch {
    return null
  }
}

export const requireAuth: RequestHandler = async (req, res, next) => {
  const authorization = req.headers.authorization

  if (!authorization?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' })
    return
  }

  const userId = await authenticateToken(authorization.slice('Bearer '.length))

  if (userId === null) {
    res.status(401).json({ error: 'Invalid or expired access token' })
    return
  }

  try {
    if (await isAccountBlocked(userId)) {
      res.status(403).json({ error: 'Account access is restricted' })
      return
    }

    req.auth = { userId }
    next()
  } catch (error) {
    next(error)
  }
}

export const optionalAuth: RequestHandler = async (req, res, next) => {
  const authorization = req.headers.authorization

  if (!authorization?.startsWith('Bearer ')) {
    next()
    return
  }

  const userId = await authenticateToken(authorization.slice('Bearer '.length))

  if (userId === null) {
    res.status(401).json({ error: 'Invalid or expired access token' })
    return
  }

  try {
    if (await isAccountBlocked(userId)) {
      next()
      return
    }

    req.auth = { userId }
    next()
  } catch (error) {
    next(error)
  }
}
