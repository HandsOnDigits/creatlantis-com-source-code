import { Link } from 'react-router-dom'

import OriginalDownloadLink from '../media/OriginalDownloadLink'
import CreateShareLink from '../references/CreateShareLink'
import { referencesApi } from '../../api/references'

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
  return (
    <>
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
                            <div className="flex flex-col gap-3 p-2 pt-0">
                              <OriginalDownloadLink mediaId={firstImage.id} />

                              <div
                                onPointerDown={(event) =>
                                  event.stopPropagation()
                                }
                                onClick={(event) => event.stopPropagation()}
                              >
                                <CreateShareLink
                                  label="View image link"
                                  createLabel="Create view link"
                                  createdLabel="View image link created"
                                  showExpiry={false}
                                  disabled={movingPost}
                                  create={() =>
                                    referencesApi.create(firstImage.id)
                                  }
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      </PostReveal>

                      <button
                        type="button"
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={(event) => {
                          event.stopPropagation()
                          onDeletePost(post)
                        }}
                        disabled={deletingPostId !== null || movingPost}
                        className="delete mt-4"
                      >
                        {deletingPostId === post.id ? 'Deleting...' : 'Delete'}
                      </button>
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

          <div className="border-hr-line border-t" />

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
                          <div className="mt-4 flex flex-col items-start gap-3">
                            <div
                              className="w-full"
                              onPointerDown={(event) => event.stopPropagation()}
                              onClick={(event) => event.stopPropagation()}
                            >
                              <CreateShareLink
                                label="Read journal link expiry"
                                createLabel="Create journal link"
                                createdLabel="Journal link created"
                                disabled={movingPost}
                                create={(expiresIn) =>
                                  referencesApi.createJournal(
                                    post.id,
                                    expiresIn,
                                  )
                                }
                              />
                            </div>
                          </div>
                        )}
                      </article>
                    </PostReveal>

                    <button
                      type="button"
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation()
                        onDeletePost(post)
                      }}
                      disabled={deletingPostId !== null || movingPost}
                      className="delete mt-4"
                    >
                      {deletingPostId === post.id ? 'Deleting...' : 'Delete'}
                    </button>
                  </DraggablePost>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  )
}

export default ProfilePostGrid
