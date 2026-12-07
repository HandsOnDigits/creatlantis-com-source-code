import type {
  Folder,
  FolderPost,
  FolderContentsPagination,
} from '../../api/index'
import { HorizontalHR } from '../HRLines'

interface FolderPostsProps {
  posts: FolderPost[]
  folders: Folder[]
  selectedFolderId: string
  pagination: FolderContentsPagination | null
  contentsLoading: boolean
  postMoveDestinations: Record<number, string>
  movingPostId: number | null
  onDestinationChange: (postId: number, destinationId: string) => void
  onMovePost: (postId: number) => void
  onPageChange: (page: number) => void
}

function FolderPosts({
  posts,
  folders,
  selectedFolderId,
  pagination,
  contentsLoading,
  postMoveDestinations,
  movingPostId,
  onDestinationChange,
  onMovePost,
  onPageChange,
}: FolderPostsProps) {
  return (
    <section>
      <h3 className="font-semibold">Posts</h3>
      <HorizontalHR />

      {posts.length === 0 ? (
        <p className="py-3 text-sm opacity-60">No posts in this folder.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {posts.map((post) => (
            <article
              key={post.id}
              className="bg-background border-hr-line hover:border-primary/40 flex flex-col gap-3 rounded-lg border p-4 transition-colors"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="min-w-0 font-semibold">
                  {post.title || 'Untitled post'}
                </h4>

                <span className="bg-background-blend shrink-0 rounded-full px-2.5 py-1 text-xs opacity-75">
                  {post.publicationStatus.replaceAll('_', ' ')}
                </span>
              </div>

              <p className="text-xs opacity-50">
                {post.type} Â· {new Date(post.createdAt).toLocaleDateString()}
              </p>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <select
                  value={postMoveDestinations[post.id] ?? selectedFolderId}
                  onChange={(event) =>
                    onDestinationChange(post.id, event.target.value)
                  }
                  disabled={movingPostId !== null}
                  className="bg-background-blend min-w-0 flex-1"
                >
                  <option value={selectedFolderId}>Current folder</option>
                  <option value="">Root folder</option>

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
              </div>
            </article>
          ))}
        </div>
      )}

      {pagination && (
        <div className="mt-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, pagination.posts.page - 1))}
            disabled={pagination.posts.page === 1 || contentsLoading}
            className="cancel"
          >
            Previous
          </button>

          <span className="text-xs opacity-60">
            Page {pagination.posts.page}
          </span>

          <button
            type="button"
            onClick={() => onPageChange(pagination.posts.page + 1)}
            disabled={!pagination.posts.hasMore || contentsLoading}
            className="cancel"
          >
            Next
          </button>
        </div>
      )}
    </section>
  )
}

export default FolderPosts
