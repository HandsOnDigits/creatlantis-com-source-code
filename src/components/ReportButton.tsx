import { useState } from 'react'

import ReportDialog from './reports/ReportDialog'
import type { ReportTargetType } from './reports/report.types'

import reportIcon from '../assets/images/icons/reportIcon.webp'

interface ReportButtonProps {
  targetType: ReportTargetType
  targetId: number | string
  disabled?: boolean
  className?: string
}

function ReportButton({
  targetType,
  targetId,
  disabled = false,
  className = 'w-fit mr-2',
}: ReportButtonProps) {
  const [dialogOpen, setDialogOpen] = useState(false)
  const [reported, setReported] = useState(false)

  return (
    <>
      <button
        type="button"
        disabled={disabled || reported}
        onClick={() => setDialogOpen(true)}
        className={className}
        title={reported ? 'Reported' : 'Report'}
        aria-label={reported ? 'Reported' : 'Report'}
      >
        {reported ? (
          'Reported'
        ) : (
          <img
            src={reportIcon}
            alt=""
            className="feedback-icon size-10 hover:opacity-50"
          />
        )}
      </button>

      {dialogOpen && (
        <ReportDialog
          targetType={targetType}
          targetId={targetId}
          onClose={() => setDialogOpen(false)}
          onSubmitted={() => setReported(true)}
        />
      )}
    </>
  )
}

export default ReportButton
