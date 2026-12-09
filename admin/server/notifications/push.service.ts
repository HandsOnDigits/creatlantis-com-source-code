import webpush from 'web-push'

import { db } from '../../src/prisma/db'

const publicKey = process.env['VAPID_PUBLIC_KEY']
const privateKey = process.env['VAPID_PRIVATE_KEY']
const subject = process.env['VAPID_SUBJECT']

if (!publicKey || !privateKey || !subject) {
  throw new Error('Missing VAPID configuration for admin push notifications.')
}

webpush.setVapidDetails(subject, publicKey, privateKey)

export interface AdminPushPayload {
  title: string
  body: string
  url?: string
  tag?: string
}

export async function sendAdminPushNotification(
  adminId: string,
  payload: AdminPushPayload,
): Promise<void> {
  const subscriptions = await db.orm.public.AdminPushSubscription.where({
    adminId,
  }).all()

  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: {
              p256dh: subscription.p256dh,
              auth: subscription.auth,
            },
          },
          JSON.stringify(payload),
        )
      } catch (error) {
        const statusCode =
          typeof error === 'object' && error !== null && 'statusCode' in error
            ? error.statusCode
            : undefined

        if (statusCode === 404 || statusCode === 410) {
          await db.orm.public.AdminPushSubscription.where({
            id: subscription.id,
            adminId,
          }).delete()

          return
        }

        console.error('Failed to send admin push notification:', error)
      }
    }),
  )
}
