import { useEffect, useState } from 'react'

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'

import { Image, Journal } from '../../components/PostElements'
import { foldersApi, postsApi, type Folder, type Post } from '../../api/index'
import { ApiError } from '../../api/client'

import NavTabs from '../../components/NavTabs'
import ProfileFolders from '../../components/folders/ProfileFolders'
import FolderDropOverlay from '../../components/folders/FolderDropOverlay'
import PublicProfileFolders from '../../components/folders/PublicProfileFolders'
import ProfilePostGrid from '../../components/posts/ProfilePostGrid'
import AddPostToFolderDialog from '../../components/folders/AddPostToFolderDialog'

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

  useEffect(() => {
    if (activePostId === null) return

    const previousTouchAction = document.body.style.touchAction
    document.body.style.touchAction = 'none'

    return () => {
      document.body.style.touchAction = previousTouchAction
    }
  }, [activePostId])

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
      autoScroll={false}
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
          <PublicProfileFolders username={username} ownerMode={showFolders} />
        )}

        {isOrganizing && <ProfileFolders refreshKey={folderRefreshKey} />}

        {showPostLoading ? (
          <p className="text-sm opacity-60">Loading content...</p>
        ) : !hasPosts ? (
          !isOrganizing && <p className="text-sm opacity-60">{emptyMessage}</p>
        ) : isOrganizing ? (
          ''
        ) : (
          <ProfilePostGrid
            imagePosts={imagePosts}
            journalPosts={journalPosts}
            showFolders={showFolders}
            deletingPostId={deletingPostId}
            movingPost={movingPost}
            onDeletePost={handleDeletePost}
          />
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

        <AddPostToFolderDialog
          open={showFolders && showAddToFolderDialog}
          folders={folders}
          showCreateFolderForm={showCreateFolderForm}
          newFolderName={newFolderName}
          newFolderParentId={newFolderParentId}
          creatingFolder={creatingFolder}
          movingPost={movingPost}
          moveError={moveError}
          onClose={() => {
            if (movingPost || creatingFolder) return
            setShowAddToFolderDialog(false)
            setShowCreateFolderForm(false)
            setPostToAddToFolderId(null)
            setNewFolderName('')
            setNewFolderParentId('')
          }}
          onCreateFolder={() => void handleCreateFolderInDialog()}
          onAddPostToFolder={(folderId) => void handleAddPostToFolder(folderId)}
          onShowCreateFolderForm={() => setShowCreateFolderForm(true)}
          onBack={() => {
            setShowCreateFolderForm(false)
            setNewFolderName('')
            setNewFolderParentId('')
          }}
          onNewFolderNameChange={setNewFolderName}
          onNewFolderParentChange={setNewFolderParentId}
        />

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
