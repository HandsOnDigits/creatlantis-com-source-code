import { useState } from 'react'
import { useNotifications } from '../components/NotificationContext'

import NavTabs, { type NavTab } from '../components/NavTabs'

import { HorizontalHR } from '../components/HRLines'

type NotificationFilter = 'ALL' | 'UNREAD' | 'READ'

function Notifications() {
  const { notifications, unreadCount, loading, error, markRead, markAllRead } =
    useNotifications()

  const [activeTab, setActiveTab] = useState<NotificationFilter>('ALL')
  const [actionError, setActionError] = useState<string | null>(null)
  const [markingAll, setMarkingAll] = useState(false)
  const [markingId, setMarkingId] = useState<string | null>(null)

  const tabs: NavTab<NotificationFilter>[] = [
    { id: 'ALL', label: 'All' },
    { id: 'UNREAD', label: 'Unread' },
    { id: 'READ', label: 'Read' },
  ]

  const filteredNotifications = notifications.filter((notification) => {
    if (activeTab === 'UNREAD') return notification.readAt === null
    if (activeTab === 'READ') return notification.readAt !== null
    return true
  })

  async function handleMarkRead(id: string) {
    try {
      setMarkingId(id)
      setActionError(null)
      await markRead(id)
    } catch (err) {
      console.error('Failed to mark notification as read:', err)
      setActionError('Unable to mark this notification as read.')
    } finally {
      setMarkingId(null)
    }
  }

  async function handleMarkAllRead() {
    try {
      setMarkingAll(true)
      setActionError(null)
      await markAllRead()
    } catch (err) {
      console.error('Failed to mark notifications as read:', err)
      setActionError('Unable to mark all notifications as read.')
    } finally {
      setMarkingAll(false)
    }
  }

  return (
    <main className="flex flex-col p-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="extra-big-text">Notifications</h1>

        <button
          type="button"
          onClick={handleMarkAllRead}
          disabled={unreadCount === 0 || markingAll}
          className="submit disabled:cursor-not-allowed disabled:opacity-50"
        >
          {markingAll ? 'Marking...' : 'Mark all as read'}
        </button>
      </div>

      <HorizontalHR />

      <NavTabs<NotificationFilter>
        tabs={tabs}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Filter notifications"
      />

      <div className="light-to-dark-gradient"></div>

      {Boolean(error) && (
        <p role="alert" className="p-3">
          Unable to load notifications.
        </p>
      )}

      {actionError && (
        <p role="alert" className="p-3">
          {actionError}
        </p>
      )}

      {loading && (
        <p className="p-4 text-sm opacity-60">Loading notifications...</p>
      )}

      {!loading && filteredNotifications.length === 0 && (
        <p className="p-4 text-sm opacity-60">
          {notifications.length === 0
            ? 'You have no notifications yet.'
            : `No ${activeTab.toLowerCase()} notifications.`}
        </p>
      )}

      <ol className="bg-background-blend flex flex-col">
        {filteredNotifications.map((notification) => {
          const unread = notification.readAt === null

          return (
            <li
              key={notification.id}
              className={`border-hr-line flex flex-col gap-2 border-b p-4 ${
                unread ? 'bg-background-blend' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {unread && (
                      <span
                        aria-label="Unread"
                        className="h-2 w-2 shrink-0 rounded-full bg-blue-600"
                      />
                    )}

                    <h2 className="font-semibold">{notification.title}</h2>
                  </div>

                  {notification.actor && (
                    <p className="text-sm opacity-70">
                      {notification.actor.name || notification.actor.username}
                    </p>
                  )}

                  {notification.message && (
                    <p className="mt-1 wrap-break-word whitespace-pre-wrap">
                      {notification.message}
                    </p>
                  )}

                  <time
                    className="mt-2 block text-xs opacity-50"
                    dateTime={notification.createdAt}
                  >
                    {new Date(notification.createdAt).toLocaleString()}
                  </time>
                </div>

                {unread && (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(notification.id)}
                    disabled={markingId === notification.id}
                    className="edit"
                  >
                    {markingId === notification.id
                      ? 'Marking...'
                      : 'Mark as read'}
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </main>
  )
}

export default Notifications
