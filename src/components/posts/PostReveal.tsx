import { useState, type ReactNode } from 'react'

import {
  TRIGGER_WARNING_CATEGORY_LABELS,
  type TriggerWarningCategory,
} from '../../api/index'
import { useContentPreferences } from '../ContentPreferencesContext'

import RevealOverlay from './RevealOverlay'

interface PostRevealProps {
  contentWarningEnabled: boolean
  contentWarningText: string | null
  contentBlurEnabled: boolean
  triggerWarningCategories: TriggerWarningCategory[]
  children: ReactNode
}

function PostReveal({
  contentWarningEnabled,
  contentWarningText,
  contentBlurEnabled,
  triggerWarningCategories,
  children,
}: PostRevealProps) {
  const [revealed, setRevealed] = useState(false)
  const { disabledTriggerWarningCategories } = useContentPreferences()

  const visibleCategories = triggerWarningCategories.filter(
    (category) => !disabledTriggerWarningCategories.includes(category),
  )

  // Untagged posts retain their existing manual blur behavior.
  // Tagged posts only blur when at least one category is enabled for the viewer.
  const categoryAllowsBlur =
    triggerWarningCategories.length === 0 || visibleCategories.length > 0

  const isBlurred = contentBlurEnabled && categoryAllowsBlur && !revealed

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {contentWarningEnabled && contentWarningText && (
        <div className="bg-bg rounded border border-current/20 p-2">
          <strong>Content warning:</strong> {contentWarningText}
        </div>
      )}

      {visibleCategories.length > 0 && (
        <div className="bg-bg rounded border border-current/20 p-2">
          <strong>Trigger warnings:</strong>{' '}
          {visibleCategories
            .map((category) => TRIGGER_WARNING_CATEGORY_LABELS[category])
            .join(', ')}
        </div>
      )}

      <RevealOverlay blurred={isBlurred} onReveal={() => setRevealed(true)}>
        {children}
      </RevealOverlay>
    </div>
  )
}

export default PostReveal
