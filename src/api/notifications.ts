import { api, apiRequest } from './client'

export type NotificationType =
  | 'FOLLOW'
  | 'FRIEND_REQUEST'
  | 'POST_LIKE'
  | 'POST_COMMENT'
  | 'PROFILE_COMMENT'
  | 'POST_MENTION'
  | 'COMMENT_REPLY'
  | 'POST_APPROVED'
  | 'POST_REJECTED'
  | 'AVATAR_APPROVED'
  | 'AVATAR_REJECTED'
  | 'PRIVATE_MESSAGE'
  | 'CHAT_ROOM_INVITATION'
  | 'CHAT_ROOM_MENTION'
  | 'REPORT_RESOLVED'
  | 'REPORT_DISMISSED'
  | 'SYSTEM'

export interface NotificationActor {
  id: number
  username: string
  name: string | null
}

export interface Notification {
  id: string
  type: NotificationType
  title: string
  message: string | null
  data: unknown
  readAt: string | null
  createdAt: string
  actor: NotificationActor | null
}

export interface NotificationsListResponse {
  data: Notification[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
    hasMore: boolean
  }
  unreadCount: number
}

export interface NotificationPreferencesResponse {
  data: Array<{
    type: NotificationType
    enabled: boolean
  }>
}

export interface NotificationPreferenceInput {
  type: NotificationType
  enabled: boolean
}

export const notificationsApi = {
  // GET /api/notifications
  list(page = 1, limit = 20) {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    })

    return api.get<NotificationsListResponse>(`/api/notifications?${params}`)
  },

  // GET /api/notifications/unread-count
  getUnreadCount() {
    return api.get<{ count: number }>('/api/notifications/unread-count')
  },

  // PATCH /api/notifications/:id/read
  markRead(id: string) {
    return api.patch<{ success: boolean }>(
      `/api/notifications/${encodeURIComponent(id)}/read`,
      {},
    )
  },

  // PATCH /api/notifications/read-all
  markAllRead() {
    return api.patch<{
      success: boolean
      updatedCount: number
    }>('/api/notifications/read-all', {})
  },

  // GET /api/notifications/preferences
  getPreferences() {
    return api.get<NotificationPreferencesResponse>(
      '/api/notifications/preferences',
    )
  },

  // PATCH /api/notifications/preferences
  updatePreferences(preferences: NotificationPreferenceInput[]) {
    return api.patch<NotificationPreferencesResponse>(
      '/api/notifications/preferences',
      { preferences },
    )
  },

  // GET /api/notifications/push/vapid-public-key
  getPushVapidPublicKey() {
    return api.get<{ publicKey: string }>(
      '/api/notifications/push/vapid-public-key',
    )
  },

  // POST /api/notifications/push/subscribe
  subscribeToPush(subscription: PushSubscriptionJSON) {
    return api.post<{ success: boolean }>(
      '/api/notifications/push/subscribe',
      subscription,
    )
  },

  // DELETE /api/notifications/push/subscribe
  unsubscribeFromPush(endpoint: string) {
    return apiRequest<{ success: boolean; deleted: boolean }>(
      '/api/notifications/push/subscribe',
      {
        method: 'DELETE',
        body: JSON.stringify({ endpoint }),
      },
    )
  },
}
