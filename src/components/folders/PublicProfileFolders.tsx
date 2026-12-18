import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import {
  TRIGGER_WARNING_CATEGORY_LABELS,
  profilesApi,
  type Folder,
  type FolderContents,
  type FolderContentsPagination,
  type TriggerWarningCategory,
} from '../../api/index'

import { Image, Journal } from '../PostElements'
import { HorizontalHR } from '../HRLines'

import RichContent from '../RichContent'

import RevealOverlay from '../posts/RevealOverlay'

import { useContentPreferences } from '../ContentPreferencesContext'

// Images
import folderIcon from '../../assets/images/icons/folderContentIcon.webp'

interface PublicProfileFoldersProps {
  username: string
}

function PublicProfileFolders({ username }: PublicProfileFoldersProps) {
  const { disabledTriggerWarningCategories } = useContentPreferences()

  function getVisibleCategories(
    categories: TriggerWarningCategory[] | undefined,
  ) {
    return (categories ?? []).filter(
      (category) => !disabledTriggerWarningCategories.includes(category),
    )
  }

  function shouldBlurPost(
    blurEnabled: boolean | undefined,
    categories: TriggerWarningCategory[] | undefined,
  ) {
    const visibleCategories = getVisibleCategories(categories)

    return (
      blurEnabled === true &&
      ((categories?.length ?? 0) === 0 || visibleCategories.length > 0)
    )
  }

  const [folders, setFolders] = useState<Folder[]>([])
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null)
  const [contents, setContents] = useState<FolderContents | null>(null)
  const [revealedPostIds, setRevealedPostIds] = useState<Set<number>>(
    () => new Set(),
  )
  const [revealedFolderIds, setRevealedFolderIds] = useState<Set<string>>(
    () => new Set(),
  )
  const [pagination, setPagination] = useState<FolderContentsPagination | null>(
    null,
  )
  const [loadingFolders, setLoadingFolders] = useState(true)
  const [loadingContents, setLoadingContents] = useState(false)
  const [loadingMore, setLoadingMore] = useState<'posts' | 'media' | null>(null)
  const [error, setError] = useState<string | null>(null)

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

      try {
        const response = await profilesApi.getPublicFolders(username)

        if (!cancelled) {
          setFolders(response.data)
        }
      } catch {
        if (!cancelled) {
          setError('Could not load public folders.')
        }
      } finally {
        if (!cancelled) setLoadingFolders(false)
      }
    }

    void loadFolders()

    return () => {
      cancelled = true
    }
  }, [username])

  useEffect(() => {
    let cancelled = false

    setContents(null)
    setRevealedPostIds(new Set())
    setRevealedFolderIds(new Set())
    setPagination(null)

    if (!selectedFolderId) return

    async function loadContents() {
      setLoadingContents(true)
      setError(null)

      try {
        const response = await profilesApi.getPublicFolderContents(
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
  }, [username, selectedFolderId])

  async function loadMore(type: 'posts' | 'media') {
    if (!selectedFolderId || !pagination || !contents || loadingMore) return

    const currentPage = pagination[type]
    if (!currentPage.hasMore) return

    setLoadingMore(type)

    try {
      const response = await profilesApi.getPublicFolderContents(
        username,
        selectedFolderId,
        {
          postsPage:
            type === 'posts'
              ? pagination.posts.page + 1
              : pagination.posts.page,
          mediaPage:
            type === 'media'
              ? pagination.media.page + 1
              : pagination.media.page,
        },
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

  function renderFolderCards() {
    if (childFolders.length === 0) return null

    return (
      <div className="grid min-w-0 grid-cols-1 gap-3 p-8 sm:grid-cols-2 lg:grid-cols-3">
        {childFolders.map((folder) => (
          <div
            key={folder.id}
            className="flex min-w-0 cursor-pointer flex-col gap-2"
            onClick={() => setSelectedFolderId(folder.id)}
          >
            {folder.thumbnailContentWarningEnabled &&
              folder.thumbnailContentWarningText && (
                <div className="rounded border border-current/20 p-2 text-sm">
                  <strong>Content warning:</strong>{' '}
                  {folder.thumbnailContentWarningText}
                </div>
              )}

            {getVisibleCategories(folder.thumbnailTriggerWarningCategories)
              .length > 0 && (
              <div className="rounded border border-current/20 p-2 text-sm">
                <strong>Trigger warnings:</strong>{' '}
                {getVisibleCategories(folder.thumbnailTriggerWarningCategories)
                  .map((category) => TRIGGER_WARNING_CATEGORY_LABELS[category])
                  .join(', ')}
              </div>
            )}

            <div className="relative aspect-video w-full overflow-hidden rounded-lg">
              {folder.thumbnailIsPost &&
              (folder.thumbnailJournalHtml || folder.thumbnail) ? (
                <RevealOverlay
                  blurred={
                    shouldBlurPost(
                      folder.thumbnailContentBlurEnabled,
                      folder.thumbnailTriggerWarningCategories,
                    ) && !revealedFolderIds.has(folder.id)
                  }
                  onReveal={() =>
                    setRevealedFolderIds((previous) => {
                      const next = new Set(previous)
                      next.add(folder.id)
                      return next
                    })
                  }
                >
                  {folder.thumbnailJournalHtml ? (
                    <div className="absolute inset-0 p-3 text-xs">
                      <RichContent html={folder.thumbnailJournalHtml} />
                    </div>
                  ) : (
                    <Image
                      variants={folder.thumbnail!.variants}
                      originalUrl={folder.thumbnail!.originalUrl}
                      width={folder.thumbnail!.width}
                      height={folder.thumbnail!.height}
                      alt={`${folder.name} folder thumbnail`}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  )}
                </RevealOverlay>
              ) : folder.thumbnailJournalHtml ? (
                <div className="absolute inset-0 p-3 text-xs">
                  <RichContent html={folder.thumbnailJournalHtml} />
                </div>
              ) : folder.thumbnail ? (
                <Image
                  variants={folder.thumbnail.variants}
                  originalUrl={folder.thumbnail.originalUrl}
                  width={folder.thumbnail.width}
                  height={folder.thumbnail.height}
                  alt={`${folder.name} folder thumbnail`}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : (
                <div className="bg-hr-line/20 flex h-full w-full items-center justify-center">
                  <img src={folderIcon} className="h-3/4 object-contain" />
                </div>
              )}
            </div>

            <span className="min-w-0 truncate text-left font-semibold">
              {folder.name}
            </span>
          </div>
        ))}
      </div>
    )
  }

  function renderContents() {
    if (!contents) return null

    const items = [
      ...contents.posts.map((post) => ({
        kind: 'post' as const,
        item: post,
      })),
      ...contents.media.map((media) => ({
        kind: 'media' as const,
        item: media,
      })),
    ].sort(
      (a, b) =>
        new Date(b.item.createdAt).getTime() -
        new Date(a.item.createdAt).getTime(),
    )

    return (
      <>
        {items.length > 0 && (
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((entry) => {
              if (entry.kind === 'post') {
                const post = entry.item

                return (
                  <article
                    key={`post-${post.id}`}
                    className="bg-background border-hr-line hover:border-primary/40 flex min-w-0 flex-col gap-3 rounded-lg border p-3 transition-colors"
                  >
                    {post.contentWarningEnabled && post.contentWarningText && (
                      <div className="rounded border border-current/20 p-2 text-sm">
                        <strong>Content warning:</strong>{' '}
                        {post.contentWarningText}
                      </div>
                    )}

                    {getVisibleCategories(post.triggerWarningCategories)
                      .length > 0 && (
                      <div className="rounded border border-current/20 p-2 text-sm">
                        <strong>Trigger warnings:</strong>{' '}
                        {getVisibleCategories(post.triggerWarningCategories)
                          .map(
                            (category) =>
                              TRIGGER_WARNING_CATEGORY_LABELS[category],
                          )
                          .join(', ')}
                      </div>
                    )}

                    <div className="text-xs opacity-50">
                      {post.type} ·{' '}
                      {new Date(post.createdAt).toLocaleDateString()}
                    </div>

                    <RevealOverlay
                      blurred={
                        shouldBlurPost(
                          post.contentBlurEnabled,
                          post.triggerWarningCategories,
                        ) && !revealedPostIds.has(post.id)
                      }
                      onReveal={() =>
                        setRevealedPostIds((previous) => {
                          const next = new Set(previous)
                          next.add(post.id)
                          return next
                        })
                      }
                    >
                      <div className="min-w-0">
                        <Link
                          to={`/posts/${post.publicId}`}
                          className="font-semibold hover:opacity-60"
                        >
                          {post.title || 'Untitled post'}
                        </Link>
                      </div>

                      {post.type === 'IMAGE' && post.images[0] && (
                        <Link
                          to={`/posts/${post.publicId}`}
                          className="mt-3 block overflow-hidden rounded border border-current/10"
                        >
                          <Image
                            variants={post.images[0].variants}
                            originalUrl={post.images[0].originalUrl}
                            width={post.images[0].width}
                            height={post.images[0].height}
                            alt={post.title || 'Post image'}
                          />
                        </Link>
                      )}

                      {post.type === 'JOURNAL' && (
                        <>
                          {post.thumbnail && (
                            <Link
                              to={`/posts/${post.publicId}`}
                              className="mt-3 block overflow-hidden rounded border border-current/10"
                            >
                              <Image
                                variants={post.thumbnail.variants}
                                originalUrl={post.thumbnail.originalUrl}
                                width={post.thumbnail.width}
                                height={post.thumbnail.height}
                                alt={`${post.title || 'Journal'} thumbnail`}
                                className="w-full object-cover"
                              />
                            </Link>
                          )}

                          {post.content && (
                            <div className="mt-3 line-clamp-5">
                              <Journal contentHtml={post.contentHtml ?? ''} />
                            </div>
                          )}
                        </>
                      )}
                    </RevealOverlay>
                  </article>
                )
              }

              const media = entry.item
              const variants = media.variants
                .filter(
                  (variant) =>
                    variant.format === 'WEBP' || variant.format === 'AVIF',
                )
                .map((variant) => ({
                  format: variant.format as 'WEBP' | 'AVIF',
                  width: variant.width,
                  height: variant.height,
                  url: variant.url,
                }))

              return (
                <article
                  key={`media-${media.id}`}
                  className="bg-background border-hr-line flex min-w-0 flex-col gap-2 rounded-lg border p-3"
                >
                  <Image
                    variants={variants}
                    width={media.width}
                    height={media.height}
                    alt={media.originalFilename}
                  />

                  <p
                    className="truncate text-sm font-medium"
                    title={media.originalFilename}
                  >
                    {media.originalFilename}
                  </p>

                  {media.width && media.height && (
                    <p className="text-xs opacity-50">
                      {media.width} X {media.height}
                    </p>
                  )}
                </article>
              )
            })}
          </div>
        )}

        {pagination?.posts.hasMore && (
          <button
            type="button"
            onClick={() => void loadMore('posts')}
            disabled={loadingMore !== null}
            className="cancel"
          >
            {loadingMore === 'posts' ? 'Loading...' : 'Load more posts'}
          </button>
        )}

        {pagination?.media.hasMore && (
          <button
            type="button"
            onClick={() => void loadMore('media')}
            disabled={loadingMore !== null}
            className="cancel"
          >
            {loadingMore === 'media' ? 'Loading...' : 'Load more images'}
          </button>
        )}

        {items.length === 0 && childFolders.length === 0 && (
          <p className="py-3 text-sm opacity-60">This folder is empty.</p>
        )}
      </>
    )
  }

  if (loadingFolders) {
    return (
      <section>
        <h2 className="mb-4 text-2xl font-bold">Public folders</h2>
        <HorizontalHR />
        <p className="text-sm opacity-60">Loading folders...</p>
      </section>
    )
  }

  if (folders.length === 0 && !error) return null

  return (
    <section className="bg-bg flex min-w-0 flex-col gap-4">
      <div className="bg-background-blend">
        <div>
          <h2 className="mb-4 text-2xl font-bold">Public folders</h2>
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

            <span className="text-sm opacity-60">{selectedFolder.name}</span>
          </div>
        )}

        {error && (
          <p role="alert" className="error-feedback text-sm">
            {error}
          </p>
        )}

        {renderFolderCards()}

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
