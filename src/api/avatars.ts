import { api, ApiError } from './client'
import type { MediaContentType } from './shared'

const MAX_AVATAR_FILE_SIZE = 5 * 1024 * 1024

const ALLOWED_MEDIA_TYPES: MediaContentType[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]

export interface CreateAvatarUploadInput {
  filename: string
  contentType: MediaContentType
  size: number
}

interface AvatarApiResponse<T> {
  data: T
}

export interface AvatarUploadResponse {
  id: string
  uploadUrl: string
  method: 'PUT'
  headers: {
    'Content-Type': string
  }
  expiresAt: string
  expiresIn: number
}

export const avatarsApi = {
  async createUpload(input: CreateAvatarUploadInput) {
    const response = await api.post<AvatarApiResponse<AvatarUploadResponse>>(
      '/api/avatars/upload',
      input,
    )

    return response.data
  },

  async uploadFile(upload: AvatarUploadResponse, file: File) {
    const response = await fetch(upload.uploadUrl, {
      method: upload.method,
      headers: upload.headers,
      body: file,
      credentials: 'omit',
    })

    if (!response.ok) {
      const message = await response.text()
      throw new ApiError(message || 'Avatar upload failed', response.status)
    }
  },

  async complete(id: string) {
    const response = await api.post<
      AvatarApiResponse<{
        status: 'PENDING_APPROVAL'
        message: string
      }>
    >('/api/avatars/complete', { id })

    return response.data
  },

  async upload(file: File) {
    if (!ALLOWED_MEDIA_TYPES.includes(file.type as MediaContentType)) {
      throw new Error('Only JPEG, PNG, WebP and GIF images are supported.')
    }

    if (file.size <= 0 || file.size > MAX_AVATAR_FILE_SIZE) {
      throw new Error('Avatar must be between 1 byte and 5 MB.')
    }

    const upload = await this.createUpload({
      filename: file.name,
      contentType: file.type as MediaContentType,
      size: file.size,
    })

    let completed = false

    try {
      await this.uploadFile(upload, file)

      const result = await this.complete(upload.id)
      completed = true

      return result
    } catch (error) {
      if (!completed) {
        console.error('Avatar upload failed:', error)
      }

      throw error
    }
  },
}
