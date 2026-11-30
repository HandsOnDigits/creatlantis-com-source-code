import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Link, useParams } from 'react-router-dom'

import { useAuth } from '../AuthContext'

import { HorizontalHR, ProfileIcon } from '../Utilites'

import {
  postsApi,
  type Post as PostData,
  type PostImageVariant,
  type PostFeedback,
} from '../api'

import { Image, Journal } from '../PostElements'

const MIN_ZOOM = 1
const MAX_ZOOM = 8

// Images
import fiveStarsIcon from '../assets/images/5-stars.webp'
import faveIcon from '../assets/images/icons/faveIcon.webp'
import viewIcon from '../assets/images/icons/viewIcon.webp'

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function getLargestImage(variants: PostImageVariant[]) {
  const largest = [...variants].sort((a, b) => b.width - a.width)

  if (largest.length === 0) return null

  const maxWidth = largest[0].width

  return (
    largest.find(
      (variant) => variant.width === maxWidth && variant.format === 'AVIF',
    ) ??
    largest.find(
      (variant) => variant.width === maxWidth && variant.format === 'WEBP',
    ) ??
    largest[0]
  )
}

function Post() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()

  const [post, setPost] = useState<PostData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [feedback, setFeedback] = useState<PostFeedback | null>(null)
  const [feedbackLoading, setFeedbackLoading] = useState(false)
  const [feedbackError, setFeedbackError] = useState<string | null>(null)
  const [ratingSaving, setRatingSaving] = useState(false)
  const [favoriteSaving, setFavoriteSaving] = useState(false)
  const [hoverRating, setHoverRating] = useState<number | null>(null)

  // Image viewer state
  const [selectedImage, setSelectedImage] = useState<{
    src: string
    alt: string
  } | null>(null)

  const [zoom, setZoom] = useState(MIN_ZOOM)
  const [offset, setOffset] = useState({ x: 0, y: 0 })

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

  // Load post
  useEffect(() => {
    let cancelled = false

    async function loadPost() {
      if (!id || !/^[1-9]\d*$/.test(id)) {
        setError('Invalid post ID.')
        setLoading(false)
        return
      }

      try {
        setLoading(true)
        setError(null)

        const response = await postsApi.get(Number(id))

        if (!cancelled) {
          setPost(response.data)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load post.')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadPost()

    return () => {
      cancelled = true
    }
  }, [id])

  // Load post feedback and record a unique view.
  useEffect(() => {
    let cancelled = false

    async function loadFeedback() {
      if (!post?.id) {
        setFeedback(null)
        return
      }

      try {
        setFeedbackLoading(true)
        setFeedbackError(null)

        // Record the view before loading counts.
        try {
          await postsApi.recordView(post.id)
        } catch (err) {
          console.error('Failed to record post view:', err)
        }

        const response = await postsApi.getFeedback(post.id)

        if (!cancelled) {
          setFeedback(response.data)
        }
      } catch (err) {
        if (!cancelled) {
          setFeedbackError(
            err instanceof Error
              ? err.message
              : 'Failed to load post feedback.',
          )
        }
      } finally {
        if (!cancelled) {
          setFeedbackLoading(false)
        }
      }
    }

    void loadFeedback()

    return () => {
      cancelled = true
    }
  }, [post?.id, user?.id])

  async function refreshFeedback() {
    if (!post) return

    const response = await postsApi.getFeedback(post.id)
    setFeedback(response.data)
  }

  async function handleRate(rating: number) {
    if (!post || ratingSaving) return

    try {
      setRatingSaving(true)
      setFeedbackError(null)

      await postsApi.rate(post.id, rating)
      await refreshFeedback()
    } catch (err) {
      setFeedbackError(
        err instanceof Error ? err.message : 'Failed to save rating.',
      )
    } finally {
      setRatingSaving(false)
    }
  }

  async function handleRemoveRating() {
    if (!post || ratingSaving) return

    try {
      setRatingSaving(true)
      setFeedbackError(null)

      await postsApi.removeRating(post.id)
      await refreshFeedback()
    } catch (err) {
      setFeedbackError(
        err instanceof Error ? err.message : 'Failed to remove rating.',
      )
    } finally {
      setRatingSaving(false)
    }
  }

  async function handleToggleFavorite() {
    if (!post || !feedback || favoriteSaving) return

    try {
      setFavoriteSaving(true)
      setFeedbackError(null)

      if (feedback.isFavorited) {
        await postsApi.removeFavorite(post.id)
      } else {
        await postsApi.addFavorite(post.id)
      }

      await refreshFeedback()
    } catch (err) {
      setFeedbackError(
        err instanceof Error ? err.message : 'Failed to update favorite.',
      )
    } finally {
      setFavoriteSaving(false)
    }
  }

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
  function handleWheel(event: React.WheelEvent<HTMLDivElement>) {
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

  if (loading) {
    return <div className="p-8">Loading post...</div>
  }

  if (error || !post) {
    return (
      <main className="mx-auto max-w-4xl p-8">
        <p className="error-feedback">{error ?? 'Post not found.'}</p>

        <Link to="/" className="mt-4 inline-block underline">
          Back to collection
        </Link>
      </main>
    )
  }

  let name = post.author
    ? (post.author.name ?? post.author.username)
    : 'Unknown author'

  return (
    <>
      <main className="flex min-h-screen flex-col p-6">
        {/* Back Navigation */}
        <Link
          to="/"
          className="mb-6 inline-block transition-opacity hover:opacity-60"
        >
          ← Back to collection
        </Link>

        {/* Post Header */}
        <header>
          <h1 className="big-text font-bold">{post.title}</h1>

          {user?.id === post.authorId && (
            <Link
              to={`/posts/${post.id}/edit`}
              className="mt-3 inline-block underline transition-opacity hover:opacity-60"
            >
              <button className="edit">Edit post</button>
            </Link>
          )}

          <div className="mt-3 flex flex-wrap gap-3 text-sm opacity-60">
            {post.author && <span>By {name}</span>}

            <span>{new Date(post.createdAt).toLocaleDateString()}</span>
          </div>

          <HorizontalHR />

          {post.author && (
            <Link
              to={'/profile/' + post.author.username}
              className="mt-4 inline-block underline"
            >
              <ProfileIcon name={name} image={post.author.avatarUrl} />
            </Link>
          )}
        </header>

        {/* Post Content */}
        <section>
          {post.type === 'IMAGE' && (
            <div className="flex w-full flex-col items-center gap-4">
              {(post.images ?? []).map((media) => {
                const largest = getLargestImage(media.variants)
                const viewerUrl = largest?.url ?? media.originalUrl

                return (
                  <Image
                    key={media.id}
                    variants={media.variants}
                    originalUrl={media.originalUrl}
                    width={media.width}
                    height={media.height}
                    alt={post.title}
                    onClick={
                      viewerUrl
                        ? () => openViewer(viewerUrl, post.title)
                        : undefined
                    }
                  />
                )
              })}
            </div>
          )}

          {post.type === 'JOURNAL' && post.content && (
            <Journal contentHtml={post.contentHtml ?? ''} />
          )}

          {/* Metadata */}
          <div className="bg-background-blend flex flex-col items-center pb-4">
            <HorizontalHR />

            {post.content && post.type !== 'JOURNAL' && (
              <div
                className="mb-8 leading-relaxed"
                dangerouslySetInnerHTML={{ __html: post.contentHtml ?? '' }}
              />
            )}

            {post.type === 'MODEL' && <p>Model posts are not available yet.</p>}

            <HorizontalHR />

            {/* Post Feedback */}
            {feedbackLoading && !feedback ? (
              <p className="text-sm opacity-60">Loading feedback...</p>
            ) : feedback ? (
              <div className="flex justify-center">
                {/* Rating */}
                <div className="flex flex-col items-center gap-2">
                  {user ? (
                    <div
                      className="bg-background-blend relative h-12 w-60"
                      onMouseLeave={() => setHoverRating(null)}
                    >
                      {/* Base stars */}
                      <img
                        src={fiveStarsIcon}
                        className="feedback-icon absolute inset-0 h-full w-full object-contain"
                      />

                      {/* Rating overlay */}
                      {(() => {
                        const displayedRating =
                          hoverRating ??
                          feedback.userRating ??
                          feedback.averageRating ??
                          0

                        return (
                          <div
                            className="absolute inset-y-0 left-0 overflow-hidden"
                            style={{ width: `${(displayedRating / 5) * 100}%` }}
                          >
                            <img
                              src={fiveStarsIcon}
                              className="feedback-icon h-12 w-60 max-w-none object-contain"
                              style={{
                                filter:
                                  'brightness(0) saturate(100%) invert(75%) sepia(75%) saturate(600%) hue-rotate(0deg)',
                              }}
                            />
                          </div>
                        )
                      })()}

                      {/* Clickable stars */}
                      <div className="absolute inset-0 flex">
                        {[1, 2, 3, 4, 5].map((value) => (
                          <button
                            key={value}
                            type="button"
                            onMouseEnter={() => setHoverRating(value)}
                            onFocus={() => setHoverRating(value)}
                            onBlur={() => setHoverRating(null)}
                            onClick={() => handleRate(value)}
                            disabled={ratingSaving}
                            aria-label={`Rate ${value} out of 5 stars`}
                            aria-pressed={feedback.userRating === value}
                            className="h-full flex-1 disabled:cursor-not-allowed"
                          />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <span className="text-sm opacity-60">
                      Log in to rate this post.
                    </span>
                  )}

                  {/* Star statics */}
                  <span>
                    <var>
                      {feedback.averageRating === null
                        ? '—'
                        : feedback.averageRating.toFixed(1)}{' '}
                      / 5
                    </var>{' '}
                    of <var>{feedback.ratingCount}</var>{' '}
                    {feedback.ratingCount === 1 ? 'rating' : 'ratings'}
                  </span>

                  {user && feedback.userRating !== null && (
                    <button
                      type="button"
                      onClick={handleRemoveRating}
                      disabled={ratingSaving}
                      className="edit text-sm"
                    >
                      Remove rating
                    </button>
                  )}

                  {ratingSaving && (
                    <span className="edit ml-4 text-sm">Saving...</span>
                  )}
                </div>

                {/* Favorite */}
                <div className="flex flex-col items-center gap-2">
                  {user ? (
                    <button
                      type="button"
                      onClick={handleToggleFavorite}
                      disabled={favoriteSaving}
                      aria-pressed={feedback.isFavorited}
                      className="transition-opacity hover:opacity-70 disabled:opacity-40"
                    >
                      <img
                        src={faveIcon}
                        className={`feedback-icon h-12 w-12 object-contain ${feedback.isFavorited ? '' : 'opacity-50'}`}
                        title={
                          feedback.isFavorited
                            ? ' Remove from favorites'
                            : ' Add to favorites'
                        }
                      />
                    </button>
                  ) : (
                    <span className="text-sm opacity-60">
                      Log in to add this post to your favorites.
                    </span>
                  )}

                  {/* Fave statics */}
                  <span>
                    <var>{feedback.favoriteCount}</var>{' '}
                    {feedback.favoriteCount === 1 ? 'favorite' : 'favorites'}
                  </span>
                </div>

                {/* View statistics */}
                <div className="flex flex-col items-center">
                  <img src={viewIcon} className="feedback-icon" />
                  <span>
                    <var>{feedback.viewCount}</var>{' '}
                    {feedback.viewCount === 1 ? 'view' : 'views'}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-sm opacity-60">
                {feedbackError ?? 'Feedback is currently unavailable.'}
              </p>
            )}

            {feedbackError && feedback && (
              <p className="error-feedback text-sm">{feedbackError}</p>
            )}

            <HorizontalHR />

            {/* Tags */}
            {post.tags && post.tags.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {post.tags.map((tag) => (
                  <Link
                    key={tag.id}
                    to={`/?tag=${encodeURIComponent(tag.name)}`}
                    className="border-style bg-background-blend px-3 py-1"
                  >
                    #{tag.name}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Fullscreen Image Viewer */}
      {selectedImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Image zoom viewer"
          className="fixed inset-0 z-9999 flex flex-col bg-black"
        >
          {/* Toolbar */}
          <div className="absolute top-0 right-0 left-0 z-20 flex items-center justify-between gap-3 bg-linear-to-b from-black/80 to-transparent p-4 text-white">
            <span className="max-w-[40%] truncate text-sm opacity-80">
              {selectedImage.alt}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => changeZoom(-0.5)}
                disabled={zoom <= MIN_ZOOM}
                aria-label="Zoom out"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-xl transition-colors hover:bg-white/20 disabled:opacity-30"
              >
                −
              </button>

              <button
                type="button"
                onClick={resetZoom}
                aria-label="Reset zoom"
                className="min-w-16 rounded-full bg-white/10 px-3 py-2 text-sm transition-colors hover:bg-white/20"
              >
                {Math.round(zoom * 100)}%
              </button>

              <button
                type="button"
                onClick={() => changeZoom(0.5)}
                disabled={zoom >= MAX_ZOOM}
                aria-label="Zoom in"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-xl transition-colors hover:bg-white/20 disabled:opacity-30"
              >
                +
              </button>

              <button
                type="button"
                onClick={closeViewer}
                aria-label="Close image viewer"
                className="ml-2 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-2xl transition-colors hover:bg-white/20"
              >
                ×
              </button>
            </div>
          </div>

          {/* Image Interaction Area */}
          <div
            className="flex h-full w-full touch-none items-center justify-center overflow-hidden select-none"
            style={{
              cursor: zoom > 1 ? 'grab' : 'zoom-in',
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            onDoubleClick={handleDoubleClick}
          >
            <img
              src={selectedImage.src}
              alt={selectedImage.alt}
              draggable={false}
              loading="eager"
              decoding="async"
              className="max-h-full max-w-full object-contain"
              style={{
                transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
                transformOrigin: 'center center',
                transition:
                  pointers.current.size > 0
                    ? 'none'
                    : 'transform 150ms ease-out',
                pointerEvents: 'none',
                willChange: 'transform',
              }}
            />
          </div>

          {/* Instructions */}
          <div className="pointer-events-none absolute right-0 bottom-5 left-0 text-center text-xs text-white/50">
            Scroll or pinch to zoom · Drag to move · Double-click to toggle zoom
            · ESC to close
          </div>
        </div>
      )}
    </>
  )
}

export default Post
