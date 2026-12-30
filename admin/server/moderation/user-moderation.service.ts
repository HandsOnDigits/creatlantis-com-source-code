import { mainDb } from '../../src/prisma/main-db'

const MAX_REASON_LENGTH = 2000
const WARNING_BAN_THRESHOLD = 5

function validateReason(reason: string): string {
  const trimmed = reason.trim()

  if (!trimmed || trimmed.length > MAX_REASON_LENGTH) {
    throw new Error('A valid moderation reason is required.')
  }

  return trimmed
}

export async function timeoutUser(
  userId: number,
  until: string,
  reason: string,
): Promise<void> {
  const validReason = validateReason(reason)
  const timeoutDate = new Date(until)

  if (
    !Number.isFinite(timeoutDate.getTime()) ||
    timeoutDate.getTime() <= Date.now()
  ) {
    throw new Error('Timeout expiration must be in the future.')
  }

  await mainDb.transaction(async (tx) => {
    const user = await tx.orm.public.User.where({ id: userId })
      .select('id')
      .forUpdate()
      .first()

    if (!user) {
      throw new Error('User not found.')
    }

    const updated = await tx.orm.public.User.where({
      id: userId,
    }).update({
      bannedAt: null,
      banReason: null,
      timeoutUntil: timeoutDate.toISOString(),
      timeoutReason: validReason,
    })

    if (!updated) {
      throw new Error('Could not apply timeout.')
    }

    await tx.orm.public.Session.where({ userId }).delete()
  })
}

export async function banUser(userId: number, reason: string): Promise<void> {
  const validReason = validateReason(reason)

  await mainDb.transaction(async (tx) => {
    const user = await tx.orm.public.User.where({ id: userId })
      .select('id')
      .forUpdate()
      .first()

    if (!user) {
      throw new Error('User not found.')
    }

    const updated = await tx.orm.public.User.where({
      id: userId,
    }).update({
      bannedAt: new Date().toISOString(),
      banReason: validReason,
      timeoutUntil: null,
      timeoutReason: null,
    })

    if (!updated) {
      throw new Error('Could not ban user.')
    }

    await tx.orm.public.Session.where({ userId }).delete()
  })
}

export async function unbanUser(userId: number, reason: string): Promise<void> {
  validateReason(reason)

  await mainDb.transaction(async (tx) => {
    const user = await tx.orm.public.User.where({ id: userId })
      .select('id')
      .forUpdate()
      .first()

    if (!user) {
      throw new Error('User not found.')
    }

    const updated = await tx.orm.public.User.where({
      id: userId,
    }).update({
      bannedAt: null,
      banReason: null,
    })

    if (!updated) {
      throw new Error('Could not unban user.')
    }

    await tx.orm.public.Session.where({ userId }).delete()
  })
}

export async function removeUserTimeout(
  userId: number,
  reason: string,
): Promise<void> {
  validateReason(reason)

  await mainDb.transaction(async (tx) => {
    const user = await tx.orm.public.User.where({ id: userId })
      .select('id')
      .forUpdate()
      .first()

    if (!user) {
      throw new Error('User not found.')
    }

    const updated = await tx.orm.public.User.where({
      id: userId,
    }).update({
      timeoutUntil: null,
      timeoutReason: null,
    })

    if (!updated) {
      throw new Error('Could not remove timeout.')
    }

    await tx.orm.public.Session.where({ userId }).delete()
  })
}

export async function listUserWarnings(userId: number) {
  const user = await mainDb.orm.public.User.where({ id: userId })
    .select('id')
    .first()

  if (!user) {
    throw new Error('User not found.')
  }

  const [warnings, activeWarnings] = await Promise.all([
    mainDb.orm.public.UserWarning.where({ userId })
      .orderBy((warning) => warning.createdAt.desc())
      .all(),

    mainDb.orm.public.UserWarning.where({ userId })
      .where((warning) => warning.revokedAt.isNull())
      .aggregate((aggregate) => ({
        count: aggregate.count(),
      })),
  ])

  return {
    warnings,
    activeWarningCount: activeWarnings.count,
  }
}

export async function issueUserWarning(
  userId: number,
  adminId: string,
  reason: string,
) {
  const validReason = validateReason(reason)

  return mainDb.transaction(async (tx) => {
    const user = await tx.orm.public.User.where({ id: userId })
      .select('id', 'bannedAt')
      .forNoKeyUpdate()
      .first()

    if (!user) {
      throw new Error('User not found.')
    }

    const warning = await tx.orm.public.UserWarning.create({
      userId,
      reason: validReason,
      issuedByAdminId: adminId,
    })

    const activeWarnings = await tx.orm.public.UserWarning.where({
      userId,
    })
      .where((warning) => warning.revokedAt.isNull())
      .aggregate((aggregate) => ({
        count: aggregate.count(),
      }))

    const activeWarningCount = activeWarnings.count
    let banApplied = false

    if (activeWarningCount >= WARNING_BAN_THRESHOLD && !user.bannedAt) {
      const updated = await tx.orm.public.User.where({
        id: userId,
      }).update({
        bannedAt: new Date().toISOString(),
        banReason: `Automatic ban: reached ${WARNING_BAN_THRESHOLD} active warnings.`,
        timeoutUntil: null,
        timeoutReason: null,
      })

      if (!updated) {
        throw new Error('Could not apply automatic warning ban.')
      }

      await tx.orm.public.Session.where({ userId }).delete()
      banApplied = true
    }

    return {
      warning,
      activeWarningCount,
      banApplied,
    }
  })
}

export async function revokeUserWarning(
  userId: number,
  warningId: string,
  adminId: string,
  reason: string,
) {
  const validReason = validateReason(reason)

  return mainDb.transaction(async (tx) => {
    const user = await tx.orm.public.User.where({ id: userId })
      .select('id')
      .forNoKeyUpdate()
      .first()

    if (!user) {
      throw new Error('User not found.')
    }

    const warning = await tx.orm.public.UserWarning.where({
      id: warningId,
      userId,
    })
      .forUpdate()
      .first()

    if (!warning) {
      throw new Error('Warning not found.')
    }

    if (warning.revokedAt) {
      throw new Error('Warning already revoked.')
    }

    const updated = await tx.orm.public.UserWarning.where({
      id: warningId,
      userId,
    }).update({
      revokedAt: new Date().toISOString(),
      revokedByAdminId: adminId,
      revocationReason: validReason,
    })

    if (!updated) {
      throw new Error('Could not revoke warning.')
    }

    return updated
  })
}
