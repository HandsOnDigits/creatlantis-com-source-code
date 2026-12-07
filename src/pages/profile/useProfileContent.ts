import { useEffect, useState } from 'react'

import { postsApi, type Post } from '../../api/index'

export function useProfileContent(username: string | undefined) {
  const [contentPosts, setContentPosts] = useState<Post[]>([])
  const [contentLoading, setContentLoading] = useState(false)
  const [contentHasMore, setContentHasMore] = useState(false)
  const [contentPage, setContentPage] = useState(1)

  const [galleryPosts, setGalleryPosts] = useState<Post[]>([])
  const [galleryLoading, setGalleryLoading] = useState(false)
  const [galleryHasMore, setGalleryHasMore] = useState(false)
  const [galleryPage, setGalleryPage] = useState(1)

  const [journalPosts, setJournalPosts] = useState<Post[]>([])
  const [journalLoading, setJournalLoading] = useState(false)
  const [journalHasMore, setJournalHasMore] = useState(false)
  const [journalPage, setJournalPage] = useState(1)

  useEffect(() => {
    if (!username || !/^[a-zA-Z0-9_]+$/.test(username)) {
      return
    }

    let cancelled = false

    async function loadContent() {
      try {
        setContentLoading(true)

        const response = await postsApi.listByUsername(username!, 1, 12)

        if (!cancelled) {
          setContentPosts(response.data)
          setContentHasMore(response.pagination.hasMore)
          setContentPage(1)
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to load profile content:', err)
          setContentPosts([])
          setContentHasMore(false)
        }
      } finally {
        if (!cancelled) {
          setContentLoading(false)
        }
      }
    }

    loadContent()

    return () => {
      cancelled = true
    }
  }, [username])

  useEffect(() => {
    if (!username || !/^[a-zA-Z0-9_]+$/.test(username)) {
      return
    }

    let cancelled = false

    async function loadGallery() {
      try {
        setGalleryLoading(true)

        const response = await postsApi.listByUsername(
          username!,
          1,
          12,
          'IMAGE',
        )

        if (!cancelled) {
          setGalleryPosts(response.data)
          setGalleryHasMore(response.pagination.hasMore)
          setGalleryPage(1)
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to load profile gallery:', err)
          setGalleryPosts([])
          setGalleryHasMore(false)
        }
      } finally {
        if (!cancelled) {
          setGalleryLoading(false)
        }
      }
    }

    loadGallery()

    return () => {
      cancelled = true
    }
  }, [username])

  useEffect(() => {
    if (!username || !/^[a-zA-Z0-9_]+$/.test(username)) {
      return
    }

    let cancelled = false

    async function loadJournal() {
      try {
        setJournalLoading(true)

        const response = await postsApi.listByUsername(
          username!,
          1,
          12,
          'JOURNAL',
        )

        if (!cancelled) {
          setJournalPosts(response.data)
          setJournalHasMore(response.pagination.hasMore)
          setJournalPage(1)
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to load profile journal:', err)
          setJournalPosts([])
          setJournalHasMore(false)
        }
      } finally {
        if (!cancelled) {
          setJournalLoading(false)
        }
      }
    }

    loadJournal()

    return () => {
      cancelled = true
    }
  }, [username])

  async function loadMoreGallery() {
    if (!username || galleryLoading || !galleryHasMore) {
      return
    }

    const nextPage = galleryPage + 1

    try {
      setGalleryLoading(true)

      const response = await postsApi.listByUsername(username, nextPage, 12)

      setGalleryPosts((current) => [...current, ...response.data])
      setGalleryHasMore(response.pagination.hasMore)
      setGalleryPage(nextPage)
    } catch (err) {
      console.error('Failed to load more gallery posts:', err)
    } finally {
      setGalleryLoading(false)
    }
  }

  async function loadMoreJournal() {
    if (!username || journalLoading || !journalHasMore) {
      return
    }

    const nextPage = journalPage + 1

    try {
      setJournalLoading(true)

      const response = await postsApi.listByUsername(
        username,
        nextPage,
        12,
        'JOURNAL',
      )

      setJournalPosts((current) => [...current, ...response.data])
      setJournalHasMore(response.pagination.hasMore)
      setJournalPage(nextPage)
    } catch (err) {
      console.error('Failed to load more journal posts:', err)
    } finally {
      setJournalLoading(false)
    }
  }

  async function loadMoreContent() {
    if (!username || contentLoading || !contentHasMore) {
      return
    }

    const nextPage = contentPage + 1

    try {
      setContentLoading(true)

      const response = await postsApi.listByUsername(username, nextPage, 12)

      setContentPosts((current) => [...current, ...response.data])
      setContentHasMore(response.pagination.hasMore)
      setContentPage(nextPage)
    } catch (err) {
      console.error('Failed to load more content:', err)
    } finally {
      setContentLoading(false)
    }
  }

  function removeContentPost(postId: number) {
    setContentPosts((current) => current.filter((post) => post.id !== postId))
  }

  return {
    contentPosts,
    contentLoading,
    contentHasMore,
    galleryPosts,
    galleryLoading,
    galleryHasMore,
    journalPosts,
    journalLoading,
    journalHasMore,
    loadMoreGallery,
    loadMoreJournal,
    loadMoreContent,
    removeContentPost,
  }
}
