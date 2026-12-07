import { useEffect, useState } from 'react'

import {
  postsApi,
  type PostFeedback,
} from '../../api/index'

interface UsePostFeedbackOptions {
  postId: number | undefined
  userId: number | undefined
}

export function usePostFeedback({
  postId,
  userId,
}: UsePostFeedbackOptions) {
  const [feedback, setFeedback] = useState<PostFeedback | null>(null)
  const [feedbackLoading, setFeedbackLoading] = useState(false)
  const [feedbackError, setFeedbackError] = useState<string | null>(null)
  const [ratingSaving, setRatingSaving] = useState(false)
  const [favoriteSaving, setFavoriteSaving] = useState(false)

  // Load post feedback and record a unique view.
  useEffect(() => {
    let cancelled = false

    async function loadFeedback() {
      if (!postId) {
        setFeedback(null)
        return
      }

      try {
        setFeedbackLoading(true)
        setFeedbackError(null)

        // Record the view before loading counts.
        try {
          await postsApi.recordView(postId)
        } catch (err) {
          console.error('Failed to record post view:', err)
        }

        const response = await postsApi.getFeedback(postId)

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
  }, [postId, userId])

  async function refreshFeedback() {
    if (!postId) return

    const response = await postsApi.getFeedback(postId)
    setFeedback(response.data)
  }

  async function handleRate(rating: number) {
    if (!postId || ratingSaving) return

    try {
      setRatingSaving(true)
      setFeedbackError(null)

      await postsApi.rate(postId, rating)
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
    if (!postId || ratingSaving) return

    try {
      setRatingSaving(true)
      setFeedbackError(null)

      await postsApi.removeRating(postId)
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
    if (!postId || !feedback || favoriteSaving) return

    try {
      setFavoriteSaving(true)
      setFeedbackError(null)

      if (feedback.isFavorited) {
        await postsApi.removeFavorite(postId)
      } else {
        await postsApi.addFavorite(postId)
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

  return {
    feedback,
    feedbackLoading,
    feedbackError,
    ratingSaving,
    favoriteSaving,
    handleRate,
    handleRemoveRating,
    handleToggleFavorite,
  }
}
