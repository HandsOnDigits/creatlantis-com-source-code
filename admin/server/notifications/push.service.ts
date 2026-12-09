import * as webpush from 'web-push'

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

export interface AdminPushResult {
  sent: number
  failed: number
  removed: number
}

export async function sendAdminPushNotification(
  adminId: string,
  payload: AdminPushPayload,
): Promise<AdminPushResult> {
  const subscriptions = await db.orm.public.AdminPushSubscription.where({
    adminId,
  }).all()

  const result: AdminPushResult = {
    sent: 0,
    failed: 0,
    removed: 0,
  }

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

        result.sent++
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

          result.removed++
          return
        }

        result.failed++
        console.error('Failed to send admin push notification:', error)
      }
    }),
  )

  return result
}
