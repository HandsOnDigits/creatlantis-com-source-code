import { api } from './client'
import type { ApiResponse } from './shared'

export type ReportReason =
  | 'SPAM'
  | 'HARASSMENT'
  | 'HATE_SPEECH'
  | 'INAPPROPRIATE_CONTENT'
  | 'VIOLENCE'
  | 'IMPERSONATION'
  | 'COPYRIGHT'
  | 'OTHER'

export const reportsApi = {
  // POST /api/reports
  create(input: {
    targetType: 'USER' | 'POST' | 'COMMENT' | 'MEDIA'
    targetId: number | string
    reason: ReportReason
    description?: string | null
  }) {
    return api.post<
      ApiResponse<{
        id: string
        status: 'PENDING'
      }>
    >('/api/reports', {
      ...input,
      targetId: String(input.targetId),
    })
  },
}
