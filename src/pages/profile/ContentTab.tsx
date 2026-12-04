import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import {
  DndContext,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  useDraggable,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'

import { Image, Journal } from '../../components/PostElements'
import { foldersApi, postsApi, type Folder, type Post } from '../../api'

import { HorizontalHR } from '../../components/HRLines'
import ProfileFolders from '../../components/folders/ProfileFolders'
import FolderDropOverlay from '../../components/folders/FolderDropOverlay'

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
        cursor: disabled ? 'default' : 'grab',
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
  onLoadMore: () => void
  onPostMoved: (postId: number) => void
  emptyMessage?: string
}

function ContentTab({
  posts,
  loading,
  hasMore,
  showFolders = false,
  onLoadMore,
  onPostMoved,
  emptyMessage = 'No published content yet.',
}: ContentTabProps) {
  const imagePosts = posts.filter((post) => post.type === 'IMAGE')
  const journalPosts = posts.filter((post) => post.type === 'JOURNAL')

  const hasPosts = posts.length > 0
  const showPostLoading = loading && !hasPosts

  const [folders, setFolders] = useState<Folder[]>([])
  const [activePostId, setActivePostId] = useState<number | null>(null)
  const [movingPost, setMovingPost] = useState(false)
  const [moveError, setMoveError] = useState<string | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
  )

  useEffect(() => {
    if (!showFolders) return

    let cancelled = false

    foldersApi
      .list()
      .then((response) => {
        if (!cancelled) setFolders(response.data)
      })
      .catch(() => {
        if (!cancelled) {
          setMoveError('Could not load folders for drag and drop.')
        }
      })

    return () => {
      cancelled = true
    }
  }, [showFolders])

  function handleDragStart(event: DragStartEvent) {
    const postId = event.active.data.current?.postId

    if (typeof postId === 'number') {
      setActivePostId(postId)
      setMoveError(null)
    }
  }

  async function handleDragEnd(event: DragEndEvent) {
    const postId = event.active.data.current?.postId
    const folderId = event.over?.data.current?.folderId

    setActivePostId(null)

    if (typeof postId !== 'number' || typeof folderId !== 'string') {
      return
    }

    setMovingPost(true)
    setMoveError(null)

    try {
      await postsApi.update(postId, { folderId })
      onPostMoved(postId)
    } catch (error) {
      console.error('Failed to move post into folder:', error)
      setMoveError('Could not move the post. Please try again.')
    } finally {
      setMovingPost(false)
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
        {showPostLoading ? (
          <p className="text-sm opacity-60">Loading content...</p>
        ) : !hasPosts ? (
          <p className="text-sm opacity-60">{emptyMessage}</p>
        ) : (
          <>
            {/* Images */}
            <section className="bg-background-blend overflow-x-scroll overflow-y-hidden">
              <h2 className="mb-4 text-2xl font-bold">Images</h2>

              <HorizontalHR />

              {imagePosts.length === 0 ? (
                <p className="text-sm opacity-60">No images published yet.</p>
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
                        <Link
                          to={`/posts/${post.id}`}
                          className="group flex flex-col justify-center overflow-hidden rounded border border-current/10"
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
                      </DraggablePost>
                    )
                  })}
                </div>
              )}
            </section>

            {/* Journals */}
            <section className="bg-background-blend overflow-x-scroll overflow-y-hidden">
              <h2 className="mb-4 text-2xl font-bold">Journals</h2>

              <HorizontalHR />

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
                    >
                      <article className="rounded border border-current/10 p-4">
                        <header className="mb-3">
                          <Link
                            to={`/posts/${post.id}`}
                            className="text-lg font-bold transition-opacity hover:opacity-60"
                          >
                            {post.title}
                          </Link>

                          <p className="mt-1 text-xs opacity-50">
                            {new Date(post.createdAt).toLocaleDateString()}
                          </p>
                        </header>

                        {post.content && (
                          <Journal contentHtml={post.contentHtml ?? ''} />
                        )}

                        <Link
                          to={`/posts/${post.id}`}
                          className="mt-3 inline-block text-sm underline transition-opacity hover:opacity-60"
                        >
                          Read journal
                        </Link>
                      </article>
                    </DraggablePost>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {showFolders && <ProfileFolders />}

        {hasMore && (
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loading}
            className="self-start rounded border border-current/20 px-4 py-2 text-sm transition-opacity hover:opacity-60 disabled:opacity-40"
          >
            {loading ? 'Loading...' : 'Load more'}
          </button>
        )}

        {movingPost && <p className="text-sm opacity-60">Moving post...</p>}

        {moveError && (
          <p role="alert" className="text-sm text-red-500">
            {moveError}
          </p>
        )}
      </div>

      <FolderDropOverlay folders={folders} isDragging={activePostId !== null} />
    </DndContext>
  )
}

export default ContentTab
