import type { ReportReason } from '../../api'

export type ReportTargetType = 'USER' | 'POST' | 'COMMENT' | 'MEDIA'

export interface ReportDialogProps {
  targetType: ReportTargetType
  targetId: number | string
  onClose: () => void
  onSubmitted: () => void
}
