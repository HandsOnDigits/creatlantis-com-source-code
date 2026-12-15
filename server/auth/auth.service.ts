import argon2 from 'argon2'
import { createHash, randomBytes } from 'node:crypto'
import { SignJWT } from 'jose'
import bcrypt from 'bcryptjs'

import { db } from '../../src/prisma/db'
import type { LoginInput, RegisterInput } from './auth.schemas'
import { PRIVATE_REFERENCES_FOLDER } from '../folders/private-references.service'

const jwtSecret = process.env['JWT_SECRET']

if (!jwtSecret || jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be configured with at least 32 characters')
}

const secret = new TextEncoder().encode(jwtSecret)

const accessTokenTtl = process.env['ACCESS_TOKEN_TTL'] ?? '15m'
const refreshTokenTtlDays = Number(process.env['REFRESH_TOKEN_TTL_DAYS'] ?? 30)

if (
  !Number.isSafeInteger(refreshTokenTtlDays) ||
  refreshTokenTtlDays < 1 ||
  refreshTokenTtlDays > 365
) {
  throw new Error('REFRESH_TOKEN_TTL_DAYS must be between 1 and 365')
}

function isAccountBlocked(user: {
  bannedAt: string | null
  timeoutUntil: string | null
}): boolean {
  if (user.bannedAt !== null) {
    return true
  }

  return (
    user.timeoutUntil !== null &&
    new Date(user.timeoutUntil).getTime() > Date.now()
  )
}

function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

async function createAccessToken(
  userId: number,
  identityId: string,
): Promise<string> {
  return new SignJWT({ identityId })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(userId))
    .setIssuer('creatlantis-api')
    .setAudience('creatlantis-web')
    .setIssuedAt()
    .setExpirationTime(accessTokenTtl)
    .sign(secret)
}

export class InvalidInviteKeyError extends Error {
  constructor() {
    super('Invalid or expired invite key')
    this.name = 'InvalidInviteKeyError'
  }
}

export async function registerUser(input: RegisterInput) {
  const passwordHash = await argon2.hash(input.password, {
    type: argon2.argon2id,
  })

  const keyHash = createHash('sha256').update(input.inviteKey).digest('hex')

  const now = new Date().toISOString()

  const user = await db.transaction(async (tx) => {
    const invite = await tx.orm.public.InviteKey.where((key, { fns }) =>
      fns.and(
        key.keyHash.eq(keyHash),
        fns.or(key.expiresAt.isNull(), key.expiresAt.gt(now)),
      ),
    )
      .forUpdate()
      .first()

    if (!invite) {
      throw new InvalidInviteKeyError()
    }

    const consumed = await tx.orm.public.InviteKey.where({
      id: invite.id,
    }).delete()

    if (!consumed) {
      throw new InvalidInviteKeyError()
    }

    const user = await tx.orm.public.User.create({
      email: input.email,
      username: input.username,
      name: input.name ?? null,
      nameIsPublic: false,
      passwordHash,
    })

    await tx.orm.public.Folder.create({
      ownerId: user.id,
      parentId: null,
      ...PRIVATE_REFERENCES_FOLDER,
    })

    return user
  })

  return {
    id: user.id,
    email: user.email,
    username: user.username,
    name: user.name,
    createdAt: user.createdAt,
  }
}

export async function refreshUserSession(refreshToken: string) {
  const oldHash = hashRefreshToken(refreshToken)

  const session = await db.orm.public.Session.where({
    refreshTokenHash: oldHash,
  })
    .select('id', 'userId')
    .first()

  if (!session) {
    return null
  }

  const result = await db.transaction(async (tx) => {
    const user = await tx.orm.public.User.where({
      id: session.userId,
    })
      .select(
        'id',
        'identityId',
        'email',
        'username',
        'name',
        'bannedAt',
        'timeoutUntil',
      )
      .forUpdate()
      .first()

    if (!user) {
      await tx.orm.public.Session.where({
        id: session.id,
        refreshTokenHash: oldHash,
      }).delete()

      return null
    }

    if (isAccountBlocked(user)) {
      await tx.orm.public.Session.where({
        userId: user.id,
      }).delete()

      return null
    }

    const currentSession = await tx.orm.public.Session.where({
      id: session.id,
      userId: user.id,
      refreshTokenHash: oldHash,
    })
      .select('id', 'expiresAt')
      .forUpdate()
      .first()

    if (!currentSession) {
      return null
    }

    if (new Date(currentSession.expiresAt).getTime() <= Date.now()) {
      await tx.orm.public.Session.where({
        id: currentSession.id,
        refreshTokenHash: oldHash,
      }).delete()

      return null
    }

    const newRefreshToken = randomBytes(32).toString('base64url')
    const newHash = hashRefreshToken(newRefreshToken)

    const expiresAt = new Date(
      Date.now() + refreshTokenTtlDays * 24 * 60 * 60 * 1000,
    )

    const updatedSession = await tx.orm.public.Session.where({
      id: currentSession.id,
      refreshTokenHash: oldHash,
    }).update({
      refreshTokenHash: newHash,
      expiresAt: expiresAt.toISOString(),
    })

    if (!updatedSession) {
      return null
    }

    return {
      user,
      refreshToken: newRefreshToken,
      expiresAt: expiresAt.toISOString(),
    }
  })

  if (!result) {
    return null
  }

  const accessToken = await createAccessToken(
    result.user.id,
    result.user.identityId,
  )

  return {
    accessToken,
    refreshToken: result.refreshToken,
    expiresAt: result.expiresAt,
    user: result.user,
  }
}

export async function logoutUser(refreshToken: string | undefined) {
  if (!refreshToken) {
    return
  }

  const refreshTokenHash = hashRefreshToken(refreshToken)

  await db.orm.public.Session.where({ refreshTokenHash }).delete()
}

function isLegacyBcryptHash(hash: string): boolean {
  return /^\$2[aby]\$\d{2}\$/.test(hash)
}

export async function loginUser(input: LoginInput) {
  const user = await db.orm.public.User.where({ email: input.email })
    .select('id', 'identityId', 'email', 'username', 'name', 'passwordHash')
    .first()

  if (!user?.passwordHash) {
    return null
  }

  let passwordMatches = false
  let needsRehash = false

  if (isLegacyBcryptHash(user.passwordHash)) {
    passwordMatches = await bcrypt.compare(input.password, user.passwordHash)
    needsRehash = passwordMatches
  } else if (user.passwordHash.startsWith('$argon2')) {
    passwordMatches = await argon2.verify(user.passwordHash, input.password)
  } else {
    return null
  }

  if (!passwordMatches) {
    return null
  }

  const newPasswordHash = needsRehash
    ? await argon2.hash(input.password, {
        type: argon2.argon2id,
      })
    : null

  const result = await db.transaction(async (tx) => {
    const currentUser = await tx.orm.public.User.where({
      id: user.id,
    })
      .select(
        'id',
        'identityId',
        'email',
        'username',
        'name',
        'passwordHash',
        'bannedAt',
        'timeoutUntil',
      )
      .forUpdate()
      .first()

    if (!currentUser || currentUser.passwordHash !== user.passwordHash) {
      return null
    }

    if (isAccountBlocked(currentUser)) {
      await tx.orm.public.Session.where({
        userId: currentUser.id,
      }).delete()

      return {
        status: 'blocked' as const,
        bannedAt: currentUser.bannedAt,
        timeoutUntil: currentUser.timeoutUntil,
      }
    }

    if (newPasswordHash) {
      await tx.orm.public.User.where({
        id: currentUser.id,
        passwordHash: user.passwordHash,
      }).update({
        passwordHash: newPasswordHash,
      })
    }

    const refreshToken = randomBytes(32).toString('base64url')
    const refreshTokenHash = hashRefreshToken(refreshToken)

    const expiresAt = new Date(
      Date.now() + refreshTokenTtlDays * 24 * 60 * 60 * 1000,
    )

    await tx.orm.public.Session.create({
      userId: currentUser.id,
      refreshTokenHash,
      expiresAt: expiresAt.toISOString(),
    })

    return {
      status: 'authenticated' as const,
      user: currentUser,
      refreshToken,
      expiresAt: expiresAt.toISOString(),
    }
  })

  if (!result) {
    return null
  }

  if (result.status === 'blocked') {
    return result
  }

  const accessToken = await createAccessToken(
    result.user.id,
    result.user.identityId,
  )

  return {
    status: 'authenticated' as const,
    accessToken,
    refreshToken: result.refreshToken,
    expiresAt: result.expiresAt,
    user: {
      id: result.user.id,
      email: result.user.email,
      username: result.user.username,
      name: result.user.name,
    },
  }
}

export async function changeUserPassword(
  userId: number,
  currentPassword: string,
  newPassword: string,
) {
  const user = await db.orm.public.User.where({ id: userId })
    .select('id', 'passwordHash')
    .first()

  if (!user?.passwordHash) {
    return false
  }

  let passwordMatches = false

  if (isLegacyBcryptHash(user.passwordHash)) {
    passwordMatches = await bcrypt.compare(currentPassword, user.passwordHash)
  } else if (user.passwordHash.startsWith('$argon2')) {
    passwordMatches = await argon2.verify(user.passwordHash, currentPassword)
  }

  if (!passwordMatches) {
    return false
  }

  const newPasswordHash = await argon2.hash(newPassword, {
    type: argon2.argon2id,
  })

  const updated = await db.orm.public.User.where({
    id: userId,
    passwordHash: user.passwordHash,
  }).update({
    passwordHash: newPasswordHash,
  })

  if (!updated) {
    return false
  }

  // Revoke all existing refresh sessions.
  await db.orm.public.Session.where({ userId }).delete()

  return true
}
