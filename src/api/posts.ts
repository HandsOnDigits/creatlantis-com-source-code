import { api } from './client'
import type { ApiResponse } from './shared'
import type { TriggerWarningCategory } from './profiles'

export type PostType = 'IMAGE' | 'JOURNAL' | 'MODEL'

export interface PostImageVariant {
  format: 'WEBP' | 'AVIF'
  width: number
  height: number
  url: string
}

export interface PostImage {
  id: string
  width: number | null
  height: number | null
  isPubliclyEligible: boolean
  originalUrl: string | null
  variants: PostImageVariant[]
}

export interface PostAuthor {
  id: number
  username: string
  name: string | null
  avatarUrl: string | null
}

export interface PostListResponse {
  data: Post[]
  pagination: {
    page: number
    limit: number
    hasMore: boolean
  }
}

export interface Post {
  id: number
  publicId: string
  type: PostType
  title: string
  tags?: {
    id: string
    name: string
  }[]
  content: string | null
  contentWarningEnabled: boolean
  contentWarningText: string | null
  contentBlurEnabled: boolean
  triggerWarningCategories: TriggerWarningCategory[]
  contentHtml?: string
  createdAt: string
  authorId: number
  author?: PostAuthor | null
  images?: PostImage[]
  thumbnail?: PostImage | null
  thumbnailReferenceId?: string | null
  showTitleOnThumbnail: boolean
}

export interface PostFeedback {
  averageRating: number | null
  ratingCount: number
  favoriteCount: number
  viewCount: number
  userRating: number | null
  isFavorited: boolean
}

export interface CreatePostInput {
  type?: PostType
  title: string
  tags?: string[]
  content?: string | null
  contentWarningEnabled?: boolean
  contentWarningText?: string | null
  contentBlurEnabled?: boolean
  triggerWarningCategories?: TriggerWarningCategory[]
  mediaIds?: string[]
  thumbnailMediaId?: string | null
  thumbnailReferenceId?: string | null
  showTitleOnThumbnail?: boolean
  categoryIds?: number[]
  folderId?: string | null
}

export interface UpdatePostInput {
  title?: string
  content?: string | null
  contentWarningEnabled?: boolean
  contentWarningText?: string | null
  contentBlurEnabled?: boolean
  triggerWarningCategories?: TriggerWarningCategory[]
  tags?: string[]
  folderId?: string | null
  thumbnailMediaId?: string | null
  thumbnailReferenceId?: string | null
  showTitleOnThumbnail?: boolean
  categoryIds?: number[]
}

export interface EditablePost extends Post {
  publicationStatus: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED'
  thumbnailMediaId: string | null
  thumbnailReferenceId: string | null
  categories: {
    id: number
    name: string
  }[]
}

export const postsApi = {
  // GET /api/posts
  list(
    page = 1,
    limit = 10,
    categoryId?: number,
    sort: 'newest' | 'oldest' | 'alphabetical' = 'newest',
    search?: string,
    tag?: string,
  ) {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
      sort,
    })

    if (categoryId !== undefined) {
      params.set('categoryId', String(categoryId))
    }

    if (search?.trim()) {
      params.set('search', search.trim())
    }

    if (tag?.trim()) {
      params.set('tags', tag.trim())
    }

    return api.get<PostListResponse>(`/api/posts?${params}`, {
      authenticated: false,
    })
  },

  // GET /api/posts/:publicId
  getByPublicId(publicId: string) {
    return api.get<ApiResponse<Post>>(`/api/posts/${publicId}`, {
      authenticated: false,
    })
  },

  // GET /api/posts/mine/pending
  listMyPending(page = 1, limit = 10) {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    })

    return api.get<PostListResponse>(`/api/posts/mine/pending?${params}`)
  },

  // GET /api/posts/:publicId/edit
  getForEdit(publicId: string) {
    return api.get<ApiResponse<EditablePost>>(`/api/posts/${publicId}/edit`)
  },

  // PATCH /api/posts/:id
  update(id: number, input: UpdatePostInput) {
    return api.patch<ApiResponse<EditablePost>>(`/api/posts/${id}`, input)
  },

  // POST /api/posts
  create(input: CreatePostInput) {
    return api.post<ApiResponse<Post>>('/api/posts', input)
  },

  listByUsername(
    username: string,
    page = 1,
    limit = 12,
    type?: 'IMAGE' | 'JOURNAL' | 'MODEL',
    search?: string,
  ) {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    })

    if (type) {
      params.set('type', type)
    }

    if (search?.trim()) {
      params.set('search', search.trim())
    }

    return api.get<PostListResponse>(
      `/api/posts/user/${encodeURIComponent(username)}?${params}`,
      { authenticated: false },
    )
  },

  // GET /api/posts/:id/feedback
  getFeedback(id: number) {
    return api.get<ApiResponse<PostFeedback>>(`/api/posts/${id}/feedback`)
  },

  // PUT /api/posts/:id/rating
  rate(id: number, rating: number) {
    return api.put<
      ApiResponse<{
        postId: number
        userId: number
        rating: number
        createdAt: string
        updatedAt: string
      }>
    >(`/api/posts/${id}/rating`, { rating })
  },

  // DELETE /api/posts/:id/rating
  removeRating(id: number) {
    return api.delete<void>(`/api/posts/${id}/rating`)
  },

  // PUT /api/posts/:id/favorite
  addFavorite(id: number) {
    return api.put<void>(`/api/posts/${id}/favorite`, {})
  },

  // DELETE /api/posts/:id/favorite
  removeFavorite(id: number) {
    return api.delete<void>(`/api/posts/${id}/favorite`)
  },

  // POST /api/posts/:id/view
  recordView(id: number) {
    return api.post<ApiResponse<{ counted: boolean }>>(`/api/posts/${id}/view`)
  },

  // DELETE /api/posts/:publicId
  delete(publicId: string) {
    return api.delete<void>(`/api/posts/${encodeURIComponent(publicId)}`)
  },
}
