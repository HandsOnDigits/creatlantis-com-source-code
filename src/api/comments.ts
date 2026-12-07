import { api } from './client'
import type { ApiResponse } from './shared'

export interface CommentAuthor {
  id: number
  username: string
  name: string | null
  avatarUrl: string | null
}

export interface Comment {
  id: number
  author: CommentAuthor
  parentId: number | null
  content: string
  contentHtml: string
  isDeleted: boolean
  createdAt: string
  editedAt: string | null
  likeCount: number
  likedByMe: boolean
  replies: Comment[]
}

export interface CommentPagination {
  page: number
  limit: number
  total: number
  hasMore: boolean
}

export interface CommentListResponse {
  comments: Comment[]
  pagination: CommentPagination
}

export const commentsApi = {
  // GET /api/comments/posts/:id
  listPost(
    postId: number,
    page = 1,
    limit = 20,
    sort: 'newest' | 'oldest' = 'newest',
  ) {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
      sort,
    })

    return api.get<ApiResponse<CommentListResponse>>(
      `/api/comments/posts/${postId}?${params}`,
    )
  },

  // POST /api/comments/posts/:id
  createPost(postId: number, content: string, parentId?: number) {
    return api.post<
      ApiResponse<{
        id: number
        content: string
        contentHtml: string
        parentId: number | null
        createdAt: string
      }>
    >(`/api/comments/posts/${postId}`, {
      content,
      ...(parentId !== undefined ? { parentId } : {}),
    })
  },

  // GET /api/comments/profiles/:username
  listProfile(
    username: string,
    page = 1,
    limit = 20,
    sort: 'newest' | 'oldest' = 'newest',
  ) {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
      sort,
    })

    return api.get<ApiResponse<CommentListResponse>>(
      `/api/comments/profiles/${encodeURIComponent(username)}?${params}`,
    )
  },

  // POST /api/comments/profiles/:username
  createProfile(username: string, content: string, parentId?: number) {
    return api.post<
      ApiResponse<{
        id: number
        content: string
        contentHtml: string
        parentId: number | null
        createdAt: string
      }>
    >(`/api/comments/profiles/${encodeURIComponent(username)}`, {
      content,
      ...(parentId !== undefined ? { parentId } : {}),
    })
  },

  // PATCH /api/comments/:id
  update(id: number, content: string) {
    return api.patch<
      ApiResponse<{
        id: number
        content: string
        editedAt: string
        contentHtml: string
      }>
    >(`/api/comments/${id}`, { content })
  },

  // DELETE /api/comments/:id
  delete(id: number) {
    return api.delete<void>(`/api/comments/${id}`)
  },

  // PUT /api/comments/:id/like
  like(id: number) {
    return api.put<void>(`/api/comments/${id}/like`, {})
  },

  // DELETE /api/comments/:id/like
  unlike(id: number) {
    return api.delete<void>(`/api/comments/${id}/like`)
  },
}
