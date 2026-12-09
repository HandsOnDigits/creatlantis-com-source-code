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

function NotificationSettings() {
  const [preferences, setPreferences] = useState<
    Record<NotificationType, boolean>
  >({} as Record<NotificationType, boolean>)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<NotificationType | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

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
