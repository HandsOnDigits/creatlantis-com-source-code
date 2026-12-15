import { useEffect, useRef, useState } from 'react'
import type {
  PointerEvent as ReactPointerEvent,
  WheelEvent as ReactWheelEvent,
} from 'react'

const MIN_ZOOM = 1
const MAX_ZOOM = 8

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

export function usePostImageViewer() {
  const [selectedImage, setSelectedImage] = useState<{
    src: string
    alt: string
  } | null>(null)

  const [zoom, setZoom] = useState(MIN_ZOOM)
  const [offset, setOffset] = useState({ x: 0, y: 0 })

  const [showZoomIndicator, setShowZoomIndicator] = useState(false)

  // Pointer tracking for dragging and pinch zoom
  const pointers = useRef(new Map<number, { x: number; y: number }>())

  const dragStart = useRef({
    x: 0,
    y: 0,
    offsetX: 0,
    offsetY: 0,
  })

  const pinchStart = useRef({
    distance: 0,
    zoom: 1,
  })

  // Reset viewer
  function closeViewer() {
    setSelectedImage(null)
    setZoom(MIN_ZOOM)
    setOffset({ x: 0, y: 0 })
    pointers.current.clear()
  }

  // Open viewer
  function openViewer(src: string, alt: string) {
    setZoom(MIN_ZOOM)
    setOffset({ x: 0, y: 0 })
    pointers.current.clear()

    setSelectedImage({ src, alt })
  }

  // Prevent background scrolling and handle Escape
  useEffect(() => {
    if (!selectedImage) return

    const previousOverflow = document.body.style.overflow

    document.body.style.overflow = 'hidden'

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        closeViewer()
      }

      if (event.key === '+' || event.key === '=') {
        setZoom((current) => clamp(current + 0.5, MIN_ZOOM, MAX_ZOOM))
      }

      if (event.key === '-') {
        setZoom((current) => clamp(current - 0.5, MIN_ZOOM, MAX_ZOOM))
      }

      if (event.key === '0') {
        setZoom(MIN_ZOOM)
        setOffset({ x: 0, y: 0 })
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [selectedImage])

  // Show zoom percentage while zooming
  useEffect(() => {
    if (!selectedImage) {
      setShowZoomIndicator(false)
      return
    }

    setShowZoomIndicator(true)

    const timeout = window.setTimeout(() => {
      setShowZoomIndicator(false)
    }, 1000)

    return () => window.clearTimeout(timeout)
  }, [zoom, selectedImage])

  // Zoom controls
  function changeZoom(amount: number) {
    setZoom((current) => clamp(current + amount, MIN_ZOOM, MAX_ZOOM))
  }

  function resetZoom() {
    setZoom(MIN_ZOOM)
    setOffset({ x: 0, y: 0 })
  }

  // Calculate distance between two touch pointers
  function getPointerDistance() {
    const points = Array.from(pointers.current.values())

    if (points.length < 2) return 0

    const dx = points[0].x - points[1].x
    const dy = points[0].y - points[1].y

    return Math.sqrt(dx * dx + dy * dy)
  }

  // Pointer down: start dragging or pinching
  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId)

    pointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    })

    if (pointers.current.size === 2) {
      pinchStart.current = {
        distance: getPointerDistance(),
        zoom,
      }
    } else if (zoom > 1) {
      dragStart.current = {
        x: event.clientX,
        y: event.clientY,
        offsetX: offset.x,
        offsetY: offset.y,
      }
    }
  }

  // Pointer move: drag or pinch zoom
  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return

    pointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    })

    if (pointers.current.size >= 2) {
      const distance = getPointerDistance()
      const start = pinchStart.current

      if (start.distance > 0) {
        setZoom(
          clamp(start.zoom * (distance / start.distance), MIN_ZOOM, MAX_ZOOM),
        )
      }

      return
    }

    if (zoom > 1) {
      setOffset({
        x: dragStart.current.offsetX + event.clientX - dragStart.current.x,
        y: dragStart.current.offsetY + event.clientY - dragStart.current.y,
      })
    }
  }

  // Pointer up: finish gesture
  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId)

    if (pointers.current.size === 1) {
      const remaining = Array.from(pointers.current.values())[0]

      dragStart.current = {
        x: remaining.x,
        y: remaining.y,
        offsetX: offset.x,
        offsetY: offset.y,
      }
    }
  }

  // Mouse wheel zoom
  function handleWheel(event: ReactWheelEvent<HTMLDivElement>) {
    event.preventDefault()

    const amount = event.deltaY < 0 ? 0.25 : -0.25

    changeZoom(amount)
  }

  // Double click / double tap zoom
  function handleDoubleClick() {
    if (zoom > 1) {
      resetZoom()
    } else {
      setZoom(2.5)
    }
  }

  return {
    selectedImage,
    zoom,
    showZoomIndicator,
    offset,
    pointers,
    minZoom: MIN_ZOOM,
    maxZoom: MAX_ZOOM,
    openViewer,
    closeViewer,
    changeZoom,
    resetZoom,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handleWheel,
    handleDoubleClick,
  }
}
