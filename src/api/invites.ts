import { api } from './client'
import type { ApiResponse } from './shared'

export interface CreateInviteKeyResponse {
  inviteKey: string
  expiresAt: string | null
}

export const invitesApi = {
  // POST /api/invites
  create(expiresInDays: number | null = null) {
    return api.post<ApiResponse<CreateInviteKeyResponse>>('/api/invites', {
      expiresInDays,
    })
  },
}
