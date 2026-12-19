import { useEffect, useMemo, useState } from 'react'

import {
  foldersApi,
  profilesApi,
  type Folder,
  type FolderContents,
  type FolderContentsPagination,
} from '../../api/index'

import { HorizontalHR } from '../HRLines'

import PublicProfileFolderCards from './PublicProfileFolderCards'
import PublicProfileFolderContents from './PublicProfileFolderContents'

interface PublicProfileFoldersProps {
  username: string
  ownerMode?: boolean
}

function PublicProfileFolders({
  username,
  ownerMode = false,
}: PublicProfileFoldersProps) {
  const [folders, setFolders] = useState<Folder[]>([])
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null)
  const [contents, setContents] = useState<FolderContents | null>(null)
  const [revealedPostIds, setRevealedPostIds] = useState<Set<number>>(
    () => new Set(),
  )
  const [pagination, setPagination] = useState<FolderContentsPagination | null>(
    null,
  )
  const [loadingFolders, setLoadingFolders] = useState(true)
  const [loadingContents, setLoadingContents] = useState(false)
  const [loadingMore, setLoadingMore] = useState<'posts' | 'media' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [deletingJournalId, setDeletingJournalId] = useState<number | null>(
    null,
  )
  const [deletingMediaId, setDeletingMediaId] = useState<string | null>(null)
  const [deletingImagePostId, setDeletingImagePostId] = useState<number | null>(
    null,
  )

  const folderTree = useMemo(() => {
    const childrenByParent = new Map<string | null, Folder[]>()

    for (const folder of folders) {
      const siblings = childrenByParent.get(folder.parentId) ?? []
      siblings.push(folder)
      childrenByParent.set(folder.parentId, siblings)
    }

    for (const siblings of childrenByParent.values()) {
      siblings.sort(
        (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name),
      )
    }

    return childrenByParent
  }, [folders])

  const selectedFolder = folders.find(
    (folder) => folder.id === selectedFolderId,
  )

  const childFolders = selectedFolderId
    ? (folderTree.get(selectedFolderId) ?? [])
    : (folderTree.get(null) ?? [])

  const parentFolder = selectedFolder
    ? folders.find((folder) => folder.id === selectedFolder.parentId)
    : null

  useEffect(() => {
    let cancelled = false

    async function loadFolders() {
      setLoadingFolders(true)
      setError(null)
      setSelectedFolderId(null)
      setContents(null)

      try {
        if (ownerMode) {
          const response = await foldersApi.list()

          if (!cancelled) {
            setFolders(response.data)
          }
        } else {
          const response = await profilesApi.getPublicFolders(username)

          if (!cancelled) {
            setFolders(response.data)
          }
        }
      } catch {
        if (!cancelled) {
          setError(
            ownerMode
              ? 'Could not load your folders.'
              : 'Could not load public folders.',
          )
        }
      } finally {
        if (!cancelled) setLoadingFolders(false)
      }
    }

    void loadFolders()

    return () => {
      cancelled = true
    }
  }, [username, ownerMode])

  useEffect(() => {
    let cancelled = false

    setContents(null)
    setRevealedPostIds(new Set())
    setPagination(null)

    if (!selectedFolderId) return

    async function loadContents() {
      setLoadingContents(true)
      setError(null)

      try {
        const response = ownerMode
          ? await foldersApi.getContents(selectedFolderId!)
          : await profilesApi.getPublicFolderContents(
              username,
              selectedFolderId!,
            )

        if (cancelled) return

        setContents(response.data)
        setPagination(response.pagination)
      } catch {
        if (!cancelled) {
          setError('Could not load this folder.')
        }
      } finally {
        if (!cancelled) setLoadingContents(false)
      }
    }

    void loadContents()

    return () => {
      cancelled = true
    }
  }, [username, ownerMode, selectedFolderId])

  async function loadMore(type: 'posts' | 'media') {
    if (!selectedFolderId || !pagination || !contents || loadingMore) return

    const currentPage = pagination[type]
    if (!currentPage.hasMore) return

    setLoadingMore(type)

    try {
      const params = {
        postsPage:
          type === 'posts' ? pagination.posts.page + 1 : pagination.posts.page,
        mediaPage:
          type === 'media' ? pagination.media.page + 1 : pagination.media.page,
      }

      const response = ownerMode
        ? await foldersApi.getContents(selectedFolderId, params)
        : await profilesApi.getPublicFolderContents(
            username,
            selectedFolderId,
            params,
          )

      setContents((current) => {
        if (!current) return current

        return {
          ...current,
          posts:
            type === 'posts'
              ? [...current.posts, ...response.data.posts]
              : current.posts,
          media:
            type === 'media'
              ? [...current.media, ...response.data.media]
              : current.media,
        }
      })

      setPagination((current) => {
        if (!current) return current

        return {
          ...current,
          [type]: response.pagination[type],
        }
      })
    } catch {
      setError(`Could not load more ${type}.`)
    } finally {
      setLoadingMore(null)
    }
  }

  async function deletePrivateReferenceJournal(postId: number) {
    if (
      !ownerMode ||
      contents?.folder.systemType !== 'PRIVATE_REFERENCES' ||
      deletingJournalId !== null
    ) {
      return
    }

    if (
      !window.confirm(
        'Permanently delete this journal? Attached images will remain. This cannot be undone.',
      )
    ) {
      return
    }

    setDeletingJournalId(postId)
    setError(null)

    try {
      await foldersApi.deletePrivateReferenceJournal(postId)

      setContents((current) =>
        current
          ? {
              ...current,
              posts: current.posts.filter((post) => post.id !== postId),
            }
          : current,
      )
    } catch {
      setError('Could not permanently delete this journal.')
    } finally {
      setDeletingJournalId(null)
    }
  }

  async function deletePrivateReferenceImage(postId: number) {
    if (
      !ownerMode ||
      contents?.folder.systemType !== 'PRIVATE_REFERENCES' ||
      deletingImagePostId !== null
    ) {
      return
    }

    if (
      !window.confirm(
        'Permanently delete this image and its attached media files? This cannot be undone.',
      )
    ) {
      return
    }

    setDeletingImagePostId(postId)
    setError(null)

    try {
      await foldersApi.deletePrivateReferenceImage(postId)

      setContents((current) =>
        current
          ? {
              ...current,
              posts: current.posts.filter((post) => post.id !== postId),
            }
          : current,
      )
    } catch {
      setError(
        'Could not permanently delete this image. Its media may still be used by a reference, download link, folder thumbnail, profile background, or another post.',
      )
    } finally {
      setDeletingImagePostId(null)
    }
  }

  async function deletePrivateReferenceMedia(mediaId: string) {
    if (
      !ownerMode ||
      contents?.folder.systemType !== 'PRIVATE_REFERENCES' ||
      deletingMediaId !== null
    ) {
      return
    }

    if (
      !window.confirm(
        'Permanently delete this media and its stored files? This cannot be undone. Media with existing references or post attachments cannot be deleted.',
      )
    ) {
      return
    }

    setDeletingMediaId(mediaId)
    setError(null)

    try {
      await foldersApi.deletePrivateReferenceMedia(mediaId)

      setContents((current) =>
        current
          ? {
              ...current,
              media: current.media.filter((media) => media.id !== mediaId),
            }
          : current,
      )
    } catch {
      setError('Could not permanently delete this media.')
    } finally {
      setDeletingMediaId(null)
    }
  }

  function renderContents() {
    if (!contents) return null

    return (
      <>
        <PublicProfileFolderContents
          contents={contents}
          pagination={pagination}
          childFolderCount={childFolders.length}
          loadingMore={loadingMore}
          revealedPostIds={revealedPostIds}
          onRevealPost={(postId) => {
            setRevealedPostIds((previous) => {
              const next = new Set(previous)
              next.add(postId)
              return next
            })
          }}
          onLoadMore={(type) => void loadMore(type)}
          canDeletePrivateReferenceJournals={
            ownerMode && contents.folder.systemType === 'PRIVATE_REFERENCES'
          }
          onDeleteJournal={(postId) =>
            void deletePrivateReferenceJournal(postId)
          }
          deletingJournalId={deletingJournalId}
          canDeletePrivateReferenceMedia={
            ownerMode && contents.folder.systemType === 'PRIVATE_REFERENCES'
          }
          onDeleteMedia={(mediaId) => void deletePrivateReferenceMedia(mediaId)}
          deletingMediaId={deletingMediaId}
          canDeletePrivateReferenceImages={
            ownerMode && contents.folder.systemType === 'PRIVATE_REFERENCES'
          }
          onDeleteImage={(postId) => void deletePrivateReferenceImage(postId)}
          deletingImagePostId={deletingImagePostId}
        />
      </>
    )
  }

  if (loadingFolders) {
    return (
      <section>
        <h2 className="mb-4 text-2xl font-bold">
          {ownerMode ? 'Your folders' : 'Public folders'}
        </h2>
        <HorizontalHR />
        <p className="text-sm opacity-60">Loading folders...</p>
      </section>
    )
  }

  if (folders.length === 0 && !error && !ownerMode) return null

  return (
    <section className="bg-bg flex min-w-0 flex-col gap-4">
      <div className="bg-background-blend">
        <div>
          <h2 className="mb-4 text-2xl font-bold">
            {ownerMode ? 'Your folders' : 'Public folders'}
          </h2>
          <HorizontalHR />
        </div>

        {selectedFolder && (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedFolderId(parentFolder?.id ?? null)}
              className="cancel"
            >
              &#8592; Back
            </button>

            <span className="big-text font-bold">{selectedFolder.name}</span>
          </div>
        )}

        {error && (
          <p role="alert" className="error-feedback text-sm">
            {error}
          </p>
        )}

        <PublicProfileFolderCards
          folders={childFolders}
          onSelect={setSelectedFolderId}
        />

        {ownerMode && folders.length === 0 && (
          <p className="py-3 text-sm opacity-60">
            You don't have any folders yet.
          </p>
        )}

        {selectedFolderId && (
          <>
            <HorizontalHR />

            {loadingContents && (
              <p className="text-sm opacity-60">Loading contents...</p>
            )}

            {!loadingContents && renderContents()}
          </>
        )}
      </div>
    </section>
  )
}

export default PublicProfileFolders
