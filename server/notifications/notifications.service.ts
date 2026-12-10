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

export async function createNotification(input: CreateNotificationInput) {
  // Never notify a user about their own action.
  if (input.actorId != null && input.actorId === input.recipientId) {
    return null
  }

  const notification = await db.transaction(async (tx) => {
    const preference = await tx.orm.public.NotificationPreference.where({
      userId: input.recipientId,
      type: input.type,
    })
      .select('enabled')
      .first()

    // Missing preferences default to enabled.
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

  return notification
}
