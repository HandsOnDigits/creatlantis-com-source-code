import { api } from './client'
import type { ApiResponse } from './shared'

export interface User {
  id: number
  email: string
  username: string
  name: string | null
  nameIsPublic: boolean
  birthDate: string | null
  birthDateIsPublic: boolean
  avatarUrl: string | null
  gender: string | null
  genderIsPublic: boolean
  createdAt: string
}

export interface UserDirectoryEntry {
  id: number
  username: string
  name?: string
  tagline: string | null
  createdAt: string
  avatarUrl: string | null
}

export interface UpdateUserInput {
  email?: string
  username?: string
  name?: string
  nameIsPublic?: boolean
  birthDate?: string | null
  gender?: string | null
  genderIsPublic?: boolean
  birthDateIsPublic?: boolean
}

export const usersApi = {
  // GET /api/users
  list() {
    return api.get<ApiResponse<User[]>>('/api/users')
  },

  // GET /api/users/:id
  get(id: number) {
    return api.get<ApiResponse<User>>(`/api/users/${id}`)
  },

  // PATCH /api/users/:id
  update(id: number, data: UpdateUserInput) {
    return api.patch<ApiResponse<User>>(`/api/users/${id}`, data)
  },

  // DELETE /api/users/:id
  delete(id: number) {
    return api.delete<void>(`/api/users/${id}`)
  },

  // POST /api/users/:id/follow
  follow(id: number) {
    return api.post<ApiResponse<{ following: boolean }>>(
      `/api/users/${id}/follow`,
    )
  },

  // DELETE /api/users/:id/follow
  unfollow(id: number) {
    return api.delete<ApiResponse<{ following: boolean }>>(
      `/api/users/${id}/follow`,
    )
  },

  // GET /api/users/:id/follow
  getFollowStatus(id: number) {
    return api.get<ApiResponse<{ following: boolean }>>(
      `/api/users/${id}/follow`,
    )
  },

  // GET /api/users/:id/follow-counts
  getFollowCounts(id: number) {
    return api.get<
      ApiResponse<{
        followersCount: number
        followingCount: number
      }>
    >(`/api/users/${id}/follow-counts`, {
      authenticated: false,
    })
  },

  // POST /api/users/:id/block
  block(id: number) {
    return api.post<ApiResponse<{ blocked: boolean }>>(`/api/users/${id}/block`)
  },

  // DELETE /api/users/:id/block
  unblock(id: number) {
    return api.delete<ApiResponse<{ blocked: boolean }>>(
      `/api/users/${id}/block`,
    )
  },

  // GET /api/users/:id/block
  getBlockStatus(id: number) {
    return api.get<
      ApiResponse<{
        blocked: boolean
        blockedBy: boolean
      }>
    >(`/api/users/${id}/block`)
  },

  directory(
    page = 1,
    limit = 24,
    sort: 'newest' | 'oldest' | 'alphabetical' = 'newest',
    search?: string,
  ) {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
      sort,
    })

    if (search) {
      params.set('search', search)
    }

    return api.get<
      ApiResponse<UserDirectoryEntry[]> & {
        pagination: {
          page: number
          limit: number
          hasMore: boolean
        }
      }
    >(`/api/users/directory?${params}`, {
      authenticated: false,
    })
  },
}
