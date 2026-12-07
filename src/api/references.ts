import { api } from './client'
import type { ApiResponse } from './shared'

export interface CreateMediaReferenceResponse {
  id: string
  mediaId: string
  url: string
  expiresAt: string | null
  createdAt: string
}

export const referencesApi = {
  // POST /api/references/media/:mediaId
  create(mediaId: string) {
    return api.post<ApiResponse<CreateMediaReferenceResponse>>(
      `/api/references/media/${encodeURIComponent(mediaId)}`,
      { expiresIn: null },
    )
  },
}
