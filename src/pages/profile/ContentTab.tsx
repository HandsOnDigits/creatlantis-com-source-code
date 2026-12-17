import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  useDraggable,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'

import { Image, Journal } from '../../components/PostElements'
import { foldersApi, postsApi, type Folder, type Post } from '../../api/index'
import { ApiError } from '../../api/client'

import { HorizontalHR } from '../../components/HRLines'
import NavTabs from '../../components/NavTabs'
import ProfileFolders from '../../components/folders/ProfileFolders'
import FolderDropOverlay from '../../components/folders/FolderDropOverlay'
import PublicProfileFolders from '../../components/folders/PublicProfileFolders'
import OriginalDownloadLink from '../../components/media/OriginalDownloadLink'

interface DraggablePostProps {
  postId: number
  children: React.ReactNode
  className?: string
  disabled?: boolean
}

function DraggablePost({
  postId,
  children,
  className,
  disabled = false,
}: DraggablePostProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `post:${postId}`,
    data: { postId },
    disabled,
  })

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={className}
      style={{
        opacity: isDragging ? 0.35 : 1,
        touchAction: 'pan-y',
      }}
    >
      {children}
    </div>
  )
}

interface ContentTabProps {
  posts: Post[]
  loading: boolean
  hasMore: boolean
  showFolders?: boolean
  username?: string
  onLoadMore: () => void
  onPostMoved: (postId: number) => void
  onPostDeleted: (postId: number) => void
  emptyMessage?: string
  folderRefreshKey: number
}

function ContentTab({
  posts,
  loading,
  hasMore,
  showFolders = false,
  username,
  onLoadMore,
  onPostMoved,
  onPostDeleted,
  emptyMessage = 'No published content yet.',
  folderRefreshKey,
}: ContentTabProps) {
  const imagePosts = posts.filter((post) => post.type === 'IMAGE')
  const journalPosts = posts.filter((post) => post.type === 'JOURNAL')

  const hasPosts = posts.length > 0
  const showPostLoading = loading && !hasPosts
  const [activeSubtab, setActiveSubtab] = useState<'content' | 'organize'>(
    'content',
  )
  const isOrganizing = showFolders && activeSubtab === 'organize'

  const [folders, setFolders] = useState<Folder[]>([])

  const [activePostId, setActivePostId] = useState<number | null>(null)
  const [activePostSize, setActivePostSize] = useState<{
    width: number
    height: number
  } | null>(null)
  const activePost = posts.find((post) => post.id === activePostId) ?? null
  const activePostImage = activePost?.images?.[0]
  const [movingPost, setMovingPost] = useState(false)
  const [moveError, setMoveError] = useState<string | null>(null)

  const [showAddToFolderDialog, setShowAddToFolderDialog] = useState(false)
  const [postToAddToFolderId, setPostToAddToFolderId] = useState<number | null>(
    null,
  )
  const [showCreateFolderForm, setShowCreateFolderForm] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [newFolderParentId, setNewFolderParentId] = useState('')
  const [creatingFolder, setCreatingFolder] = useState(false)

  const [deletingPostId, setDeletingPostId] = useState<number | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
  )

  useEffect(() => {
    if (!showFolders) return

    foldersApi
      .list()
      .then((response) => setFolders(response.data))
      .catch((error) => console.error('Failed to load folders:', error))
  }, [showFolders, folderRefreshKey])

  function handleDragStart(event: DragStartEvent) {
    const postId = event.active.data.current?.postId

    if (typeof postId === 'number') {
      setActivePostId(postId)
      const rect = event.active.rect.current.initial

      if (rect) {
        setActivePostSize({
          width: rect.width,
          height: rect.height,
        })
      }

      setMoveError(null)
    }
  }

  async function handleDragEnd(event: DragEndEvent) {
    const postId = event.active.data.current?.postId
    const dropData = event.over?.data.current

    setActivePostId(null)

    if (typeof postId !== 'number') return

    if (dropData?.createFolder === true) {
      setPostToAddToFolderId(postId)
      setShowAddToFolderDialog(true)
      return
    }

    const folderId = dropData?.folderId

    if (typeof folderId !== 'string') return

    setMovingPost(true)
    setMoveError(null)

    try {
      await postsApi.update(postId, { folderId })
      onPostMoved(postId)
    } catch (error) {
      console.error('Failed to move post into folder:', error)
      setMoveError(
        error instanceof ApiError
          ? error.message
          : 'Could not move the post. Please try again.',
      )
    } finally {
      setMovingPost(false)
    }
  }

  async function handleAddPostToFolder(folderId: string) {
    const postId = postToAddToFolderId

    if (postId === null || movingPost) return

    setMovingPost(true)
    setMoveError(null)

    try {
      await postsApi.update(postId, { folderId })
      onPostMoved(postId)
      setShowAddToFolderDialog(false)
      setPostToAddToFolderId(null)
    } catch (error) {
      console.error('Failed to move post into folder:', error)
      setMoveError(
        error instanceof ApiError
          ? error.message
          : 'Could not move the post. Please try again.',
      )
    } finally {
      setMovingPost(false)
    }
  }

  async function handleCreateFolderInDialog() {
    const name = newFolderName.trim()
    const postId = postToAddToFolderId

    if (!name || postId === null || creatingFolder || movingPost) return

    setCreatingFolder(true)
    setMoveError(null)

    try {
      const response = await foldersApi.create({
        name,
        description: null,
        visibility: 'PRIVATE',
        parentId: newFolderParentId || null,
      })

      setFolders((current) => [...current, response.data])

      setMovingPost(true)

      try {
        await postsApi.update(postId, { folderId: response.data.id })
        onPostMoved(postId)
        setShowAddToFolderDialog(false)
        setPostToAddToFolderId(null)
        setShowCreateFolderForm(false)
        setNewFolderName('')
        setNewFolderParentId('')
      } catch (error) {
        console.error('Failed to move post into new folder:', error)
        setMoveError('Folder created, but the post could not be moved.')
      } finally {
        setMovingPost(false)
      }
    } catch (error) {
      console.error('Failed to create folder:', error)
      setMoveError('Could not create the folder. Please try again.')
    } finally {
      setCreatingFolder(false)
    }
  }

  async function handleDeletePost(post: Post) {
    if (
      !showFolders ||
      deletingPostId !== null ||
      !window.confirm(`Delete "${post.title}"? This action cannot be undone.`)
    ) {
      return
    }

    setDeletingPostId(post.id)
    setDeleteError(null)

    try {
      await postsApi.delete(post.publicId)
      onPostDeleted(post.id)
    } catch (error) {
      console.error('Failed to delete post:', error)
      setDeleteError('Could not delete the post. Please try again.')
    } finally {
      setDeletingPostId(null)
    }
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={handleDragStart}
      onDragEnd={(event) => void handleDragEnd(event)}
      onDragCancel={() => setActivePostId(null)}
    >
      <div className="flex flex-col gap-12 p-6">
        {showFolders && (
          <div className="bg-bg">
            <NavTabs<'content' | 'organize'>
              tabs={[
                { id: 'content', label: 'Content' },
                { id: 'organize', label: 'Organize' },
              ]}
              activeTab={activeSubtab}
              onChange={setActiveSubtab}
              ariaLabel="Profile content tabs"
            />

            <div className="light-to-dark-gradient text-sm"></div>
          </div>
        )}

        {username && activeSubtab === 'content' && (
          <PublicProfileFolders username={username} />
        )}

        {isOrganizing && <ProfileFolders refreshKey={folderRefreshKey} />}

        {showPostLoading ? (
          <p className="text-sm opacity-60">Loading content...</p>
        ) : !hasPosts ? (
          !isOrganizing && <p className="text-sm opacity-60">{emptyMessage}</p>
        ) : isOrganizing ? (
          ''
        ) : (
          <>
            {/* Images */}
            <section className="bg-bg overflow-x-scroll overflow-y-hidden">
              <div className="bg-background-blend">
                <h2 className="mb-4 text-2xl font-bold">Images</h2>

                <HorizontalHR />

                <div className="p-4">
                  {imagePosts.length === 0 ? (
                    <p className="text-sm opacity-60">
                      No images published yet.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                      {imagePosts.map((post) => {
                        const firstImage = post.images?.[0]

                        if (
                          !firstImage ||
                          (firstImage.variants.length === 0 &&
                            !firstImage.originalUrl)
                        ) {
                          return null
                        }

                        return (
                          <DraggablePost
                            key={post.id}
                            postId={post.id}
                            disabled={!showFolders}
                          >
                            <div className="flex flex-col gap-2">
                              <Link
                                to={`/posts/${post.publicId}`}
                                className={`group flex flex-col justify-center overflow-hidden rounded border border-current/10 ${
                                  showFolders
                                    ? 'cursor-grab active:cursor-grabbing'
                                    : ''
                                }`}
                              >
                                <Image
                                  variants={firstImage.variants}
                                  originalUrl={firstImage.originalUrl}
                                  width={firstImage.width}
                                  height={firstImage.height}
                                  alt={post.title}
                                  className="transition-transform duration-300 group-hover:scale-105"
                                />

                                <div className="p-2">
                                  <p className="truncate text-sm font-medium">
                                    {post.title}
                                  </p>
                                </div>
                              </Link>

                              {showFolders && (
                                <div className="flex items-center justify-between gap-2">
                                  <OriginalDownloadLink
                                    mediaId={firstImage.id}
                                  />

                                  <button
                                    type="button"
                                    onPointerDown={(event) =>
                                      event.stopPropagation()
                                    }
                                    onClick={(event) => {
                                      event.stopPropagation()
                                      void handleDeletePost(post)
                                    }}
                                    disabled={
                                      deletingPostId !== null || movingPost
                                    }
                                    className="delete"
                                  >
                                    {deletingPostId === post.id
                                      ? 'Deleting...'
                                      : 'Delete'}
                                  </button>
                                </div>
                              )}
                            </div>
                          </DraggablePost>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Journals */}
            <section className="bg-bg overflow-x-scroll overflow-y-hidden">
              <div className="bg-background-blend">
                <h2 className="mb-4 text-2xl font-bold">Journals</h2>

                <HorizontalHR />

                <div className="p-4">
                  {journalPosts.length === 0 ? (
                    <p className="text-sm opacity-60">
                      No journal entries published yet.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {journalPosts.map((post) => (
                        <DraggablePost
                          key={post.id}
                          postId={post.id}
                          disabled={!showFolders}
                          className="flex flex-col"
                        >
                          <article
                            className={`flex-col justify-center overflow-hidden rounded border border-current/10 p-4 ${
                              showFolders
                                ? 'cursor-grab active:cursor-grabbing'
                                : ''
                            }`}
                          >
                            <header className="mb-3">
                              <Link
                                to={`/posts/${post.publicId}`}
                                className="text-lg font-bold transition-opacity hover:opacity-60"
                              >
                                {post.title}
                              </Link>

                              <p className="mt-1 text-xs opacity-50">
                                {new Date(post.createdAt).toLocaleDateString()}
                              </p>
                            </header>

                            {post.thumbnail ? (
                              <div className="relative mb-3 overflow-hidden rounded">
                                <Image
                                  variants={post.thumbnail.variants}
                                  originalUrl={post.thumbnail.originalUrl}
                                  width={post.thumbnail.width}
                                  height={post.thumbnail.height}
                                  alt={`${post.title} thumbnail`}
                                  className="w-full rounded object-cover"
                                />

                                {post.showTitleOnThumbnail && (
                                  <span className="big-text absolute inset-0 top-60 flex h-0 items-center justify-center bg-black/40 p-6 font-bold text-white drop-shadow-lg text-shadow-lg/100">
                                    {post.title}
                                  </span>
                                )}
                              </div>
                            ) : (
                              post.content && (
                                <Journal contentHtml={post.contentHtml ?? ''} />
                              )
                            )}

                            <Link
                              to={`/posts/${post.publicId}`}
                              className="mt-3 inline-block text-sm underline transition-opacity hover:opacity-60"
                            >
                              Read journal
                            </Link>
                          </article>

                          {showFolders && (
                            <button
                              type="button"
                              onPointerDown={(event) => event.stopPropagation()}
                              onClick={(event) => {
                                event.stopPropagation()
                                void handleDeletePost(post)
                              }}
                              disabled={deletingPostId !== null || movingPost}
                              className="delete"
                            >
                              {deletingPostId === post.id
                                ? 'Deleting...'
                                : 'Delete'}
                            </button>
                          )}
                        </DraggablePost>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          </>
        )}

        {!isOrganizing && hasMore && (
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loading}
            className="self-start rounded border border-current/20 px-4 py-2 text-sm transition-opacity hover:opacity-60 disabled:opacity-40"
          >
            {loading ? 'Loading...' : 'Load more'}
          </button>
        )}

        {showFolders && showAddToFolderDialog && (
          <div
            className="fixed inset-0 z-200 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            onClick={() => {
              if (movingPost || creatingFolder) return
              setShowAddToFolderDialog(false)
              setShowCreateFolderForm(false)
              setPostToAddToFolderId(null)
              setNewFolderName('')
              setNewFolderParentId('')
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="add-to-folder-title"
              onClick={(event) => event.stopPropagation()}
              className="bg-drop-down border-style w-full max-w-lg p-5 shadow-2xl"
            >
              <h3 id="add-to-folder-title" className="extra-big-text">
                {showCreateFolderForm ? 'Create a folder' : 'Add to folder'}
              </h3>

              <HorizontalHR />

              {showCreateFolderForm ? (
                <>
                  <p className="mt-2">
                    Create a folder and move this post into it.
                  </p>

                  <label className="mt-4 block text-sm">
                    Folder name
                    <input
                      type="text"
                      value={newFolderName}
                      onChange={(event) => setNewFolderName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          void handleCreateFolderInDialog()
                        }
                      }}
                      placeholder="Folder name"
                      disabled={creatingFolder || movingPost}
                      autoFocus
                      className="border-style bg-background-blend mt-2 w-full rounded-lg p-2 text-sm"
                    />
                  </label>

                  <label className="mt-4 block text-sm">
                    Parent folder
                    <select
                      value={newFolderParentId}
                      onChange={(event) =>
                        setNewFolderParentId(event.target.value)
                      }
                      disabled={creatingFolder || movingPost}
                      className="border-style bg-background-blend mt-2 w-full rounded-lg p-2 text-sm"
                    >
                      <option value="">Root folder</option>
                      {folders.map((folder) => (
                        <option key={folder.id} value={folder.id}>
                          {folder.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCreateFolderInDialog()}
                      disabled={
                        !newFolderName.trim() || creatingFolder || movingPost
                      }
                      className="submit"
                    >
                      {creatingFolder || movingPost
                        ? 'Creating...'
                        : 'Create folder'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowCreateFolderForm(false)
                        setNewFolderName('')
                        setNewFolderParentId('')
                      }}
                      disabled={creatingFolder || movingPost}
                      className="cancel"
                    >
                      Back
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="mt-2">
                    Choose a folder to move this post into.
                  </p>

                  <div className="mt-4 max-h-80 space-y-2 overflow-y-auto">
                    {folders.length === 0 ? (
                      <p className="text-sm opacity-70">
                        You haven't created any folders yet.
                      </p>
                    ) : (
                      folders.map((folder) => (
                        <button
                          key={folder.id}
                          type="button"
                          onClick={() => void handleAddPostToFolder(folder.id)}
                          disabled={movingPost}
                          className="border-style bg-background-blend hover:bg-background-blend/70 w-full rounded-lg p-3 text-left transition disabled:opacity-50"
                        >
                          {folder.name}
                        </button>
                      ))
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCreateFolderForm(true)}
                      disabled={movingPost}
                      className="submit"
                    >
                      Create new folder
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowAddToFolderDialog(false)
                        setPostToAddToFolderId(null)
                      }}
                      disabled={movingPost}
                      className="cancel"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              )}

              {moveError && (
                <p role="alert" className="error-feedback">
                  {moveError}
                </p>
              )}
            </div>
          </div>
        )}

        {movingPost && <p className="text-sm opacity-60">Moving post...</p>}

        {deleteError && (
          <p role="alert" className="error-feedback">
            {deleteError}
          </p>
        )}
      </div>

      {showFolders && activePostId !== null && (
        <FolderDropOverlay folders={folders} isDragging />
      )}

      {showFolders && (
        <DragOverlay dropAnimation={null} adjustScale={false}>
          {activePost ? (
            <div
              style={{
                width: activePostSize?.width,
                height: activePostSize?.height,
              }}
              className="overflow-hidden border border-white/20 bg-white shadow-2xl ring-1 ring-black/10 dark:bg-gray-900"
            >
              {activePost.type === 'IMAGE' ? (
                <div className="flex h-full flex-col overflow-hidden">
                  {activePostImage && (
                    <Image
                      variants={activePostImage.variants}
                      originalUrl={activePostImage.originalUrl}
                      width={activePostImage.width}
                      height={activePostImage.height}
                      alt={activePost.title}
                      className="min-h-0 flex-1 object-cover"
                    />
                  )}

                  <div className="shrink-0 p-2">
                    <p className="truncate text-sm font-medium text-gray-900 dark:text-white">
                      {activePost.title}
                    </p>
                  </div>
                </div>
              ) : (
                <article className="h-full overflow-hidden p-4">
                  <header className="mb-3">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                      {activePost.title}
                    </h3>

                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                      {new Date(activePost.createdAt).toLocaleDateString()}
                    </p>
                  </header>

                  {activePost.thumbnail && (
                    <div className="relative mb-3 overflow-hidden rounded">
                      <Image
                        variants={activePost.thumbnail.variants}
                        originalUrl={activePost.thumbnail.originalUrl}
                        width={activePost.thumbnail.width}
                        height={activePost.thumbnail.height}
                        alt={`${activePost.title} thumbnail`}
                        className="w-full rounded object-cover"
                      />

                      {activePost.showTitleOnThumbnail && (
                        <span className="big-text absolute inset-0 top-60 flex h-0 items-center justify-center bg-black/40 p-6 font-bold text-white drop-shadow-lg text-shadow-lg/100">
                          {activePost.title}
                        </span>
                      )}
                    </div>
                  )}

                  {activePost.content && (
                    <Journal contentHtml={activePost.contentHtml ?? ''} />
                  )}

                  <span className="mt-3 inline-block text-sm underline">
                    Read journal
                  </span>
                </article>
              )}
            </div>
          ) : null}
        </DragOverlay>
      )}
    </DndContext>
  )
}

export default ContentTab
