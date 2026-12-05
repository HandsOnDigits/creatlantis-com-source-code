import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import {
  profilesApi,
  type Folder,
  type FolderContents,
  type FolderContentsPagination,
} from '../../api'
import { Image, Journal } from '../PostElements'
import { HorizontalHR } from '../HRLines'

interface PublicProfileFoldersProps {
  username: string
}

function PublicProfileFolders({ username }: PublicProfileFoldersProps) {
  const [folders, setFolders] = useState<Folder[]>([])
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null)
  const [contents, setContents] = useState<FolderContents | null>(null)
  const [pagination, setPagination] = useState<FolderContentsPagination | null>(
    null,
  )
  const [loadingFolders, setLoadingFolders] = useState(true)
  const [loadingContents, setLoadingContents] = useState(false)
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

  useEffect(() => {
    let cancelled = false

    setLoadingFolders(true)
    setError(null)
    setSelectedFolderId(null)
    setContents(null)
    setPagination(null)

    profilesApi
      .getPublicFolders(username)
      .then((response) => {
        if (cancelled) return

        setFolders(response.data)
      })
      .catch(() => {
        if (!cancelled) {
          setFolders([])
          setError('Could not load public folders.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingFolders(false)
      })

    return () => {
      cancelled = true
    }
  }, [username])

  useEffect(() => {
    if (!selectedFolderId) {
      setContents(null)
      setPagination(null)
      return
    }

    let cancelled = false

    setLoadingContents(true)
    setError(null)

    profilesApi
      .getPublicFolderContents(username, selectedFolderId)
      .then((response) => {
        if (cancelled) return

        setContents(response.data)
        setPagination(response.pagination)
      })
      .catch(() => {
        if (!cancelled) {
          setContents(null)
          setPagination(null)
          setError('Could not load this folder.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingContents(false)
      })

    return () => {
      cancelled = true
    }
  }, [username, selectedFolderId])

  async function loadMorePosts() {
    if (!selectedFolderId || !pagination?.posts.hasMore || loadingContents) {
      return
    }

    const nextPage = pagination.posts.page + 1
    setLoadingContents(true)

    try {
      const response = await profilesApi.getPublicFolderContents(
        username,
        selectedFolderId,
        {
          postsPage: nextPage,
          mediaPage: pagination.media.page,
        },
      )

      setContents((current) =>
        current
          ? { ...current, posts: [...current.posts, ...response.data.posts] }
          : response.data,
      )
      setPagination((current) =>
        current
          ? { ...current, posts: response.pagination.posts }
          : response.pagination,
      )
    } catch {
      setError('Could not load more posts.')
    } finally {
      setLoadingContents(false)
    }
  }

  async function loadMoreMedia() {
    if (!selectedFolderId || !pagination?.media.hasMore || loadingContents) {
      return
    }

    const nextPage = pagination.media.page + 1
    setLoadingContents(true)

    try {
      const response = await profilesApi.getPublicFolderContents(
        username,
        selectedFolderId,
        {
          postsPage: pagination.posts.page,
          mediaPage: nextPage,
        },
      )

      setContents((current) =>
        current
          ? { ...current, media: [...current.media, ...response.data.media] }
          : response.data,
      )
      setPagination((current) =>
        current
          ? { ...current, media: response.pagination.media }
          : response.pagination,
      )
    } catch {
      setError('Could not load more images.')
    } finally {
      setLoadingContents(false)
    }
  }

  function renderFolderTree(parentId: string | null, depth = 0) {
    const children = folderTree.get(parentId) ?? []

    return children.map((folder) => {
      const isSelected = folder.id === selectedFolderId
      const hasChildren = (folderTree.get(folder.id)?.length ?? 0) > 0

      return (
        <li key={folder.id} className="flex flex-col">
          <button
            type="button"
            onClick={() => setSelectedFolderId(folder.id)}
            aria-current={isSelected ? 'true' : undefined}
            className={`flex w-full min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors ${
              isSelected
                ? 'bg-primary/15 text-primary font-semibold'
                : 'hover:bg-background-blend'
            }`}
            style={{ paddingLeft: `${12 + depth * 18}px` }}
          >
            <span className="shrink-0 opacity-60" aria-hidden="true">
              {hasChildren ? '▾' : '›'}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm">
              {folder.name}
            </span>
          </button>

          {hasChildren && <ol>{renderFolderTree(folder.id, depth + 1)}</ol>}
        </li>
      )
    })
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
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="mb-4 text-2xl font-bold">Public folders</h2>
        <HorizontalHR />
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-500">
          {error}
        </p>
      )}

      {folders.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_2fr]">
          <nav
            aria-label="Public folders"
            className="min-w-0 rounded-lg border border-current/10 p-2"
          >
            <ol>{renderFolderTree(null)}</ol>
          </nav>

          <div className="min-w-0">
            {!selectedFolderId ? (
              <p className="text-sm opacity-60">
                Select a folder to view its contents.
              </p>
            ) : loadingContents && !contents ? (
              <p className="text-sm opacity-60">Loading folder...</p>
            ) : contents ? (
              <div className="flex flex-col gap-6">
                <header>
                  <h3 className="text-xl font-bold">{contents.folder.name}</h3>
                  {contents.folder.description && (
                    <p className="mt-1 text-sm opacity-70">
                      {contents.folder.description}
                    </p>
                  )}
                </header>

                {contents.posts.length === 0 && contents.media.length === 0 && (
                  <p className="text-sm opacity-60">
                    This folder has no public content yet.
                  </p>
                )}

                {contents.posts.some((post) => post.type === 'IMAGE') && (
                  <div>
                    <h4 className="mb-3 text-lg font-semibold">Posts</h4>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {contents.posts
                        .filter((post) => post.type === 'IMAGE')
                        .map((post) => {
                          const firstImage = post.images[0]

                          return (
                            <Link
                              key={post.id}
                              to={`/posts/${post.id}`}
                              className="overflow-hidden rounded border border-current/10"
                            >
                              {firstImage && (
                                <Image
                                  variants={firstImage.variants}
                                  originalUrl={firstImage.originalUrl}
                                  width={firstImage.width}
                                  height={firstImage.height}
                                  alt={post.title ?? 'Post image'}
                                />
                              )}
                              <p className="truncate p-2 text-sm font-medium">
                                {post.title || 'Untitled'}
                              </p>
                            </Link>
                          )
                        })}
                    </div>
                  </div>
                )}

                {contents.posts.some((post) => post.type === 'JOURNAL') && (
                  <div>
                    <h4 className="mb-3 text-lg font-semibold">Journals</h4>
                    <div className="flex flex-col gap-3">
                      {contents.posts
                        .filter((post) => post.type === 'JOURNAL')
                        .map((post) => (
                          <article
                            key={post.id}
                            className="rounded border border-current/10 p-4"
                          >
                            <Link
                              to={`/posts/${post.id}`}
                              className="text-lg font-bold hover:opacity-60"
                            >
                              {post.title || 'Untitled'}
                            </Link>
                            <p className="mt-1 text-xs opacity-50">
                              {new Date(post.createdAt).toLocaleDateString()}
                            </p>
                            {post.content && (
                              <Journal contentHtml={post.contentHtml} />
                            )}
                          </article>
                        ))}
                    </div>
                  </div>
                )}

                {contents.media.length > 0 && (
                  <div>
                    <h4 className="mb-3 text-lg font-semibold">
                      Images and media
                    </h4>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {contents.media.map((item) => {
                        const variants = item.variants
                          .filter(
                            (variant) =>
                              variant.format === 'WEBP' ||
                              variant.format === 'AVIF',
                          )
                          .map((variant) => ({
                            format: variant.format as 'WEBP' | 'AVIF',
                            width: variant.width,
                            height: variant.height,
                            url: variant.url,
                          }))

                        return (
                          <div
                            key={item.id}
                            className="overflow-hidden rounded border border-current/10"
                          >
                            <Image
                              variants={variants}
                              width={item.width}
                              height={item.height}
                              alt={item.originalFilename}
                            />
                            <p className="truncate p-2 text-xs opacity-70">
                              {item.originalFilename}
                            </p>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {pagination?.posts.hasMore && (
                  <button
                    type="button"
                    onClick={() => void loadMorePosts()}
                    disabled={loadingContents}
                    className="self-start rounded border border-current/20 px-4 py-2 text-sm disabled:opacity-40"
                  >
                    Load more posts
                  </button>
                )}

                {pagination?.media.hasMore && (
                  <button
                    type="button"
                    onClick={() => void loadMoreMedia()}
                    disabled={loadingContents}
                    className="self-start rounded border border-current/20 px-4 py-2 text-sm disabled:opacity-40"
                  >
                    Load more images
                  </button>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </section>
  )
}

export default PublicProfileFolders
