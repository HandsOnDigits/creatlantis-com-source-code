import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'

import { db } from '../../src/prisma/db'
import { publishLiveEvent } from '../live/live.service'
import { sendPushNotification } from './push.service'

export type NotificationType =
  | 'FOLLOW'
  | 'FRIEND_REQUEST'
  | 'POST_LIKE'
  | 'POST_COMMENT'
  | 'POST_MENTION'
  | 'PROFILE_COMMENT'
  | 'COMMENT_REPLY'
  | 'POST_APPROVED'
  | 'POST_REJECTED'
  | 'AVATAR_APPROVED'
  | 'AVATAR_REJECTED'
  | 'PRIVATE_MESSAGE'
  | 'CHAT_ROOM_INVITATION'
  | 'CHAT_ROOM_MENTION'
  | 'SYSTEM'

export type NotificationJson =
  | string
  | number
  | boolean
  | null
  | NotificationJson[]
  | { [key: string]: NotificationJson }

export interface CreateNotificationInput {
  recipientId: number
  actorId?: number | null
  type: NotificationType
  title: string
  message?: string | null
  data?: NotificationJson
}

export interface CreatedNotification {
  id: string
  type: NotificationType
  createdAt: Date | string
}

function canNotify(input: CreateNotificationInput): boolean {
  return !(input.actorId != null && input.actorId === input.recipientId)
}

/**
 * Insert a notification using an existing PostgreSQL transaction.
 *
 * The caller is responsible for dispatching it after committing.
 */
export async function insertNotificationInTransaction(
  client: PoolClient,
  input: CreateNotificationInput,
): Promise<CreatedNotification | null> {
  if (!canNotify(input)) {
    return null
  }

  const preference = await client.query(
    `
      SELECT "enabled"
      FROM public."NotificationPreference"
      WHERE "userId" = $1
        AND "type" = $2
      LIMIT 1
    `,
    [input.recipientId, input.type],
  )

  // Missing preferences default to enabled.
  if (preference.rowCount && preference.rows[0].enabled === false) {
    return null
  }

  const result = await client.query<CreatedNotification>(
    `
      INSERT INTO public."Notification" (
        "id",
        "recipientId",
        "actorId",
        "type",
        "title",
        "message",
        "data"
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
      RETURNING "id", "type", "createdAt"
    `,
    [
      randomUUID(),
      input.recipientId,
      input.actorId ?? null,
      input.type,
      input.title,
      input.message ?? null,
      input.data == null ? null : JSON.stringify(input.data),
    ],
  )

  return result.rows[0] ?? null
}

/**
 * Dispatch a notification after its database transaction commits.
 */
export function dispatchCreatedNotification(
  input: CreateNotificationInput,
  notification: CreatedNotification,
): void {
  publishLiveEvent(
    'notification.created',
    {
      notificationId: notification.id,
      type: notification.type,
      createdAt: notification.createdAt,
    },
    { userIds: [input.recipientId] },
  )

  void sendPushNotification(input.recipientId, {
    title: input.title,
    body: input.message ?? '',
    notificationId: notification.id,
    type: notification.type,
  }).catch((error) => {
    console.error('Unexpected push notification error:', error)
  })
}

/**
 * Existing convenience function for callers that don't have
 * an existing transaction.
 */
export async function createNotification(input: CreateNotificationInput) {
  if (!canNotify(input)) {
    return null
  }

  const notification = await db.transaction(async (tx) => {
    const preference = await tx.orm.public.NotificationPreference.where({
      userId: input.recipientId,
      type: input.type,
    })
      .select('enabled')
      .first()

    if (preference && !preference.enabled) {
      return null
    }

    return tx.orm.public.Notification.create({
      recipientId: input.recipientId,
      actorId: input.actorId ?? null,
      type: input.type,
      title: input.title,
      message: input.message ?? null,
      data: input.data ?? null,
    })
  })

  if (!notification) {
    return null
  }

  dispatchCreatedNotification(input, notification)

  return notification
}
