import { useEffect, useState, useRef } from 'react'

import { useDraggable } from '@dnd-kit/core'

import ProfileCssEditorPanel from '../ProfileCssEditorPanel'

interface DraggableCssEditorProps {
  customCss: string
  setCustomCss: React.Dispatch<React.SetStateAction<string>>
  loading: boolean
  position: { x: number; y: number }
  onPositionChange: React.Dispatch<
    React.SetStateAction<{ x: number; y: number }>
  >
}

function DraggableCssEditor({
  customCss,
  setCustomCss,
  loading,
  position,
  onPositionChange,
}: DraggableCssEditorProps) {
  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    id: 'profile-css-editor',
  })

  const [width, setWidth] = useState(640)
  const editorRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleWindowResize = () => {
      const editorLeft = editorRef.current?.getBoundingClientRect().left ?? 24
      const maxWidth = window.innerWidth - editorLeft - 24

      setWidth((currentWidth) =>
        Math.max(320, Math.min(currentWidth, maxWidth)),
      )

      requestAnimationFrame(keepEditorInViewport)
    }

    window.addEventListener('resize', handleWindowResize)
    handleWindowResize()

    return () => window.removeEventListener('resize', handleWindowResize)
  }, [position.x])

  const handleResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault()

    const startX = event.clientX
    const startWidth = width

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const nextWidth = startWidth + moveEvent.clientX - startX
      const editorLeft = editorRef.current?.getBoundingClientRect().left ?? 24
      const maxWidth = window.innerWidth - editorLeft - 24

      setWidth(Math.max(320, Math.min(nextWidth, maxWidth)))
      requestAnimationFrame(keepEditorInViewport)
    }

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
  }

  const keepEditorInViewport = () => {
    const editor = editorRef.current
    if (!editor) return

    const rect = editor.getBoundingClientRect()
    const margin = 12
    const minTop = 80

    const correctionX =
      rect.left < margin
        ? margin - rect.left
        : rect.right > window.innerWidth - margin
          ? window.innerWidth - margin - rect.right
          : 0

    const correctionY =
      rect.top < minTop
        ? minTop - rect.top
        : rect.bottom > window.innerHeight - margin
          ? window.innerHeight - margin - rect.bottom
          : 0

    if (correctionX !== 0 || correctionY !== 0) {
      onPositionChange((current) => ({
        x: current.x + correctionX,
        y: current.y + correctionY,
      }))
    }
  }

  return (
    <div
      ref={(node) => {
        setNodeRef(node)
        editorRef.current = node
      }}
      data-css-editor
      style={{
        width: `${width}px`,
        transform: `translate3d(
          ${position.x + (transform?.x ?? 0)}px,
          ${position.y + (transform?.y ?? 0)}px,
          0
        )`,
      }}
      className="bg-bg fixed top-20 left-6 z-50 max-h-[calc(100vh-6rem)] max-w-[calc(100vw-3rem)] min-w-[320px] overflow-auto rounded-lg border border-current/20 p-4 shadow-xl backdrop-blur"
    >
      <div
        {...listeners}
        {...attributes}
        className="mb-4 flex cursor-grab items-center justify-between border-b border-current/20 pb-2 active:cursor-grabbing"
      >
        <h2 className="font-bold">CSS Editor</h2>
        <span className="">Drag to move</span>
      </div>

      <ProfileCssEditorPanel
        customCss={customCss}
        setCustomCss={setCustomCss}
        loading={loading}
      />
      <div
        onPointerDown={handleResize}
        className="absolute right-1 bottom-1 h-5 w-5 cursor-ew-resize touch-none rounded-sm border-r-2 border-b-2 border-current/40 select-none"
      />
    </div>
  )
}

export default DraggableCssEditor
