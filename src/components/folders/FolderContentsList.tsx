import {
  type Folder,
  type FolderPost,
  type FolderMedia as FolderMediaItem,
  type FolderContentsPagination,
} from '../../api/index'

import { HorizontalHR } from '../HRLines'

import { Image, Journal } from '../PostElements'

import OriginalDownloadLink from '../media/OriginalDownloadLink'
import CreateShareLink from '../references/CreateShareLink'
import { referencesApi } from '../../api/references'

interface FolderContentsListProps {
  posts: FolderPost[]
  media: FolderMediaItem[]
  folders: Folder[]
  selectedFolderId: string
  pagination: FolderContentsPagination | null
  postsPage: number
  mediaPage: number
  contentsLoading: boolean
  uploadingMedia: boolean
  mediaUploadStatus: string
  onUploadMedia: (file: File) => void
  postMoveDestinations: Record<number, string>
  movingPostId: number | null
  onDestinationChange: (postId: number, destinationId: string) => void
  onMovePost: (postId: number) => void
  onPostsPageChange: (page: number) => void
  onMediaPageChange: (page: number) => void
  creatingFolderForPostId: number | null
  inlineFolderName: string
  creatingInlineFolder: boolean
  onInlineFolderNameChange: (name: string) => void
  onCreateFolderRequest: (postId: number) => void
  onCreateFolderForPost: (postId: number) => void
  deletingPostId: number | null
  deletingMediaId: string | null
  onDeletePost: (post: FolderPost) => void
  onDeleteMedia: (item: FolderMediaItem) => void
}

type FolderContentItem =
  { kind: 'post'; item: FolderPost } | { kind: 'media'; item: FolderMediaItem }

function FolderContentsList({
  posts,
  media,
  folders,
  selectedFolderId,
  pagination,
  postsPage,
  mediaPage,
  contentsLoading,
  uploadingMedia,
  mediaUploadStatus,
  onUploadMedia,
  postMoveDestinations,
  movingPostId,
  onDestinationChange,
  onMovePost,
  onPostsPageChange,
  onMediaPageChange,
  creatingFolderForPostId,
  inlineFolderName,
  creatingInlineFolder,
  onInlineFolderNameChange,
  onCreateFolderRequest,
  onCreateFolderForPost,
  deletingPostId,
  deletingMediaId,
  onDeletePost,
  onDeleteMedia,
}: FolderContentsListProps) {
  const items: FolderContentItem[] = [
    ...posts.map((item) => ({ kind: 'post' as const, item })),
    ...media.map((item) => ({ kind: 'media' as const, item })),
  ].sort(
    (a, b) =>
      new Date(b.item.createdAt).getTime() -
      new Date(a.item.createdAt).getTime(),
  )

  return (
    <section>
      <h3 className="font-semibold">Contents</h3>
      <HorizontalHR />

      <div className="flex flex-wrap items-center gap-3 py-3">
        <label className="bg-primary text-primary-foreground cursor-pointer rounded-md px-4 py-2 text-sm font-medium transition-opacity hover:opacity-90">
          {uploadingMedia ? 'Uploading...' : 'Upload media'}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            disabled={uploadingMedia}
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) onUploadMedia(file)
              event.target.value = ''
            }}
          />
        </label>

        {mediaUploadStatus && (
          <p className="text-sm opacity-60">{mediaUploadStatus}</p>
        )}
      </div>

      {items.length === 0 ? (
        <p className="py-3 text-sm opacity-60">This folder is empty.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((entry) => {
            if (entry.kind === 'post') {
              const post = entry.item

              return (
                <article
                  key={`post-${post.id}`}
                  className="bg-background border-style hover:border-primary/40 flex min-w-0 flex-col gap-3 p-4 transition-colors"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="min-w-0 font-semibold">
                      {post.title || 'Untitled post'}
                    </h4>
                  </div>

                  <p className="text-xs opacity-50">
                    {post.type} ·{' '}
                    {new Date(post.createdAt).toLocaleDateString()}
                  </p>

                  {post.type === 'IMAGE' && post.images[0] && (
                    <>
                      <div>
                        <Image
                          variants={post.images[0].variants}
                          originalUrl={post.images[0].originalUrl}
                          width={post.images[0].width}
                          height={post.images[0].height}
                          alt={post.title || 'Post image'}
                        />
                      </div>

                      <OriginalDownloadLink mediaId={post.images[0].id} />

                      <CreateShareLink
                        label="View image link"
                        createLabel="Create view link"
                        createdLabel="View image link created"
                        showExpiry={false}
                        disabled={movingPostId !== null}
                        create={() => referencesApi.create(post.images[0].id)}
                      />
                    </>
                  )}

                  {post.type === 'JOURNAL' && post.content && (
                    <div className="line-clamp-5">
                      <Journal contentHtml={post.contentHtml ?? ''} />
                    </div>
                  )}

                  {post.type === 'JOURNAL' && (
                    <CreateShareLink
                      label="Read journal link expiry"
                      createLabel="Create journal link"
                      createdLabel="Journal link created"
                      disabled={movingPostId !== null}
                      create={(expiresIn) =>
                        referencesApi.createJournal(post.id, expiresIn)
                      }
                    />
                  )}

                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                    <select
                      value={postMoveDestinations[post.id] ?? selectedFolderId}
                      onChange={(event) => {
                        const value = event.target.value

                        if (value === '__create_folder__') {
                          onCreateFolderRequest(post.id)
                          return
                        }

                        onDestinationChange(post.id, value)
                      }}
                      disabled={movingPostId !== null}
                      className="bg-background-blend min-w-0 flex-1"
                    >
                      <option value={selectedFolderId}>Current folder</option>
                      <option value="">Root folder</option>
                      <option value="__create_folder__">
                        + Create new folder…
                      </option>

                      {folders
                        .filter((folder) => folder.id !== selectedFolderId)
                        .map((folder) => (
                          <option key={folder.id} value={folder.id}>
                            {folder.name}
                          </option>
                        ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => onMovePost(post.id)}
                      disabled={
                        movingPostId !== null ||
                        (postMoveDestinations[post.id] ?? selectedFolderId) ===
                          selectedFolderId
                      }
                      className="cancel"
                    >
                      {movingPostId === post.id ? 'Moving...' : 'Move'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeletePost(post)}
                      disabled={
                        deletingPostId !== null ||
                        deletingMediaId !== null ||
                        movingPostId !== null
                      }
                      className="delete"
                    >
                      {deletingPostId === post.id
                        ? 'Deleting...'
                        : 'Delete permanently'}
                    </button>
                  </div>

                  {creatingFolderForPostId === post.id && (
                    <div className="bg-background-blend flex flex-col gap-2 rounded-lg border border-white/10 p-3">
                      <input
                        value={inlineFolderName}
                        onChange={(event) =>
                          onInlineFolderNameChange(event.target.value)
                        }
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            onCreateFolderForPost(post.id)
                          }
                        }}
                        placeholder="New folder name"
                        disabled={creatingInlineFolder}
                        className="border-hr-line bg-background w-full rounded-lg border p-2 text-sm"
                      />

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => onCreateFolderForPost(post.id)}
                          disabled={
                            !inlineFolderName.trim() || creatingInlineFolder
                          }
                          className="cancel"
                        >
                          {creatingInlineFolder
                            ? 'Creating...'
                            : 'Create folder'}
                        </button>

                        <button
                          type="button"
                          onClick={() => onCreateFolderRequest(-1)}
                          disabled={creatingInlineFolder}
                          className="cancel"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              )
            }

            const item = entry.item
            const preview = item.variants.find(
              (variant) => variant.format === 'WEBP',
            )

            return (
              <article
                key={`media-${item.id}`}
                className="bg-background-blend border-hr-line hover:border-primary/40 flex min-w-0 flex-col gap-2 rounded-lg border p-3 transition-colors"
              >
                {preview ? (
                  <img
                    src={preview.url}
                    alt={item.originalFilename}
                    loading="lazy"
                    className="aspect-square w-full rounded-md object-cover"
                  />
                ) : (
                  <div className="bg-background-blend flex aspect-square items-center justify-center text-xs opacity-50">
                    No preview
                  </div>
                )}

                <p
                  className="truncate text-sm font-medium"
                  title={item.originalFilename}
                >
                  {item.originalFilename}
                </p>

                {item.width && item.height && (
                  <p className="text-xs opacity-50">
                    {item.width} × {item.height}
                  </p>
                )}

                <p className="mt-auto text-xs opacity-50">
                  Media · {new Date(item.createdAt).toLocaleDateString()}
                </p>

                <OriginalDownloadLink mediaId={item.id} />

                <CreateShareLink
                  label="View image link"
                  createLabel="Create view link"
                  createdLabel="View image link created"
                  showExpiry={false}
                  disabled={
                    movingPostId !== null ||
                    deletingPostId !== null ||
                    deletingMediaId !== null
                  }
                  create={() => referencesApi.create(item.id)}
                />

                <button
                  type="button"
                  onClick={() => onDeleteMedia(item)}
                  disabled={
                    deletingMediaId !== null ||
                    deletingPostId !== null ||
                    movingPostId !== null
                  }
                  className="delete"
                >
                  {deletingMediaId === item.id
                    ? 'Deleting...'
                    : 'Delete permanently'}
                </button>
              </article>
            )
          })}
        </div>
      )}

      {pagination && (
        <div className="mt-4 flex flex-col gap-3">
          <div className="flex flex-col items-center gap-3">
            <span className="font-medium">Posts</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onPostsPageChange(Math.max(1, postsPage - 1))}
                disabled={postsPage === 1 || contentsLoading}
                className="edit"
              >
                Previous
              </button>
              <span className="opacity-60">Page {pagination.posts.page}</span>
              <button
                type="button"
                onClick={() => onPostsPageChange(postsPage + 1)}
                disabled={!pagination.posts.hasMore || contentsLoading}
                className="edit"
              >
                Next
              </button>
            </div>
          </div>

          <div className="flex flex-col items-center gap-3">
            <span className="font-medium">Media</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onMediaPageChange(Math.max(1, mediaPage - 1))}
                disabled={mediaPage === 1 || contentsLoading}
                className="edit"
              >
                Previous
              </button>
              <span className="opacity-60">Page {pagination.media.page}</span>
              <button
                type="button"
                onClick={() => onMediaPageChange(mediaPage + 1)}
                disabled={!pagination.media.hasMore || contentsLoading}
                className="edit"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

export default FolderContentsList
