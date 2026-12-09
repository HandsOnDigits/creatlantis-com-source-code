import * as webPush from 'web-push'

import { mainQueryPool } from '../db/main-query.pool'

interface PushSubscriptionRow {
  id: string
  endpoint: string
  p256dh: string
  auth: string
}

export interface PushNotificationPayload {
  title: string
  body: string
  notificationId: string
  type: string
}

let vapidConfigured = false

function configureVapid(): boolean {
  if (vapidConfigured) {
    return true
  }

  const publicKey = process.env.VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  const subject = process.env.VAPID_SUBJECT

  if (!publicKey || !privateKey || !subject) {
    return false
  }

  try {
    webPush.setVapidDetails(subject, publicKey, privateKey)
    vapidConfigured = true
    return true
  } catch (error) {
    console.error('Failed to configure Web Push VAPID keys:', error)
    return false
  }
}

function getStatusCode(error: unknown): number | undefined {
  if (
    typeof error === 'object' &&
    error !== null &&
    'statusCode' in error &&
    typeof error.statusCode === 'number'
  ) {
    return error.statusCode
  }

  return undefined
}

export async function sendPushNotification(
  userId: number,
  payload: PushNotificationPayload,
): Promise<void> {
  if (!configureVapid()) {
    return
  }

  let subscriptions: PushSubscriptionRow[]

  try {
    const result = await mainQueryPool.query(
      `
        SELECT "id", "endpoint", "p256dh", "auth"
        FROM public."PushSubscription"
        WHERE "userId" = $1
      `,
      [userId],
    )

    subscriptions = result.rows as PushSubscriptionRow[]
  } catch (error) {
    console.error('Failed to load push subscriptions:', error)
    return
  }

  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await webPush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: {
              p256dh: subscription.p256dh,
              auth: subscription.auth,
            },
          },
          JSON.stringify({
            title: payload.title,
            body: payload.body,
            data: {
              notificationId: payload.notificationId,
              type: payload.type,
              url: '/notifications',
            },
          }),
          { TTL: 60 * 60 },
        )
      } catch (error) {
        const statusCode = getStatusCode(error)

        if (statusCode === 404 || statusCode === 410) {
          try {
            await mainQueryPool.query(
              `
                DELETE FROM public."PushSubscription"
                WHERE "id" = $1
                  AND "userId" = $2
              `,
              [subscription.id, userId],
            )
          } catch (deleteError) {
            console.error(
              'Failed to remove expired push subscription:',
              deleteError,
            )
          }

          return
        }

        console.error('Failed to send push notification:', error)
      }
    }),
  )
}
