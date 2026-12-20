import { api, ApiError } from './client'
import type { MediaContentType } from './shared'

const MAX_MEDIA_FILE_SIZE = 12 * 1024 * 1024

const ALLOWED_MEDIA_TYPES: MediaContentType[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]

export type MediaStatus =
  'PENDING_UPLOAD' | 'UPLOADED' | 'PROCESSING' | 'READY' | 'FAILED' | 'DELETING'

export type MediaUploadStage = 'UPLOADING' | 'COMPLETING' | MediaStatus

export interface CreateMediaUploadInput {
  filename: string
  contentType: MediaContentType
  size: number
  folderId?: string | null
}

export interface CreateMediaUploadResponse {
  id: string
  uploadUrl: string
  method: 'PUT'
  headers: {
    'Content-Type': MediaContentType
  }
  expiresIn: number
}

export interface CompleteMediaUploadResponse {
  id: string
  status: MediaStatus
}

export interface MediaVariant {
  format: 'WEBP'
  width: number
  height: number
  size: number
  url: string
  expiresIn: number | null
}

export interface MediaStatusResponse {
  id: string
  status: MediaStatus
  width: number | null
  height: number | null
  processingAttempts: number
  processingError: string | null
  processedAt: string | null
  variants: MediaVariant[]
}

export interface OriginalDownloadResponse {
  url: string
  expiresIn: number | null
}

interface MediaApiResponse<T> {
  data: T
}

export interface MediaLibraryItem {
  id: string
  originalFilename: string
  width: number | null
  height: number | null
  createdAt: string
  isPubliclyEligible: boolean
  variants: MediaVariant[]
}

export interface MediaLibraryResponse {
  data: MediaLibraryItem[]
  pagination: {
    page: number
    limit: number
    hasMore: boolean
  }
}

export const mediaApi = {
  // POST /api/media/uploads
  async createUpload(input: CreateMediaUploadInput) {
    const response = await api.post<
      MediaApiResponse<CreateMediaUploadResponse>
    >('/api/media/uploads', input)

    return response.data
  },

  // DELETE /api/media/uploads/:id
  async cancelUpload(id: string) {
    return api.delete<void>(`/api/media/uploads/${id}`)
  },

  // Upload the actual file directly to Backblaze B2.
  async uploadFile(
    upload: CreateMediaUploadResponse,
    file: File,
    signal?: AbortSignal,
  ) {
    const response = await fetch(upload.uploadUrl, {
      method: upload.method,
      headers: upload.headers,
      body: file,
      credentials: 'omit',
      signal,
    })

    if (!response.ok) {
      const message = await response.text()

      throw new ApiError(message || 'File upload failed', response.status)
    }
  },

  // GET /api/media/:id/status
  async getStatus(id: string) {
    const response = await api.get<MediaApiResponse<MediaStatusResponse>>(
      `/api/media/${id}/status`,
    )

    return response.data
  },

  // POST /api/media/:id/complete
  async complete(id: string) {
    const response = await api.post<
      MediaApiResponse<CompleteMediaUploadResponse>
    >(`/api/media/${id}/complete`)

    return response.data
  },

  // Poll until media processing and publication finish.
  async waitForProcessing(
    id: string,
    options: {
      interval?: number
      timeout?: number
      onStatusChange?: (status: MediaUploadStage) => void
    } = {},
  ): Promise<MediaStatusResponse> {
    const interval = options.interval ?? 1000
    const timeout = options.timeout ?? 120_000
    const startedAt = Date.now()

    let previousStatus: MediaStatus | null = null

    while (Date.now() - startedAt < timeout) {
      let media: MediaStatusResponse

      try {
        media = await this.getStatus(id)
      } catch (error) {
        // Publication may still be in progress. Retry temporary conflicts.
        if (error instanceof ApiError && error.status === 409) {
          await new Promise((resolve) => setTimeout(resolve, interval))
          continue
        }

        throw error
      }

      if (media.status !== previousStatus) {
        options.onStatusChange?.(media.status)
        previousStatus = media.status
      }

      if (media.status === 'READY') {
        return media
      }

      if (media.status === 'FAILED') {
        throw new Error(media.processingError ?? 'Image processing failed')
      }

      if (media.status === 'DELETING') {
        throw new Error('Media is being deleted')
      }

      await new Promise((resolve) => setTimeout(resolve, interval))
    }

    throw new Error('Image processing timed out')
  },

  // GET /api/media/:id/original
  async getOriginalDownloadUrl(id: string) {
    const response = await api.get<MediaApiResponse<OriginalDownloadResponse>>(
      `/api/media/${id}/original`,
    )

    return response.data
  },

  // Complete upload and optionally wait for image processing.
  async upload(
    file: File,
    options: {
      folderId?: string | null
      waitForProcessing?: boolean
      processingInterval?: number
      processingTimeout?: number
      onStatusChange?: (status: MediaUploadStage) => void
      signal?: AbortSignal
    } = {},
  ) {
    if (!ALLOWED_MEDIA_TYPES.includes(file.type as MediaContentType)) {
      throw new Error('Only JPEG, PNG and WebP images are supported')
    }

    if (file.size <= 0 || file.size > MAX_MEDIA_FILE_SIZE) {
      throw new Error('File must be between 1 byte and 12 MB')
    }

    const upload = await this.createUpload({
      filename: file.name,
      contentType: file.type as MediaContentType,
      size: file.size,
      folderId: options.folderId,
    })

    let completed = false

    try {
      options.onStatusChange?.('UPLOADING')

      await this.uploadFile(upload, file, options.signal)

      options.onStatusChange?.('COMPLETING')

      const result = await this.complete(upload.id)
      completed = true

      options.onStatusChange?.(result.status)

      if (!options.waitForProcessing) {
        return result
      }

      return await this.waitForProcessing(upload.id, {
        interval: options.processingInterval,
        timeout: options.processingTimeout,
        onStatusChange: options.onStatusChange,
      })
    } catch (error) {
      if (!completed) {
        try {
          await this.cancelUpload(upload.id)
        } catch (cleanupError) {
          console.error('Failed to cancel media upload:', cleanupError)
        }
      }

      throw error
    }
  },

  async list(params: { page?: number; limit?: number } = {}) {
    const query = new URLSearchParams()

    if (params.page !== undefined) query.set('page', String(params.page))
    if (params.limit !== undefined) query.set('limit', String(params.limit))

    const search = query.toString()

    return api.get<MediaLibraryResponse>(
      `/api/media${search ? `?${search}` : ''}`,
    )
  },

  async delete(id: string) {
    return api.delete<void>(`/api/media/${id}`)
  },
}
