import { api } from './client'
import type { FolderReferences } from './references'
import type { ApiResponse } from './shared'
import type { PostImage } from './posts'
import type { MediaVariant } from './media'
import type { TriggerWarningCategory } from './profiles'

export type FolderVisibility = 'PRIVATE' | 'PUBLIC'

export interface Folder {
  id: string
  parentId: string | null
  name: string
  description: string | null
  visibility: FolderVisibility
  sortOrder: number
  thumbnail: PostImage | null
  thumbnailMediaId: string | null
  thumbnailReferenceId: string | null
  thumbnailPostId: number | null
  thumbnailIsPost?: boolean
  thumbnailJournalHtml?: string | null
  thumbnailContentWarningEnabled?: boolean
  thumbnailContentWarningText?: string | null
  thumbnailContentBlurEnabled?: boolean
  thumbnailTriggerWarningCategories?: TriggerWarningCategory[]
  systemType: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateFolderInput {
  name: string
  description?: string | null
  parentId?: string | null
  visibility?: FolderVisibility
}

export interface UpdateFolderInput {
  name?: string
  description?: string | null
  visibility?: FolderVisibility
  thumbnailMediaId?: string | null
  thumbnailReferenceId?: string | null
  thumbnailPostId?: number | null
}

export interface FolderPost {
  id: number
  publicId: string
  type: 'IMAGE' | 'JOURNAL' | 'MODEL'
  title: string | null
  content: string | null
  contentWarningEnabled: boolean
  contentWarningText: string | null
  contentBlurEnabled: boolean
  triggerWarningCategories: TriggerWarningCategory[]
  publicationStatus: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED'
  rejectionReason: string | null
  createdAt: string
  updatedAt: string
  contentHtml: string
  images: PostImage[]
  thumbnail?: PostImage | null
}

export interface FolderMedia {
  id: string
  originalFilename: string
  width: number | null
  height: number | null
  isPubliclyEligible: boolean
  createdAt: string
  variants: MediaVariant[]
}

export interface FolderContents {
  folder: Folder
  posts: FolderPost[]
  media: FolderMedia[]
  images?: PostImage[]
  references?: FolderReferences
}

export interface FolderContentsPagination {
  posts: {
    page: number
    limit: number
    hasMore: boolean
  }
  media: {
    page: number
    limit: number
    hasMore: boolean
  }
}

export const foldersApi = {
  // GET /api/folders
  list() {
    return api.get<ApiResponse<Folder[]>>('/api/folders')
  },

  // GET /api/folders/:id/contents
  getContents(
    id: string,
    params?: {
      postsPage?: number
      mediaPage?: number
      limit?: number
      includeAttachedMedia?: boolean
    },
  ) {
    const query = new URLSearchParams()

    if (params?.postsPage !== undefined) {
      query.set('postsPage', String(params.postsPage))
    }

    if (params?.mediaPage !== undefined) {
      query.set('mediaPage', String(params.mediaPage))
    }

    if (params?.limit !== undefined) {
      query.set('limit', String(params.limit))
    }

    if (params?.includeAttachedMedia !== undefined) {
      query.set('includeAttachedMedia', String(params.includeAttachedMedia))
    }

    const search = query.toString()

    return api.get<{
      data: FolderContents
      pagination: FolderContentsPagination
    }>(
      `/api/folders/${encodeURIComponent(id)}/contents${search ? `?${search}` : ''}`,
    )
  },

  // DELETE /api/folders/private-references/journals/:id
  deletePrivateReferenceJournal(postId: number) {
    return api.delete<ApiResponse<{ postId: number; deleted: boolean }>>(
      `/api/folders/private-references/journals/${postId}`,
    )
  },

  // DELETE /api/folders/private-references/images/:id
  deletePrivateReferenceImage(postId: number) {
    return api.delete<ApiResponse<{ postId: number; deleted: boolean }>>(
      `/api/folders/private-references/images/${postId}`,
    )
  },

  // DELETE /api/folders/private-references/media/:id
  deletePrivateReferenceMedia(mediaId: string) {
    return api.delete<ApiResponse<{ mediaId: string; deleted: boolean }>>(
      `/api/folders/private-references/media/${encodeURIComponent(mediaId)}`,
    )
  },

  // POST /api/folders
  create(input: CreateFolderInput) {
    return api.post<ApiResponse<Folder>>('/api/folders', input)
  },

  // PATCH /api/folders/:id
  update(id: string, input: UpdateFolderInput) {
    return api.patch<ApiResponse<Folder>>(
      `/api/folders/${encodeURIComponent(id)}`,
      input,
    )
  },

  // PATCH /api/folders/:id/move
  move(id: string, parentId: string | null) {
    return api.patch<ApiResponse<Folder>>(
      `/api/folders/${encodeURIComponent(id)}/move`,
      { parentId },
    )
  },

  // DELETE /api/folders/:id
  delete(id: string) {
    return api.delete<{ success: boolean }>(
      `/api/folders/${encodeURIComponent(id)}`,
    )
  },
}
