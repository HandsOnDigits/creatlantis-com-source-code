import { useState } from 'react'
import { Link } from 'react-router-dom'

import OriginalDownloadLink from '../media/OriginalDownloadLink'
import { referencesApi, type MediaReferenceExpiry } from '../../api/references'

import type { Post } from '../../api/index'
import { Image, Journal } from '../../components/PostElements'
import DraggablePost from './DraggablePost'
import PostReveal from './PostReveal'

interface ProfilePostGridProps {
  imagePosts: Post[]
  journalPosts: Post[]
  showFolders: boolean
  deletingPostId: number | null
  movingPost: boolean
  onDeletePost: (post: Post) => void
}

function ProfilePostGrid({
  imagePosts,
  journalPosts,
  showFolders,
  deletingPostId,
  movingPost,
  onDeletePost,
}: ProfilePostGridProps) {
  const [creatingReferenceKey, setCreatingReferenceKey] = useState<
    string | null
  >(null)
  const [createdReferences, setCreatedReferences] = useState<
    Record<string, string>
  >({})
  const [referenceError, setReferenceError] = useState<string | null>(null)
  const [copiedReferenceKey, setCopiedReferenceKey] = useState<string | null>(
    null,
  )
  const [journalReferenceExpiry, setJournalReferenceExpiry] =
    useState<MediaReferenceExpiry>(null)

  async function handleCreateReference(
    key: string,
    create: () => Promise<{ data: { url: string } }>,
  ) {
    if (creatingReferenceKey !== null) return

    setCreatingReferenceKey(key)
    setReferenceError(null)

    try {
      const response = await create()

      setCreatedReferences((current) => ({
        ...current,
        [key]: response.data.url,
      }))
    } catch (error) {
      console.error('Failed to create reference:', error)
      setReferenceError(
        error instanceof Error ? error.message : 'Could not create reference.',
      )
    } finally {
      setCreatingReferenceKey(null)
    }
  }

  async function handleCopyReference(key: string) {
    const url = createdReferences[key]

    if (!url) return

    try {
      await navigator.clipboard.writeText(url)
      setCopiedReferenceKey(key)
    } catch (error) {
      console.error('Failed to copy reference:', error)
      setReferenceError('Could not copy the reference link.')
    }
  }

  return (
    <>
      {/* Images */}
      {/* Images */}
      <section className="bg-bg overflow-x-scroll overflow-y-hidden">
        <div className="bg-background-blend">
          <h2 className="mb-4 text-2xl font-bold">Images</h2>

          <div className="border-hr-line border-t" />

          <div className="p-4">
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

                  const referenceKey = `media:${firstImage.id}`
                  const referenceUrl = createdReferences[referenceKey]

                  return (
                    <DraggablePost
                      key={post.id}
                      postId={post.id}
                      disabled={!showFolders}
                    >
                      <PostReveal
                        contentWarningEnabled={post.contentWarningEnabled}
                        contentWarningText={post.contentWarningText}
                        contentBlurEnabled={post.contentBlurEnabled}
                        triggerWarningCategories={
                          post.triggerWarningCategories ?? []
                        }
                      >
                        <div className="flex flex-col overflow-hidden rounded border border-current/10">
                          <Link
                            to={`/posts/${post.publicId}`}
                            className="group flex flex-col justify-center overflow-hidden"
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
                            <div className="flex flex-wrap gap-2 p-2 pt-0">
                              <OriginalDownloadLink mediaId={firstImage.id} />

                              <button
                                type="button"
                                onPointerDown={(event) =>
                                  event.stopPropagation()
                                }
                                onClick={(event) => {
                                  event.stopPropagation()
                                  void handleCreateReference(referenceKey, () =>
                                    referencesApi.create(firstImage.id),
                                  )
                                }}
                                disabled={
                                  creatingReferenceKey !== null ||
                                  Boolean(referenceUrl) ||
                                  movingPost
                                }
                                className="edit"
                              >
                                {creatingReferenceKey === referenceKey
                                  ? 'Creating...'
                                  : referenceUrl
                                    ? 'Reference created'
                                    : 'Create reference'}
                              </button>

                              <button
                                type="button"
                                onPointerDown={(event) =>
                                  event.stopPropagation()
                                }
                                onClick={(event) => {
                                  event.stopPropagation()
                                  onDeletePost(post)
                                }}
                                disabled={deletingPostId !== null || movingPost}
                                className="delete"
                              >
                                {deletingPostId === post.id
                                  ? 'Deleting...'
                                  : 'Delete'}
                              </button>
                            </div>
                          )}

                          {referenceUrl && (
                            <div className="flex flex-col gap-2 px-2 pb-2">
                              <input
                                type="text"
                                readOnly
                                value={referenceUrl}
                                aria-label="Created reference URL"
                                onClick={(event) => event.stopPropagation()}
                                className="bg-background-blend border-style"
                              />

                              <button
                                type="button"
                                onPointerDown={(event) =>
                                  event.stopPropagation()
                                }
                                onClick={(event) => {
                                  event.stopPropagation()
                                  void handleCopyReference(referenceKey)
                                }}
                                className="self-start text-xs underline transition-opacity hover:opacity-60"
                              >
                                {copiedReferenceKey === referenceKey
                                  ? 'Copied!'
                                  : 'Copy reference link'}
                              </button>
                            </div>
                          )}
                        </div>
                      </PostReveal>
                    </DraggablePost>
                  )
                })}
              </div>
            )}

            {referenceError && (
              <p role="alert" className="error-feedback mt-3">
                {referenceError}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Journals */}
      <section className="bg-bg overflow-x-scroll overflow-y-hidden">
        <div className="bg-background-blend">
          <h2 className="mb-4 text-2xl font-bold">Journals</h2>

          <div className="border-hr-line border-t" />

          <div className="p-4">
            {journalPosts.length === 0 ? (
              <p className="text-sm opacity-60">
                No journal entries published yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {journalPosts.map((post) => {
                  const referenceKey = `journal:${post.id}`
                  const referenceUrl = createdReferences[referenceKey]

                  return (
                    <DraggablePost
                      key={post.id}
                      postId={post.id}
                      disabled={!showFolders}
                      className="flex flex-col"
                    >
                      <PostReveal
                        contentWarningEnabled={post.contentWarningEnabled}
                        contentWarningText={post.contentWarningText}
                        contentBlurEnabled={post.contentBlurEnabled}
                        triggerWarningCategories={
                          post.triggerWarningCategories ?? []
                        }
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

                          {showFolders && (
                            <div className="mt-4 flex flex-wrap items-center gap-2">
                              <select
                                value={journalReferenceExpiry ?? '7d'}
                                onChange={(event) =>
                                  setJournalReferenceExpiry(
                                    (event.target.value ||
                                      null) as MediaReferenceExpiry,
                                  )
                                }
                                disabled={Boolean(referenceUrl) || movingPost}
                                aria-label="Journal reference expiration"
                                className="bg-background-blend"
                              >
                                <option value="1h">1 hour</option>
                                <option value="24h">24 hours</option>
                                <option value="7d">7 days</option>
                                <option value="">Never expires</option>
                              </select>

                              <button
                                type="button"
                                onPointerDown={(event) =>
                                  event.stopPropagation()
                                }
                                onClick={(event) => {
                                  event.stopPropagation()
                                  void handleCreateReference(referenceKey, () =>
                                    referencesApi.createJournal(
                                      post.id,
                                      journalReferenceExpiry,
                                    ),
                                  )
                                }}
                                disabled={
                                  creatingReferenceKey !== null ||
                                  Boolean(referenceUrl) ||
                                  movingPost
                                }
                                className="edit"
                              >
                                {creatingReferenceKey === referenceKey
                                  ? 'Creating...'
                                  : referenceUrl
                                    ? 'Reference created'
                                    : 'Create reference'}
                              </button>

                              {showFolders && (
                                <button
                                  type="button"
                                  onPointerDown={(event) =>
                                    event.stopPropagation()
                                  }
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    onDeletePost(post)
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
                              )}
                            </div>
                          )}

                          {referenceUrl && (
                            <div className="mt-2 flex flex-col gap-2">
                              <input
                                type="text"
                                readOnly
                                value={referenceUrl}
                                aria-label="Created journal reference URL"
                                onClick={(event) => event.stopPropagation()}
                                className="bg-background-blend border-style"
                              />

                              <button
                                type="button"
                                onPointerDown={(event) =>
                                  event.stopPropagation()
                                }
                                onClick={(event) => {
                                  event.stopPropagation()
                                  void handleCopyReference(referenceKey)
                                }}
                                className="self-start text-xs underline transition-opacity hover:opacity-60"
                              >
                                {copiedReferenceKey === referenceKey
                                  ? 'Copied!'
                                  : 'Copy reference link'}
                              </button>
                            </div>
                          )}
                        </article>
                      </PostReveal>
                    </DraggablePost>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  )
}

export default ProfilePostGrid
