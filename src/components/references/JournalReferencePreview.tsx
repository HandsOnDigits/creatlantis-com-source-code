import { useState } from 'react'

import RichContent from '../RichContent'

import { referencesApi, type JournalReference } from '../../api/references'
import { getApiUrl } from '../../api/client'
import type { Post, PostImage } from '../../api/posts'

function formatDate(value: string) {
  return new Date(value).toLocaleString()
}

function getImageUrl(image: PostImage): string | null {
  const url = image.variants[0]?.url ?? image.originalUrl

  if (!url) return null

  return url.startsWith('http') ? url : getApiUrl(url)
}

export default function JournalReferencePreview({
  reference,
}: {
  reference: JournalReference
}) {
  const [expanded, setExpanded] = useState(false)
  const [post, setPost] = useState<Post | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function loadPreview() {
    if (post || loading) return

    if (!reference.url) {
      setError('The journal reference URL is unavailable.')
      return
    }

    try {
      setLoading(true)
      setError(null)

      const pathname = new URL(reference.url, window.location.origin).pathname
      const segments = pathname.split('/').filter(Boolean)
      const token = segments[segments.length - 1]

      if (!token) {
        throw new Error('Invalid journal reference URL.')
      }

      const response = await referencesApi.getJournal(token)
      setPost(response.data)
    } catch (err) {
      console.error('Failed to load journal reference preview:', err)
      setError('Could not load the journal preview.')
    } finally {
      setLoading(false)
    }
  }

  function togglePreview() {
    const nextExpanded = !expanded
    setExpanded(nextExpanded)

    if (nextExpanded && !post && !loading) {
      void loadPreview()
    }
  }

  const images = post
    ? [...(post.thumbnail ? [post.thumbnail] : []), ...(post.images ?? [])]
    : []

  return (
    <div className="mt-4 border-t border-current/20 pt-3">
      <button
        type="button"
        onClick={togglePreview}
        className="edit"
        aria-expanded={expanded}
      >
        {expanded ? 'Hide preview' : 'Preview journal'}
      </button>

      {expanded && (
        <div className="mt-4 space-y-4">
          {loading && <p>Loading journal preview...</p>}

          {error && (
            <p className="error-feedback" role="alert">
              {error}
            </p>
          )}

          {post && (
            <article className="border-style bg-bg p-4">
              <h3 className="text-lg font-semibold">{post.title}</h3>

              <p className="mt-1 text-sm opacity-60">
                Created: {formatDate(post.createdAt)}
              </p>

              {post.contentWarningEnabled && (
                <div className="my-3 border border-current/20 p-3">
                  <p className="font-semibold">Content warning</p>
                  {post.contentWarningText && (
                    <p className="mt-1">{post.contentWarningText}</p>
                  )}
                </div>
              )}

              {images.length > 0 && (
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {images.map((image, index) => {
                    const imageUrl = getImageUrl(image)

                    if (!imageUrl) return null

                    return (
                      <img
                        key={`${image.id}-${index}`}
                        src={imageUrl}
                        alt={`Journal image ${index + 1}`}
                        loading="lazy"
                        className="max-h-64 w-full object-contain"
                      />
                    )
                  })}
                </div>
              )}

              {post.contentHtml && (
                <div className="mt-4">
                  <RichContent html={post.contentHtml} />
                </div>
              )}

              {!post.contentHtml && images.length === 0 && (
                <p className="mt-4 opacity-60">
                  This journal has no text or images.
                </p>
              )}
            </article>
          )}
        </div>
      )}
    </div>
  )
}
