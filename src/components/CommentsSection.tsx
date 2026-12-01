import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '../AuthContext'
import { commentsApi, type Comment } from '../api'

import ReportDialog from './reports/ReportDialog'
import Favorite from './Favorite'
import { HorizontalHR } from './HRLines'

import RichContent from './RichContent'

// Images
import reportIcon from '../assets/images/icons/reportIcon.webp'
import commentIcon from '../assets/images/icons/commentIcon.webp'

type CommentsTarget =
  | {
      type: 'profile'
      username: string
      ownerId: number
    }
  | {
      type: 'post'
      postId: number
      ownerId: number
    }

interface CommentsSectionProps {
  target: CommentsTarget
}

function formatDate(value: string) {
  return new Date(value).toLocaleString()
}

export default function CommentsSection({ target }: CommentsSectionProps) {
  const { user } = useAuth()

  const [comments, setComments] = useState<Comment[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)

  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [content, setContent] = useState('')
  const [sending, setSending] = useState(false)

  const [replyingTo, setReplyingTo] = useState<number | null>(null)
  const [replyContent, setReplyContent] = useState('')

  const [editingId, setEditingId] = useState<number | null>(null)
  const [editContent, setEditContent] = useState('')

  const [busyIds, setBusyIds] = useState<number[]>([])
  const [reportingCommentId, setReportingCommentId] = useState<number | null>(
    null,
  )
  const [reportedIds, setReportedIds] = useState<number[]>([])

  const isOwner = target.type === 'profile' && user?.id === target.ownerId

  const loadComments = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)

      const response =
        target.type === 'profile'
          ? await commentsApi.listProfile(target.username, 1, 20, 'newest')
          : await commentsApi.listPost(target.postId, 1, 20, 'newest')

      setComments(response.data.comments)
      setPage(response.data.pagination.page)
      setHasMore(response.data.pagination.hasMore)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load comments.')
    } finally {
      setLoading(false)
    }
  }, [target])

  useEffect(() => {
    void loadComments()
  }, [loadComments])

  async function loadMore() {
    if (loadingMore || !hasMore) return

    try {
      setLoadingMore(true)

      const response =
        target.type === 'profile'
          ? await commentsApi.listProfile(
              target.username,
              page + 1,
              20,
              'newest',
            )
          : await commentsApi.listPost(target.postId, page + 1, 20, 'newest')

      setComments((current) => [...current, ...response.data.comments])

      setPage(response.data.pagination.page)
      setHasMore(response.data.pagination.hasMore)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load more comments.',
      )
    } finally {
      setLoadingMore(false)
    }
  }

  async function submitComment() {
    const trimmed = content.trim()

    if (!trimmed || sending) return

    try {
      setSending(true)
      setError(null)

      if (target.type === 'profile') {
        await commentsApi.createProfile(target.username, trimmed)
      } else {
        await commentsApi.createPost(target.postId, trimmed)
      }

      setContent('')
      await loadComments()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post comment.')
    } finally {
      setSending(false)
    }
  }

  async function submitReply(parentId: number) {
    const trimmed = replyContent.trim()

    if (!trimmed || sending) return

    try {
      setSending(true)
      setError(null)

      if (target.type === 'profile') {
        await commentsApi.createProfile(target.username, trimmed, parentId)
      } else {
        await commentsApi.createPost(target.postId, trimmed, parentId)
      }

      setReplyContent('')
      setReplyingTo(null)
      await loadComments()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post reply.')
    } finally {
      setSending(false)
    }
  }

  async function saveEdit(commentId: number) {
    const trimmed = editContent.trim()

    if (!trimmed) return

    try {
      setBusyIds((current) => [...current, commentId])
      setError(null)

      await commentsApi.update(commentId, trimmed)

      setEditingId(null)
      setEditContent('')
      await loadComments()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to edit comment.')
    } finally {
      setBusyIds((current) => current.filter((id) => id !== commentId))
    }
  }

  async function deleteComment(commentId: number) {
    if (!window.confirm('Delete this comment?')) return

    try {
      setBusyIds((current) => [...current, commentId])
      setError(null)

      await commentsApi.delete(commentId)
      await loadComments()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete comment.')
    } finally {
      setBusyIds((current) => current.filter((id) => id !== commentId))
    }
  }

  async function toggleLike(comment: Comment) {
    if (!user || busyIds.includes(comment.id)) return

    try {
      setBusyIds((current) => [...current, comment.id])

      if (comment.likedByMe) {
        await commentsApi.unlike(comment.id)
      } else {
        await commentsApi.like(comment.id)
      }

      setComments((current) =>
        current.map((root) => {
          if (root.id === comment.id) {
            return {
              ...root,
              likedByMe: !root.likedByMe,
              likeCount: root.likeCount + (root.likedByMe ? -1 : 1),
            }
          }

          return {
            ...root,
            replies: root.replies.map((reply) =>
              reply.id === comment.id
                ? {
                    ...reply,
                    likedByMe: !reply.likedByMe,
                    likeCount: reply.likeCount + (reply.likedByMe ? -1 : 1),
                  }
                : reply,
            ),
          }
        }),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update like.')
    } finally {
      setBusyIds((current) => current.filter((id) => id !== comment.id))
    }
  }

  function renderComment(comment: Comment, isReply = false) {
    const isAuthor = user?.id === comment.author.id
    const canDelete = isAuthor || isOwner
    const isBusy = busyIds.includes(comment.id)

    return (
      <article
        key={comment.id}
        className={`border-b border-current/10 py-4 ${
          isReply ? 'ml-6 pl-4 sm:ml-10' : ''
        }`}
      >
        <div className="bg-background-blend border-style flex items-start gap-3 p-2">
          <Link
            to={`/profile/${encodeURIComponent(comment.author.username)}`}
            className="shrink-0"
          >
            {comment.author.avatarUrl ? (
              <img src={comment.author.avatarUrl} className="size-10" />
            ) : (
              <div className="flex size-10 items-center justify-center rounded-full bg-current/10 text-sm">
                {comment.author.username.charAt(0).toUpperCase()}
              </div>
            )}
          </Link>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Link
                to={`/profile/${encodeURIComponent(comment.author.username)}`}
                className="font-semibold hover:underline"
              >
                {comment.author.username}
              </Link>

              <time dateTime={comment.createdAt} className="text-xs opacity-50">
                {formatDate(comment.createdAt)}
              </time>

              {comment.editedAt && !comment.isDeleted && (
                <span className="text-xs opacity-50">(edited)</span>
              )}
            </div>

            {comment.isDeleted ? (
              <p className="mt-2 text-sm italic opacity-50">
                This comment has been deleted.
              </p>
            ) : editingId === comment.id ? (
              <div className="mt-2 flex flex-col gap-2">
                <textarea
                  value={editContent}
                  onChange={(event) => setEditContent(event.target.value)}
                  maxLength={10000}
                  rows={3}
                  className="w-full rounded border border-current/20 bg-transparent p-3"
                />

                <div className="flex gap-2">
                  <button
                    type="button"
                    className="submit"
                    disabled={!editContent.trim() || isBusy}
                    onClick={() => void saveEdit(comment.id)}
                  >
                    Save
                  </button>

                  <button
                    type="button"
                    className="cancel"
                    onClick={() => setEditingId(null)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-2 flex">
                <RichContent html={comment.contentHtml} />

                {/* Report icon */}
                {user && !isAuthor && (
                  <button
                    type="button"
                    disabled={isBusy || reportedIds.includes(comment.id)}
                    onClick={() => setReportingCommentId(comment.id)}
                    className="w-fit hover:opacity-50"
                    title="Report"
                    aria-label="Report"
                  >
                    {reportedIds.includes(comment.id) ? (
                      'Reported'
                    ) : (
                      <img
                        src={reportIcon}
                        className="feedback-icon mr-2 size-8"
                      />
                    )}
                  </button>
                )}
              </div>
            )}

            {!comment.isDeleted && (
              <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
                <Favorite
                  isFavorited={comment.likedByMe}
                  favoriteCount={comment.likeCount}
                  isAuthenticated={!!user}
                  disabled={isBusy}
                  onToggle={() => void toggleLike(comment)}
                  countLabel={{ singular: 'like', plural: 'likes' }}
                  loginMessage="Log in to like this comment."
                  className="inline-flex items-center gap-1"
                  buttonClassName="transition-opacity hover:opacity-70 disabled:opacity-40 w-fit"
                  iconClassName="feedback-icon size-5 object-contain"
                />

                {!isReply && user && (
                  <button
                    type="button"
                    aria-label="Reply"
                    onClick={() => {
                      setReplyingTo(
                        replyingTo === comment.id ? null : comment.id,
                      )
                      setReplyContent('')
                    }}
                    className="edit"
                  >
                    Reply
                  </button>
                )}

                {isAuthor && editingId !== comment.id && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(comment.id)
                      setEditContent(comment.content)
                    }}
                    className="hover:underline"
                  >
                    Edit
                  </button>
                )}

                {canDelete && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void deleteComment(comment.id)}
                    className="text-red-500 hover:underline"
                  >
                    Delete
                  </button>
                )}
              </div>
            )}

            {replyingTo === comment.id && (
              <div className="mt-4 flex flex-col gap-2">
                <textarea
                  value={replyContent}
                  onChange={(event) => setReplyContent(event.target.value)}
                  maxLength={10000}
                  rows={3}
                  placeholder="Write a reply..."
                  className="w-full rounded border border-current/20 bg-transparent p-3"
                />

                <div className="flex gap-2">
                  <button
                    type="button"
                    className="submit"
                    disabled={!replyContent.trim() || sending}
                    onClick={() => void submitReply(comment.id)}
                  >
                    {sending ? 'Sending...' : 'Reply'}
                  </button>

                  <button
                    type="button"
                    className="cancel"
                    onClick={() => setReplyingTo(null)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {!isReply && comment.replies.length > 0 && (
          <div className="mt-2">
            {comment.replies.map((reply) => renderComment(reply, true))}
          </div>
        )}
      </article>
    )
  }

  return (
    <section className="bg-background-blend mb-6 p-4">
      <div>
        <div className="flex gap-4">
          <img src={commentIcon} className="feedback-icon size-10" />

          <h2 className="text-xl font-bold">
            Comments
            {comments.length > 0 && (
              <span className="ml-2 text-sm font-normal opacity-50">
                ({comments.length})
              </span>
            )}
          </h2>
        </div>

        <HorizontalHR />
      </div>

      <div className="mb-4">
        {user ? (
          <div className="flex flex-col gap-3">
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              maxLength={10000}
              rows={4}
              placeholder={
                target.type === 'profile'
                  ? `Leave a comment on ${target.username}'s profile...`
                  : 'Write a comment on this post...'
              }
              className="border-style bg-background-blend w-full rounded p-3"
            />

            <div className="flex justify-end">
              <button
                type="button"
                className="submit"
                disabled={!content.trim() || sending}
                onClick={() => void submitComment()}
              >
                {sending ? 'Posting...' : 'Comment'}
              </button>
            </div>
          </div>
        ) : (
          <p className="text-sm opacity-60">
            <Link to="/login" className="underline">
              Log in
            </Link>{' '}
            to leave a comment.
          </p>
        )}
      </div>

      {error && (
        <p role="alert" className="error-feedback mb-3">
          {error}
        </p>
      )}

      {loading ? (
        <p className="py-4 text-sm opacity-60">Loading comments...</p>
      ) : comments.length === 0 ? (
        <p className="py-4 text-sm opacity-60">
          No comments yet. Be the first to leave one!
        </p>
      ) : (
        <div>{comments.map((comment) => renderComment(comment))}</div>
      )}

      {hasMore && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            className="edit"
            disabled={loadingMore}
            onClick={() => void loadMore()}
          >
            {loadingMore ? 'Loading...' : 'Load more'}
          </button>
        </div>
      )}

      {reportingCommentId !== null && (
        <ReportDialog
          targetType="COMMENT"
          targetId={reportingCommentId}
          onClose={() => setReportingCommentId(null)}
          onSubmitted={() => {
            setReportedIds((current) =>
              current.includes(reportingCommentId)
                ? current
                : [...current, reportingCommentId],
            )
          }}
        />
      )}
    </section>
  )
}
