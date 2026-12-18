import { useState, type ReactNode } from 'react'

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
        <div className="rounded border border-current/20 p-2 text-sm">
          <strong>Content warning:</strong> {contentWarningText}
        </div>
      )}

      <div className="relative min-w-0">
        <div
          className={isBlurred ? 'pointer-events-none blur-xl select-none' : ''}
          aria-hidden={isBlurred}
        >
          {children}
        </div>

        {isBlurred && (
          <div className="bg-background/50 absolute inset-0 flex items-center justify-center rounded">
            <button
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation()
                setRevealed(true)
              }}
              className="bg-primary text-primary-foreground rounded-lg px-4 py-2 font-semibold shadow"
            >
              Reveal post
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export default PostReveal
