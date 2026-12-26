import { Link } from 'react-router-dom'

import {
  TRIGGER_WARNING_CATEGORY_LABELS,
  referencesApi,
  type FolderContents,
  type FolderContentsPagination,
  type TriggerWarningCategory,
} from '../../api/index'

import { Image, Journal } from '../PostElements'
import RevealOverlay from '../posts/RevealOverlay'
import { useContentPreferences } from '../ContentPreferencesContext'
import CreateShareLink from '../references/CreateShareLink'

interface PublicProfileFolderContentsProps {
  contents: FolderContents
  pagination: FolderContentsPagination | null
  childFolderCount: number
  loadingMore: 'posts' | 'media' | null
  revealedPostIds: Set<number>
  onRevealPost: (postId: number) => void
  onLoadMore: (type: 'posts' | 'media') => void
  canDeletePrivateReferenceJournals: boolean
  onDeleteJournal: (postId: number) => void
  deletingJournalId: number | null
  canDeletePrivateReferenceMedia: boolean
  onDeleteMedia: (mediaId: string) => void
  deletingMediaId: string | null
  canDeletePrivateReferenceImages: boolean
  onDeleteImage: (postId: number) => void
  deletingImagePostId: number | null
  canCreateReferences: boolean
}

function PublicProfileFolderContents({
  contents,
  pagination,
  childFolderCount,
  loadingMore,
  revealedPostIds,
  onRevealPost,
  onLoadMore,
  canDeletePrivateReferenceJournals,
  onDeleteJournal,
  deletingJournalId,
  canDeletePrivateReferenceMedia,
  onDeleteMedia,
  deletingMediaId,
  canDeletePrivateReferenceImages,
  onDeleteImage,
  deletingImagePostId,
  canCreateReferences,
}: PublicProfileFolderContentsProps) {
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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((entry) => {
            if (entry.kind === 'post') {
              const post = entry.item
              const visibleCategories = getVisibleCategories(
                post.triggerWarningCategories,
              )

              return (
                <article
                  key={`post-${post.id}`}
                  className="bg-background border-hr-line hover:border-primary/40 flex h-fit flex-col gap-3 rounded-lg border p-3 transition-colors"
                >
                  {post.contentWarningEnabled && post.contentWarningText && (
                    <div className="rounded border border-current/20 p-2 text-sm">
                      <strong>Content warning:</strong>{' '}
                      {post.contentWarningText}
                    </div>
                  )}

                  {visibleCategories.length > 0 && (
                    <div className="rounded border border-current/20 p-2 text-sm">
                      <strong>Trigger warnings:</strong>{' '}
                      {visibleCategories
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
                    onReveal={() => onRevealPost(post.id)}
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

                  {canCreateReferences &&
                    post.type === 'IMAGE' &&
                    post.images[0] && (
                      <CreateShareLink
                        label="View image link"
                        createLabel="Create view link"
                        createdLabel="View image link created"
                        showExpiry={false}
                        create={() => referencesApi.create(post.images[0].id)}
                      />
                    )}

                  {canCreateReferences && post.type === 'JOURNAL' && (
                    <CreateShareLink
                      label="Read journal link expiry"
                      createLabel="Create journal link"
                      createdLabel="Journal link created"
                      create={(expiresIn) =>
                        referencesApi.createJournal(post.id, expiresIn)
                      }
                    />
                  )}

                  {canCreateReferences &&
                    post.type === 'IMAGE' &&
                    post.images[0] && (
                      <CreateShareLink
                        label="Download link expiry"
                        createLabel="Create download link"
                        createdLabel="Download link created"
                        create={(expiresIn) =>
                          referencesApi.createDownload(
                            post.images[0].id,
                            expiresIn,
                          )
                        }
                      />
                    )}

                  {canDeletePrivateReferenceJournals &&
                    post.type === 'JOURNAL' && (
                      <button
                        type="button"
                        className="delete"
                        disabled={deletingJournalId === post.id}
                        onClick={() => onDeleteJournal(post.id)}
                      >
                        {deletingJournalId === post.id ? 'Deleting…' : 'Delete'}
                      </button>
                    )}
                  {canDeletePrivateReferenceImages && post.type === 'IMAGE' && (
                    <button
                      type="button"
                      className="delete"
                      disabled={deletingImagePostId === post.id}
                      onClick={() => onDeleteImage(post.id)}
                    >
                      {deletingImagePostId === post.id ? 'Deleting…' : 'Delete'}
                    </button>
                  )}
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

                {canCreateReferences && (
                  <CreateShareLink
                    label="View image link"
                    createLabel="Create view link"
                    createdLabel="View image link created"
                    showExpiry={false}
                    create={() => referencesApi.create(media.id)}
                  />
                )}

                {canCreateReferences && (
                  <CreateShareLink
                    label="Download link expiry"
                    createLabel="Create download link"
                    createdLabel="Download link created"
                    create={(expiresIn) =>
                      referencesApi.createDownload(media.id, expiresIn)
                    }
                  />
                )}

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

                {canDeletePrivateReferenceMedia && (
                  <button
                    type="button"
                    className="delete"
                    disabled={deletingMediaId === media.id}
                    onClick={() => onDeleteMedia(media.id)}
                  >
                    {deletingMediaId === media.id ? 'Deleting…' : 'Delete'}
                  </button>
                )}
              </article>
            )
          })}
        </div>
      )}

      {pagination?.posts.hasMore && (
        <button
          type="button"
          onClick={() => onLoadMore('posts')}
          disabled={loadingMore !== null}
          className="cancel"
        >
          {loadingMore === 'posts' ? 'Loading...' : 'Load more posts'}
        </button>
      )}

      {pagination?.media.hasMore && (
        <button
          type="button"
          onClick={() => onLoadMore('media')}
          disabled={loadingMore !== null}
          className="cancel"
        >
          {loadingMore === 'media' ? 'Loading...' : 'Load more images'}
        </button>
      )}

      {items.length === 0 && childFolderCount === 0 && (
        <p className="py-3 text-sm opacity-60">This folder is empty.</p>
      )}
    </>
  )
}

export default PublicProfileFolderContents
