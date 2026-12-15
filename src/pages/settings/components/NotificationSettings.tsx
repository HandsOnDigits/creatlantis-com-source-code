import { useEffect, useState } from 'react'

import { notificationsApi, type NotificationType } from '../../../api/index'

import { HorizontalHR } from '../../../components/HRLines'

const notificationGroups: {
  title: string
  description: string
  types: {
    type: NotificationType
    label: string
    description: string
  }[]
}[] = [
  {
    title: 'Social activity',
    description: 'Stay updated on activity involving your profile and posts.',
    types: [
      {
        type: 'FOLLOW',
        label: 'New followers',
        description: 'When someone follows you.',
      },
      {
        type: 'POST_LIKE',
        label: 'Post faves',
        description: 'When someone add one of your posts to there favorites.',
      },
      {
        type: 'POST_COMMENT',
        label: 'Post comments',
        description: 'When someone comments on your posts.',
      },
      {
        type: 'POST_MENTION',
        label: 'Post mentions',
        description: 'When someone mentions you in a post.',
      },
      {
        type: 'PROFILE_COMMENT',
        label: 'Profile comments',
        description: 'When someone comments on your profile.',
      },
      {
        type: 'COMMENT_REPLY',
        label: 'Comment replies',
        description: 'When someone replies to your comments.',
      },
    ],
  },

  {
    title: 'Content moderation',
    description: 'Notifications about moderation decisions on your content.',
    types: [
      {
        type: 'POST_APPROVED',
        label: 'Post approved',
        description: 'When one of your posts is approved.',
      },
      {
        type: 'POST_REJECTED',
        label: 'Post rejected',
        description: 'When one of your posts is rejected.',
      },
      {
        type: 'AVATAR_APPROVED',
        label: 'Avatar approved',
        description: 'When your avatar is approved.',
      },
      {
        type: 'AVATAR_REJECTED',
        label: 'Avatar rejected',
        description: 'When your avatar is rejected.',
      },
      {
        type: 'REPORT_RESOLVED',
        label: 'Report resolved',
        description: 'When a report you submitted has been resolved.',
      },
      {
        type: 'REPORT_DISMISSED',
        label: 'Report dismissed',
        description: 'When a report you submitted has been dismissed.',
      },
    ],
  },

  {
    title: 'Messages and chat',
    description: 'Control notifications from private and group conversations.',
    types: [
      {
        type: 'PRIVATE_MESSAGE',
        label: 'Private messages',
        description: 'When someone sends you a private message.',
      },
      {
        type: 'CHAT_ROOM_INVITATION',
        label: 'Chat invitations',
        description: 'When someone invites you to a chat room.',
      },
      {
        type: 'CHAT_ROOM_MENTION',
        label: 'Chat mentions',
        description: 'When someone mentions you in a chat room.',
      },
    ],
  },

  {
    title: 'Other',
    description: 'Important platform notifications.',
    types: [
      {
        type: 'SYSTEM',
        label: 'System notifications',
        description: 'Important announcements and platform updates.',
      },
    ],
  },
]

function urlBase64ToArrayBuffer(value: string): ArrayBuffer {
  const padding = '='.repeat((4 - (value.length % 4)) % 4)
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/')

  const binary = window.atob(base64)
  const bytes = new Uint8Array(binary.length)

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }

  return bytes.buffer as ArrayBuffer
}

function NotificationSettings() {
  const [preferences, setPreferences] = useState<
    Record<NotificationType, boolean>
  >({} as Record<NotificationType, boolean>)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<NotificationType | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const [pushSupported, setPushSupported] = useState(false)
  const [pushEnabled, setPushEnabled] = useState(false)
  const [pushBusy, setPushBusy] = useState(false)
  const [pushError, setPushError] = useState('')

  useEffect(() => {
    let cancelled = false

    notificationsApi
      .getPreferences()
      .then(({ data }) => {
        if (cancelled) return

        setPreferences(
          Object.fromEntries(
            data.map(({ type, enabled }) => [type, enabled]),
          ) as Record<NotificationType, boolean>,
        )
      })
      .catch(() => {
        if (!cancelled) {
          setError('Failed to load notification preferences.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const supported =
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window

    setPushSupported(supported)

    if (!supported) return

    let cancelled = false

    navigator.serviceWorker
      .getRegistration()
      .then((registration) => registration?.pushManager.getSubscription())
      .then((subscription) => {
        if (!cancelled) {
          setPushEnabled(Boolean(subscription))
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPushError('Failed to check this device’s push subscription.')
        }
      })

    return () => {
      cancelled = true
    }
  }, [])

  const enablePush = async () => {
    setPushBusy(true)
    setPushError('')
    setMessage('')

    let subscription: PushSubscription | null = null
    let createdSubscription = false

    try {
      if (Notification.permission === 'denied') {
        throw new Error(
          'Notifications are blocked by your browser. Allow them in browser settings first.',
        )
      }

      const permission =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission()

      if (permission !== 'granted') {
        throw new Error('Notification permission was not granted.')
      }

      const registration =
        await navigator.serviceWorker.register('/service-worker.js')

      subscription = await registration.pushManager.getSubscription()

      if (!subscription) {
        const { publicKey } = await notificationsApi.getPushVapidPublicKey()

        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToArrayBuffer(publicKey),
        })

        createdSubscription = true
      }

      await notificationsApi.subscribeToPush(subscription.toJSON())

      setPushEnabled(true)
      setMessage('Push notifications enabled on this device.')
    } catch (error) {
      if (createdSubscription && subscription) {
        await subscription.unsubscribe().catch(() => false)
      }

      setPushError(
        error instanceof Error
          ? error.message
          : 'Failed to enable push notifications.',
      )
    } finally {
      setPushBusy(false)
    }
  }

  const disablePush = async () => {
    setPushBusy(true)
    setPushError('')
    setMessage('')

    try {
      const registration = await navigator.serviceWorker.getRegistration()
      const subscription = await registration?.pushManager.getSubscription()

      if (subscription) {
        await notificationsApi.unsubscribeFromPush(subscription.endpoint)
        await subscription.unsubscribe()
      }

      setPushEnabled(false)
      setMessage('Push notifications disabled on this device.')
    } catch (error) {
      setPushError(
        error instanceof Error
          ? error.message
          : 'Failed to disable push notifications.',
      )
    } finally {
      setPushBusy(false)
    }
  }

  const updatePreference = async (type: NotificationType, enabled: boolean) => {
    const previousValue = preferences[type]

    setPreferences((current) => ({
      ...current,
      [type]: enabled,
    }))

    setSaving(type)
    setError('')
    setMessage('')

    try {
      const { data } = await notificationsApi.updatePreferences([
        { type, enabled },
      ])

      setPreferences(
        Object.fromEntries(
          data.map(({ type, enabled }) => [type, enabled]),
        ) as Record<NotificationType, boolean>,
      )

      setMessage('Notification preferences saved.')
    } catch {
      setPreferences((current) => ({
        ...current,
        [type]: previousValue,
      }))

      setError('Failed to save notification preference. Please try again.')
    } finally {
      setSaving(null)
    }
  }

  return (
    <section className="bg-background-blend space-y-6 p-4">
      <div>
        <h2 className="big-text font-semibold">Notifications</h2>
        <p className="mt-2 text-sm opacity-70">
          Choose which activities you want to receive notifications about.
        </p>
      </div>

      <HorizontalHR />

      {loading ? (
        <p>Loading notification preferences...</p>
      ) : (
        <>
          {notificationGroups.map((group) => (
            <div key={group.title} className="space-y-4">
              <div>
                <h3 className="text-lg font-semibold">{group.title}</h3>
                <p className="text-sm opacity-70">{group.description}</p>
              </div>

              <div className="divide-y divide-current/10">
                {group.types.map(({ type, label, description }) => (
                  <label
                    key={type}
                    className="flex cursor-pointer items-center justify-between gap-4 py-4"
                  >
                    <span className="space-y-1">
                      <span className="block font-medium">{label}</span>
                      <span className="block text-sm opacity-70">
                        {description}
                      </span>
                    </span>

                    <input
                      type="checkbox"
                      checked={preferences[type] ?? true}
                      disabled={saving !== null}
                      onChange={(event) =>
                        updatePreference(type, event.target.checked)
                      }
                      className="h-5 w-5 shrink-0 cursor-pointer accent-current"
                    />
                  </label>
                ))}
              </div>

              <HorizontalHR />

              <div className="space-y-3">
                <div>
                  <h3 className="text-lg font-semibold">Push notifications</h3>
                  <p className="text-sm opacity-70">
                    Receive notifications from CreAtlantis on this device, even
                    when the site is not open.
                  </p>
                </div>

                {pushSupported ? (
                  <label className="flex cursor-pointer items-center justify-between gap-4 py-2">
                    <span className="space-y-1">
                      <span className="block font-medium">This device</span>
                      <span className="block text-sm opacity-70">
                        {pushEnabled
                          ? 'Push notifications are enabled.'
                          : 'Push notifications are disabled.'}
                      </span>
                    </span>

                    <input
                      type="checkbox"
                      checked={pushEnabled}
                      disabled={pushBusy}
                      onChange={(event) =>
                        event.target.checked
                          ? void enablePush()
                          : void disablePush()
                      }
                      className="h-5 w-5 shrink-0 cursor-pointer accent-current"
                    />
                  </label>
                ) : (
                  <p className="text-sm opacity-70">
                    Push notifications are not supported by this browser.
                  </p>
                )}

                {pushError && (
                  <p className="error-feedback" role="alert">
                    {pushError}
                  </p>
                )}
              </div>

              <HorizontalHR />
            </div>
          ))}

          {error && (
            <p className="error-feedback" role="alert">
              {error}
            </p>
          )}

          {message && (
            <p className="text-sm" role="status">
              {message}
            </p>
          )}
        </>
      )}
    </section>
  )
}

export default NotificationSettings
