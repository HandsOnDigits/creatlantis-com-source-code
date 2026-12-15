import { mainDb } from '../../src/prisma/main-db'

const MAX_REASON_LENGTH = 2000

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
