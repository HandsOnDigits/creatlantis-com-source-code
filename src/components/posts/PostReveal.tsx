import { useState, type ReactNode } from 'react'
import RevealOverlay from './RevealOverlay'

interface PostRevealProps {
  contentWarningEnabled: boolean
  contentWarningText: string | null
  contentBlurEnabled: boolean
  children: ReactNode
}

function PostReveal({
  contentWarningEnabled,
  contentWarningText,
  contentBlurEnabled,
  children,
}: PostRevealProps) {
  const [revealed, setRevealed] = useState(false)

  const isBlurred = contentBlurEnabled && !revealed

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {contentWarningEnabled && contentWarningText && (
        <div className="bg-bg rounded border border-current/20 p-2">
          <strong>Content warning:</strong> {contentWarningText}
        </div>
      )}

      <RevealOverlay blurred={isBlurred} onReveal={() => setRevealed(true)}>
        {children}
      </RevealOverlay>
    </div>
  )
}

export default PostReveal
