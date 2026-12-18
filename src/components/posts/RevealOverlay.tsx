import type { ReactNode } from 'react'

interface RevealOverlayProps {
  blurred: boolean
  onReveal: () => void
  children: ReactNode
}

function RevealOverlay({ blurred, onReveal, children }: RevealOverlayProps) {
  return (
    <div className="relative size-full min-h-0 min-w-0">
      <div
        className={`h-full w-full ${blurred ? 'pointer-events-none blur-xl select-none' : ''}`}
        aria-hidden={blurred}
      >
        {children}
      </div>

      {blurred && (
        <div className="bg-background/50 absolute inset-0 flex items-center justify-center rounded">
          <button
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation()
              onReveal()
            }}
            className="edit h-15 w-30"
          >
            Reveal post
          </button>
        </div>
      )}
    </div>
  )
}

export default RevealOverlay
