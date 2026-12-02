import { Link } from 'react-router-dom'
import { Image, Journal } from '../../components/PostElements'
import type { Post } from '../../api'

import { HorizontalHR } from '../../components/HRLines'

interface ContentTabProps {
  posts: Post[]
  loading: boolean
  hasMore: boolean
  onLoadMore: () => void
  emptyMessage?: string
}

function ContentTab({
  posts,
  loading,
  hasMore,
  onLoadMore,
  emptyMessage = 'No published content yet.',
}: ContentTabProps) {
  const imagePosts = posts.filter((post) => post.type === 'IMAGE')
  const journalPosts = posts.filter((post) => post.type === 'JOURNAL')

  if (loading && posts.length === 0) {
    return <p className="text-sm opacity-60">Loading content...</p>
  }

  if (posts.length === 0) {
    return <p className="text-sm opacity-60">{emptyMessage}</p>
  }

  return (
    <div className="flex flex-col gap-12 p-6">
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
                (firstImage.variants.length === 0 && !firstImage.originalUrl)
              ) {
                return null
              }

              return (
                <Link
                  key={post.id}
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
                    <p className="truncate text-sm font-medium">{post.title}</p>
                  </div>
                </Link>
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
              <article
                key={post.id}
                className="rounded border border-current/10 p-4"
              >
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
            ))}
          </div>
        )}
      </section>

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
    </div>
  )
}

export default ContentTab
