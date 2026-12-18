import type { ReactNode } from 'react'
import { useDraggable } from '@dnd-kit/core'

interface DraggablePostProps {
  postId: number
  children: ReactNode
  className?: string
  disabled?: boolean
}

function DraggablePost({
  postId,
  children,
  className,
  disabled = false,
}: DraggablePostProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `post:${postId}`,
    data: { postId },
    disabled,
  })

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={className}
      style={{
        opacity: isDragging ? 0.35 : 1,
        touchAction: 'pan-y',
      }}
    >
      {children}
    </div>
  )
}

export default DraggablePost
