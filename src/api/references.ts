import { api, getAccessToken, getApiUrl } from './client'
import type { ApiResponse } from './shared'
import type { Post } from './posts'

export interface CreateMediaReferenceResponse {
  id: string
  mediaId: string
  url: string
  expiresAt: string | null
  createdAt: string
}

export interface MediaReference {
  id: string
  mediaId: string
  variantId: string
  filename: string
  url: string | null
  expiresAt: string | null
  revokedAt: string | null
  createdAt: string
}

export interface CreateMediaDownloadReferenceResponse {
  id: string
  mediaId: string
  url: string
  expiresAt: string | null
  createdAt: string
}

export interface MediaDownloadReference {
  id: string
  mediaId: string
  expiresAt: string | null
  revokedAt: string | null
  createdAt: string
}

export interface ResolveMediaReferenceResponse {
  id: string
  mediaId: string
  url: string
}

export interface CreateJournalReferenceResponse {
  id: string
  postId: number
  url: string
  expiresAt: string | null
  createdAt: string
}

export interface JournalReference {
  id: string
  postId: number
  title: string
  url: string | null
  expiresAt: string | null
  revokedAt: string | null
  createdAt: string
}

export interface ResolveJournalReferenceResponse {
  id: string
  postId: number
  url: string
}

export interface FolderImageReference {
  id: string
  mediaId: string
  variantId: string
  filename: string
  url: string | null
  expiresAt: string | null
  revokedAt: string | null
  createdAt: string
}

export interface FolderDownloadReference {
  id: string
  mediaId: string
  filename: string
  url: string | null
  expiresAt: string | null
  revokedAt: string | null
  createdAt: string
}

export interface FolderJournalReference {
  id: string
  postId: number
  title: string
  url: string | null
  expiresAt: string | null
  revokedAt: string | null
  createdAt: string
}

export interface FolderReferences {
  images: FolderImageReference[]
  downloads: FolderDownloadReference[]
  journals: FolderJournalReference[]
}

export type ResolveReferenceResponse =
  ResolveMediaReferenceResponse | ResolveJournalReferenceResponse

export type MediaReferenceExpiry = '1h' | '24h' | '7d' | null

export const referencesApi = {
  // POST /api/references/media/:mediaId
  create(mediaId: string) {
    return api.post<ApiResponse<CreateMediaReferenceResponse>>(
      `/api/references/media/${encodeURIComponent(mediaId)}`,
      { expiresIn: null },
    )
  },

  // GET /api/references
  list() {
    return api.get<ApiResponse<MediaReference[]>>('/api/references')
  },

  // POST /api/references/:id/revoke
  revoke(referenceId: string) {
    return api.post<ApiResponse<{ id: string; revoked: boolean }>>(
      `/api/references/${encodeURIComponent(referenceId)}/revoke`,
    )
  },

  // DELETE /api/references/:id
  delete(referenceId: string) {
    return api.delete<ApiResponse<{ id: string; deleted: boolean }>>(
      `/api/references/${encodeURIComponent(referenceId)}`,
    )
  },

  // DELETE /api/references/:id/content
  deleteMediaContent(referenceId: string) {
    return api.delete<ApiResponse<{ mediaId: string; deleted: boolean }>>(
      `/api/references/${encodeURIComponent(referenceId)}/content`,
    )
  },

  // POST /api/references/downloads/media/:mediaId
  createDownload(mediaId: string, expiresIn: MediaReferenceExpiry = null) {
    return api.post<ApiResponse<CreateMediaDownloadReferenceResponse>>(
      `/api/references/downloads/media/${encodeURIComponent(mediaId)}`,
      { expiresIn },
    )
  },

  // GET /api/references/downloads
  listDownloads() {
    return api.get<ApiResponse<MediaDownloadReference[]>>(
      '/api/references/downloads',
    )
  },

  // GET /api/references/downloads/:id/url
  getDownloadUrl(referenceId: string) {
    return api.get<ApiResponse<{ url: string }>>(
      `/api/references/downloads/${encodeURIComponent(referenceId)}/url`,
    )
  },

  // POST /api/references/downloads/:id/revoke
  revokeDownload(referenceId: string) {
    return api.post<ApiResponse<{ id: string; revoked: boolean }>>(
      `/api/references/downloads/${encodeURIComponent(referenceId)}/revoke`,
    )
  },

  // DELETE /api/references/downloads/:id
  deleteDownload(referenceId: string) {
    return api.delete<ApiResponse<{ id: string; deleted: boolean }>>(
      `/api/references/downloads/${encodeURIComponent(referenceId)}`,
    )
  },

  // DELETE /api/references/downloads/:id/content
  deleteDownloadContent(referenceId: string) {
    return api.delete<ApiResponse<{ mediaId: string; deleted: boolean }>>(
      `/api/references/downloads/${encodeURIComponent(referenceId)}/content`,
    )
  },

  // POST /api/references/journals/:postId
  createJournal(postId: number, expiresIn: MediaReferenceExpiry = null) {
    return api.post<ApiResponse<CreateJournalReferenceResponse>>(
      `/api/references/journals/${encodeURIComponent(String(postId))}`,
      { expiresIn },
    )
  },

  // GET /api/references/journals
  listJournals() {
    return api.get<ApiResponse<JournalReference[]>>('/api/references/journals')
  },

  // POST /api/references/journals/:id/revoke
  revokeJournal(referenceId: string) {
    return api.post<ApiResponse<{ id: string; revoked: boolean }>>(
      `/api/references/journals/${encodeURIComponent(referenceId)}/revoke`,
    )
  },

  // DELETE /api/references/journals/:id
  deleteJournal(referenceId: string) {
    return api.delete<ApiResponse<{ id: string; deleted: boolean }>>(
      `/api/references/journals/${encodeURIComponent(referenceId)}`,
    )
  },

  // DELETE /api/references/journals/:id/content
  deleteJournalContent(referenceId: string) {
    return api.delete<ApiResponse<{ postId: number; deleted: boolean }>>(
      `/api/references/journals/${encodeURIComponent(referenceId)}/content`,
    )
  },

  // POST /api/references/resolve
  resolve(url: string) {
    return api.post<ApiResponse<ResolveReferenceResponse>>(
      '/api/references/resolve',
      { url },
    )
  },

  // GET /api/references/:id/preview
  async preview(referenceId: string): Promise<Blob> {
    const response = await fetch(
      getApiUrl(`/api/references/${encodeURIComponent(referenceId)}/preview`),
      {
        method: 'GET',
        headers: {
          Accept: 'image/webp',
          ...(getAccessToken()
            ? { Authorization: `Bearer ${getAccessToken()}` }
            : {}),
        },
        credentials: 'include',
      },
    )

    if (!response.ok) {
      throw new Error('Could not load reference preview.')
    }

    return response.blob()
  },

  // GET /api/references/downloads/:id/preview
  async previewDownload(referenceId: string): Promise<Blob> {
    const response = await fetch(
      getApiUrl(
        `/api/references/downloads/${encodeURIComponent(referenceId)}/preview`,
      ),
      {
        method: 'GET',
        headers: {
          Accept: 'image/*',
          ...(getAccessToken()
            ? { Authorization: `Bearer ${getAccessToken()}` }
            : {}),
        },
        credentials: 'include',
      },
    )

    if (!response.ok) {
      const body = await response.text()

      console.error('Original preview request failed:', {
        referenceId,
        status: response.status,
        statusText: response.statusText,
        body,
      })

      throw new Error('Could not load original media preview.')
    }

    return response.blob()
  },

  getJournal(token: string) {
    return api.get<ApiResponse<Post>>(
      `/api/references/journal/${encodeURIComponent(token)}`,
      { authenticated: false },
    )
  },
}
