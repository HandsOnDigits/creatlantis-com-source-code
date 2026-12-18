import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { useAuth } from '../components/AuthContext'

import { ProfileIcon } from '../components/ProfileIcon'
import { HorizontalHR } from '../components/HRLines'
import StarStatistics from '../components/StarStatistics'
import ReportButton from '../components/ReportButton'
import RichContent from '../components/RichContent'
import RevealOverlay from '../components/posts/RevealOverlay'

import {
  postsApi,
  referencesApi,
  type Post as PostData,
  type PostImageVariant,
} from '../api/index'

import { Image, Journal } from '../components/PostElements'
import PostComments from './PostComments'

import NumberDisplay from '../components/NumberDisplay'
import Favorite from '../components/Favorite'
import { usePostFeedback } from './post/usePostFeedback'
import { usePostImageViewer } from './post/usePostImageViewer'
import { useContentPreferences } from '../components/ContentPreferencesContext'

import { TRIGGER_WARNING_CATEGORY_LABELS } from '../api/index'

// Images
import viewIcon from '../assets/images/icons/viewIcon.webp'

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
  const { id, token } = useParams<{ id: string; token: string }>()
  const { user } = useAuth()
  const { disabledTriggerWarningCategories } = useContentPreferences()

  const [post, setPost] = useState<PostData | null>(null)
  const [contentRevealed, setContentRevealed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Load post or journal reference
  useEffect(() => {
    let cancelled = false

    async function loadPost() {
      if (!token && (!id || !/^[A-Za-z0-9_-]{8}$/.test(id))) {
        setError('Invalid post ID.')
        setLoading(false)
        return
      }

      try {
        setLoading(true)
        setError(null)

        const response = token
          ? await referencesApi.getJournal(token)
          : await postsApi.getByPublicId(id!)

        if (!cancelled) {
          setPost(response.data)
          setContentRevealed(false)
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
  }, [id, token])

  const {
    feedback,
    feedbackLoading,
    feedbackError,
    ratingSaving,
    favoriteSaving,
    handleRate,
    handleRemoveRating,
    handleToggleFavorite,
  } = usePostFeedback({
    postId: post?.id,
    userId: user?.id,
  })
  const {
    selectedImage,
    zoom,
    showZoomIndicator,
    offset,
    pointers,
    minZoom,
    maxZoom,
    openViewer,
    closeViewer,
    changeZoom,
    resetZoom,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handleWheel,
    handleDoubleClick,
  } = usePostImageViewer()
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

  const visibleTriggerWarningCategories =
    post?.triggerWarningCategories.filter(
      (category) => !disabledTriggerWarningCategories.includes(category),
    ) ?? []

  const categoryAllowsBlur =
    !post ||
    post.triggerWarningCategories.length === 0 ||
    visibleTriggerWarningCategories.length > 0

  return (
    <>
      <main className="flex min-h-screen flex-col p-6">
        {/* Back Navigation */}
        <Link
          to="/"
          className="mb-6 inline-block transition-opacity hover:opacity-60"
        >
          &larr; Back to collection
        </Link>

        {/* Post Header */}
        <header>
          <h1 className="big-text font-bold">{post.title}</h1>

          {user?.id === post.authorId && (
            <Link
              to={`/posts/${post.publicId}/edit`}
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
              <div className="bg-bg">
                <ProfileIcon name={name} image={post.author.avatarUrl} />
              </div>
            </Link>
          )}
        </header>

        {/* Post Content */}
        <section>
          {post.contentWarningEnabled && post.contentWarningText && (
            <div
              role="note"
              className="mb-4 rounded-lg border border-current/20 p-4"
            >
              <p className="font-semibold">Content warning</p>
              <p>{post.contentWarningText}</p>
            </div>
          )}

          {visibleTriggerWarningCategories.length > 0 && (
            <div
              role="note"
              className="mb-4 rounded-lg border border-current/20 p-4"
            >
              <p className="font-semibold">Trigger warnings</p>
              <p>
                {visibleTriggerWarningCategories
                  .map((category) => TRIGGER_WARNING_CATEGORY_LABELS[category])
                  .join(', ')}
              </p>
            </div>
          )}

          <RevealOverlay
            blurred={
              post.contentBlurEnabled && categoryAllowsBlur && !contentRevealed
            }
            onReveal={() => setContentRevealed(true)}
          >
            {post.type === 'IMAGE' && (
              <div className="flex w-full flex-col items-center gap-4">
                {(post.images ?? []).map((media) => {
                  const largest = getLargestImage(media.variants)
                  const viewerUrl = media.originalUrl ?? largest?.url

                  return (
                    <Image
                      key={media.id}
                      variants={media.variants}
                      originalUrl={media.originalUrl}
                      width={media.width}
                      height={media.height}
                      alt={post.title}
                      useOriginal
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

            {post.type === 'JOURNAL' && (
              <div className="flex w-full flex-col gap-4">
                {post.thumbnail && (
                  <Image
                    variants={post.thumbnail.variants}
                    originalUrl={post.thumbnail.originalUrl}
                    width={post.thumbnail.width}
                    height={post.thumbnail.height}
                    alt={`${post.title ?? 'Journal'} thumbnail`}
                    className="absolute top-0 right-0 -z-1 object-cover"
                  />
                )}

                {post.content && (
                  <Journal contentHtml={post.contentHtml ?? ''} />
                )}
              </div>
            )}

            {post.type === 'MODEL' && <p>Model posts are not available yet.</p>}
          </RevealOverlay>

          {/* Metadata */}
          <div className="bg-background-blend flex flex-col items-center pb-4">
            <HorizontalHR />

            {/* Description */}
            {post.content && post.type !== 'JOURNAL' && (
              <div>
                <RichContent html={post.contentHtml ?? ''} />
              </div>
            )}

            <HorizontalHR />

            {/* Post Feedback */}
            {feedbackLoading && !feedback ? (
              <p className="text-sm opacity-60">Loading feedback...</p>
            ) : feedback ? (
              <div className="flex items-center justify-center">
                {/* Rating */}
                <div className="flex flex-col items-center gap-2">
                  {user ? (
                    <StarStatistics
                      averageRating={feedback.averageRating}
                      ratingCount={feedback.ratingCount}
                      userRating={feedback.userRating}
                      interactive
                      disabled={ratingSaving}
                      onRate={handleRate}
                    />
                  ) : (
                    <>
                      <StarStatistics
                        averageRating={feedback.averageRating}
                        ratingCount={feedback.ratingCount}
                      />
                      <span className="text-sm opacity-60">
                        Log in to rate this post.
                      </span>
                    </>
                  )}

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
                    <span className="edit text-sm">Saving...</span>
                  )}
                </div>

                {/* Favorite */}
                <Favorite
                  isFavorited={feedback.isFavorited}
                  favoriteCount={feedback.favoriteCount}
                  isAuthenticated={!!user}
                  disabled={favoriteSaving}
                  onToggle={handleToggleFavorite}
                />

                {/* View statistics */}
                <div className="flex flex-col items-center">
                  <img src={viewIcon} className="feedback-icon" />
                  <span>
                    <NumberDisplay value={feedback.viewCount} />{' '}
                    {feedback.viewCount === 1 ? 'view' : 'views'}
                  </span>
                </div>

                {user && user.id !== post.authorId && (
                  <ReportButton
                    targetType="POST"
                    targetId={post.id}
                    className="ml-4 w-fit"
                  />
                )}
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

        <PostComments postId={post.id} authorId={post.authorId} />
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
                disabled={zoom <= minZoom}
                aria-label="Zoom out"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-xl transition-colors hover:bg-white/20 disabled:opacity-30"
              >
                -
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
                disabled={zoom >= maxZoom}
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
                X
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

          {/* Floating zoom indicator */}
          <div
            className={`pointer-events-none absolute bottom-14 left-1/2 z-30 -translate-x-1/2 rounded-full bg-black/70 px-4 py-2 text-sm font-semibold text-white shadow-lg transition-opacity duration-300 ${
              showZoomIndicator ? 'opacity-100' : 'opacity-0'
            }`}
            aria-live="off"
          >
            {Math.round(zoom * 100)}%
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
