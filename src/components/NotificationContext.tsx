import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'

import { AuthStatus, useAuth } from './AuthContext'
import { notificationsApi } from '../api'
import type { Notification as NotificationItem } from '../api'
import { useLive } from './LiveContext'

interface NotificationContextValue {
  notifications: NotificationItem[]
  unreadCount: number
  loading: boolean
  error: unknown | null
  refresh: () => Promise<void>
  markRead: (id: string) => Promise<void>
  markAllRead: () => Promise<void>
}

const NotificationContext = createContext<NotificationContextValue | null>(null)

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth()
  const { subscribe } = useLive()

  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown | null>(null)

  const refresh = useCallback(async () => {
    if (status !== AuthStatus.Authenticated || !user) return

    setLoading(true)
    setError(null)

    try {
      const response = await notificationsApi.list(1, 20)

      setNotifications(response.data)
      setUnreadCount(response.unreadCount)
    } catch (error) {
      setError(error)
      throw error
    } finally {
      setLoading(false)
    }
  }, [status, user?.id])

  // Load notifications when the authenticated user changes.
  useEffect(() => {
    let active = true

    setNotifications([])
    setUnreadCount(0)
    setError(null)

    if (status !== AuthStatus.Authenticated || !user) {
      setLoading(false)
      return
    }

    setLoading(true)

    notificationsApi
      .list(1, 20)
      .then((response) => {
        if (!active) return

        setNotifications(response.data)
        setUnreadCount(response.unreadCount)
      })
      .catch((error: unknown) => {
        if (!active) return

        setError(error)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [status, user?.id])

  // Refresh notifications when the server announces a new notification.
  useEffect(() => {
    if (status !== AuthStatus.Authenticated || !user) return

    return subscribe((event) => {
      if (event.type !== 'notification.created') return

      void refresh().catch(() => {
        // The error is already stored by refresh().
      })
    })
  }, [status, user?.id, subscribe, refresh])

  const markRead = useCallback(
    async (id: string) => {
      await notificationsApi.markRead(id)

      setNotifications((current) =>
        current.map((notification) =>
          notification.id === id && notification.readAt === null
            ? { ...notification, readAt: new Date().toISOString() }
            : notification,
        ),
      )

      setUnreadCount((current) => {
        const notification = notifications.find((item) => item.id === id)

        return notification && notification.readAt === null
          ? Math.max(0, current - 1)
          : current
      })
    },
    [notifications],
  )

  const markAllRead = useCallback(async () => {
    await notificationsApi.markAllRead()

    const readAt = new Date().toISOString()

    setNotifications((current) =>
      current.map((notification) => ({
        ...notification,
        readAt: notification.readAt ?? readAt,
      })),
    )

    setUnreadCount(0)
  }, [])

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        error,
        refresh,
        markRead,
        markAllRead,
      }}
    >
      {children}
    </NotificationContext.Provider>
  )
}

export function useNotifications(): NotificationContextValue {
  const context = useContext(NotificationContext)

  if (!context) {
    throw new Error(
      'useNotifications must be used inside a NotificationProvider',
    )
  }

  return context
}
