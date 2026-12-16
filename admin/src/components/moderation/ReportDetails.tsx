import { ProfileIcon } from '../../../../src/components/ProfileIcon'
import RichContent from '../../../../src/components/RichContent'

import MediaPreview, { type ReportMediaPreview } from './MediaPreview'

export interface AdminReport {
  id: string
  reporterUserId: number | null
  targetType: 'USER' | 'POST' | 'COMMENT' | 'MEDIA' | 'AVATAR'
  targetId: string
  reason:
    | 'SPAM'
    | 'HARASSMENT'
    | 'HATE_SPEECH'
    | 'INAPPROPRIATE_CONTENT'
    | 'VIOLENCE'
    | 'IMPERSONATION'
    | 'COPYRIGHT'
    | 'OTHER'
  description: string | null
  status: 'PENDING' | 'REVIEWING' | 'RESOLVED' | 'DISMISSED'
  assignedToAdminId: string | null
  createdAt: string
  updatedAt: string
  watchlistedAt: string | null
}

export type ReportDetails = AdminReport & {
  targetAvailable: boolean
} & (
    | {
        targetType: 'USER'
        target: {
          id: number
          username: string
          name: string | null
          createdAt: string
          avatarUrl: string | null
          tagline: string | null
        } | null
      }
    | {
        targetType: 'POST'
        target: {
          id: number
          type: string
          title: string
          content: string | null
          contentHtml?: string
          authorId: number
          publicationStatus: string
          createdAt: string
          author: {
            id: number
            username: string
            name: string | null
          } | null
          media: ReportMediaPreview[]
        } | null
      }
    | {
        targetType: 'MEDIA'
        target: {
          id: string
          userId: number
          originalFilename: string
          originalMimeType: string
          originalSize: number | null
          width: number | null
          height: number | null
          status: string
          createdAt: string
          originalUrl: string | null
          variants: ReportMediaPreview['variants']
          post: {
            id: number
            title: string
            publicationStatus: string
            authorId: number
          } | null
        } | null
      }
    | {
        targetType: 'COMMENT'
        target: {
          id: number
          content: string
          createdAt: string
          editedAt: string | null
          deletedAt: string | null
          author: {
            id: number
            username: string
            name: string | null
          } | null
          parent: {
            id: number
            content: string
            createdAt: string
            deletedAt: string | null
            author: {
              id: number
              username: string
            } | null
          } | null
          post: {
            id: number
            title: string
            publicationStatus: string
            type?: string
            content?: string | null
            contentHtml?: string
            author?: {
              id: number
              username: string
              name: string | null
            } | null
            media?: ReportMediaPreview[]
          } | null
          profile: {
            id: number
            username: string
          } | null
        } | null
      }
    | {
        targetType: 'AVATAR'
        target: {
          id: string
          userId: number
          originalFilename: string
          mimeType: string
          size: number | null
          width: number | null
          height: number | null
          status: string
          rejectionReason: string | null
          reviewedAt: string | null
          createdAt: string
          previewUrl: string | null
          author: {
            id: number
            username: string
            name: string | null
          } | null
        } | null
      }
  )

interface ReportDetailsProps {
  report: ReportDetails
  onClose: () => void
  actionReason: string
  onActionReasonChange: (reason: string) => void
  actionLoading: boolean
  actionError: string | null
  onUpdateStatus: (status: 'resolve' | 'dismiss') => void
  onToggleWatchlist: () => void
  watchlistLoading: boolean
}

export default function ReportDetailsPanel({
  report,
  onClose,
  actionReason,
  onActionReasonChange,
  actionLoading,
  actionError,
  onUpdateStatus,
  onToggleWatchlist,
  watchlistLoading,
}: ReportDetailsProps) {
  return (
    <section className="border-admin-border mb-8 rounded-xl border p-5">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">Report details</h2>
        <button
          type="button"
          onClick={onClose}
          className="text-admin-muted text-sm hover:text-white"
        >
          Close
        </button>
      </div>

      <div className="mt-4 space-y-2 text-sm">
        <p>
          <strong>Report ID:</strong> {report.id}
        </p>
        <p>
          <strong>Target:</strong> {report.targetType} — {report.targetId}
        </p>
        <p>
          <strong>Reason:</strong> {report.reason}
        </p>
        <p>
          <strong>Description:</strong>{' '}
          {report.description || 'No description provided.'}
        </p>
        <p>
          <strong>Status:</strong> {report.status}
        </p>
        <p>
          <strong>Target available:</strong>{' '}
          {report.targetAvailable ? 'Yes' : 'No'}
        </p>
      </div>

      <div className="mt-4">
        <button
          type="button"
          onClick={onToggleWatchlist}
          disabled={watchlistLoading}
          className="border-admin-border rounded-lg border px-4 py-2 text-sm hover:bg-white/5 disabled:opacity-50"
        >
          {watchlistLoading
            ? 'Updating...'
            : report.watchlistedAt
              ? 'Remove from watchlist'
              : 'Add to watchlist'}
        </button>
      </div>

      <div className="mt-5 border-t border-white/10 pt-4">
        <h3 className="font-semibold">Reported content</h3>

        {report.targetType === 'USER' && report.target && (
          <div className="mt-3 space-y-3">
            <ProfileIcon
              name={report.target.name ?? report.target.username}
              image={report.target.avatarUrl}
              tagline={report.target.tagline}
            />

            <div className="space-y-1 text-sm">
              <p>
                <strong>User ID:</strong> {report.target.id}
              </p>
              <p>
                <strong>Registered:</strong>{' '}
                {new Date(report.target.createdAt).toLocaleString()}
              </p>
            </div>
          </div>
        )}

        {report.targetType === 'POST' && report.target && (
          <div className="mt-4 space-y-4">
            <div className="space-y-1 text-sm">
              <p>
                <strong>Title:</strong> {report.target.title}
              </p>
              <p>
                <strong>Type:</strong> {report.target.type}
              </p>
              <p>
                <strong>Author:</strong>{' '}
                {report.target.author?.username || 'Unavailable'}
              </p>
              <p>
                <strong>Publication status:</strong>{' '}
                {report.target.publicationStatus}
              </p>
              <p>
                <strong>Post ID:</strong> {report.target.id}
              </p>
            </div>

            {report.target.contentHtml ? (
              <div className="prose prose-invert mt-3 max-w-none overflow-hidden rounded-lg border border-white/10 bg-white/5 p-4 text-sm">
                <RichContent
                  html={report.target.contentHtml}
                  externalLinkBehavior="new-tab"
                />
              </div>
            ) : report.target.content ? (
              <div className="rounded-lg border border-white/10 bg-white/5 p-4 text-sm wrap-break-word whitespace-pre-wrap">
                {report.target.content}
              </div>
            ) : null}

            {report.target.media.length > 0 && (
              <div>
                <h4 className="mb-3 text-sm font-semibold">
                  Attached media ({report.target.media.length})
                </h4>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {report.target.media.map((media) => (
                    <MediaPreview key={media.id} media={media} />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {report.targetType === 'MEDIA' && report.target && (
          <div className="mt-4 space-y-4">
            <div className="space-y-1 text-sm">
              <p>
                <strong>Filename:</strong> {report.target.originalFilename}
              </p>
              <p>
                <strong>MIME type:</strong> {report.target.originalMimeType}
              </p>
              <p>
                <strong>Size:</strong>{' '}
                {report.target.originalSize === null
                  ? 'Unknown'
                  : `${report.target.originalSize} bytes`}
              </p>
              <p>
                <strong>Status:</strong> {report.target.status}
              </p>
              <p>
                <strong>Dimensions:</strong> {report.target.width ?? '?'} ×{' '}
                {report.target.height ?? '?'}
              </p>
              <p>
                <strong>Linked post:</strong>{' '}
                {report.target.post?.title || 'Unavailable'}
              </p>
            </div>

            <MediaPreview
              media={{
                id: report.target.id,
                originalFilename: report.target.originalFilename,
                originalMimeType: report.target.originalMimeType,
                originalSize: report.target.originalSize,
                width: report.target.width,
                height: report.target.height,
                status: report.target.status,
                originalUrl: report.target.originalUrl,
                variants: report.target.variants,
              }}
            />
          </div>
        )}

        {report.targetType === 'AVATAR' && report.target && (
          <div className="mt-4 space-y-4">
            <div className="space-y-1 text-sm">
              <p>
                <strong>Username:</strong>{' '}
                {report.target.author?.username || 'Unavailable'}
              </p>
              <p>
                <strong>Filename:</strong> {report.target.originalFilename}
              </p>
              <p>
                <strong>MIME type:</strong> {report.target.mimeType}
              </p>
              <p>
                <strong>Status:</strong> {report.target.status}
              </p>
              <p>
                <strong>Dimensions:</strong> {report.target.width ?? '?'} ×{' '}
                {report.target.height ?? '?'}
              </p>
              {report.target.rejectionReason && (
                <p>
                  <strong>Rejection reason:</strong>{' '}
                  {report.target.rejectionReason}
                </p>
              )}
            </div>

            {report.target.previewUrl ? (
              <div className="max-w-sm overflow-hidden rounded-lg border border-white/10 bg-black/20">
                <a
                  href={report.target.previewUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <img
                    src={report.target.previewUrl}
                    alt={`Avatar for ${report.target.author?.username ?? 'user'}`}
                    className="max-h-96 w-full object-contain"
                  />
                </a>
              </div>
            ) : (
              <p className="text-admin-muted text-sm">
                Avatar preview unavailable.
              </p>
            )}
          </div>
        )}

        {report.targetType === 'COMMENT' && report.target && (
          <div className="mt-4 space-y-4">
            <div>
              <h4 className="text-admin-muted text-sm font-semibold">
                Reported comment
              </h4>
              <div className="mt-2 rounded-lg border border-white/10 bg-white/5 p-4">
                <p className="text-sm wrap-break-word whitespace-pre-wrap">
                  {report.target.content}
                </p>

                <div className="text-admin-muted mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  <span>
                    Author:{' '}
                    {report.target.author
                      ? `@${report.target.author.username}`
                      : 'Unavailable'}
                  </span>
                  <span>Comment ID: {report.target.id}</span>
                  <span>
                    {new Date(report.target.createdAt).toLocaleString()}
                  </span>
                </div>

                {report.target.editedAt && (
                  <p className="text-admin-muted mt-2 text-xs">
                    Edited: {new Date(report.target.editedAt).toLocaleString()}
                  </p>
                )}

                {report.target.deletedAt && (
                  <p className="mt-2 text-xs font-medium text-red-400">
                    This comment has been deleted.
                  </p>
                )}
              </div>
            </div>

            {report.target.parent && (
              <div>
                <h4 className="text-admin-muted text-sm font-semibold">
                  Parent comment
                </h4>
                <div className="mt-2 rounded-lg border border-white/10 p-3">
                  <p className="text-sm wrap-break-word whitespace-pre-wrap">
                    {report.target.parent.content}
                  </p>
                  <p className="text-admin-muted mt-2 text-xs">
                    {report.target.parent.author
                      ? `@${report.target.parent.author.username}`
                      : 'Author unavailable'}
                    {' · '}
                    Comment #{report.target.parent.id}
                  </p>
                  {report.target.parent.deletedAt && (
                    <p className="mt-1 text-xs text-red-400">
                      Parent comment deleted
                    </p>
                  )}
                </div>
              </div>
            )}

            {report.target.post && (
              <div>
                <h4 className="text-admin-muted text-sm font-semibold">
                  Related post
                </h4>

                <p className="mt-1 text-sm font-medium">
                  {report.target.post.title}
                </p>

                <p className="text-admin-muted text-xs">
                  Post #{report.target.post.id}
                  {' · '}
                  {report.target.post.publicationStatus}
                  {report.target.post.author &&
                    ` · @${report.target.post.author.username}`}
                </p>

                {report.target.post.contentHtml ? (
                  <div className="prose prose-invert mt-3 max-w-none overflow-hidden rounded-lg border border-white/10 bg-white/5 p-4 text-sm">
                    <RichContent
                      html={report.target.post.contentHtml}
                      externalLinkBehavior="new-tab"
                    />
                  </div>
                ) : report.target.post.content ? (
                  <p className="mt-3 rounded-lg border border-white/10 bg-white/5 p-3 text-sm wrap-break-word whitespace-pre-wrap">
                    {report.target.post.content}
                  </p>
                ) : null}

                {(report.target.post.media?.length ?? 0) > 0 && (
                  <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {report.target.post.media?.map((media) => (
                      <MediaPreview key={media.id} media={media} />
                    ))}
                  </div>
                )}
              </div>
            )}

            {report.target.profile && (
              <div>
                <h4 className="text-admin-muted text-sm font-semibold">
                  Related profile
                </h4>
                <p className="mt-1 text-sm">
                  @{report.target.profile.username}
                </p>
                <p className="text-admin-muted text-xs">
                  User #{report.target.profile.id}
                </p>
              </div>
            )}
          </div>
        )}

        {!report.target && (
          <p className="text-admin-muted mt-2 text-sm">
            The reported target could not be found.
          </p>
        )}
      </div>

      {report.status === 'PENDING' || report.status === 'REVIEWING' ? (
        <div className="mt-6 border-t border-white/10 pt-4">
          <h3 className="font-semibold">Review decision</h3>

          <label
            htmlFor="report-action-reason"
            className="mt-3 block text-sm font-medium"
          >
            Explanation (required)
          </label>

          <textarea
            id="report-action-reason"
            value={actionReason}
            onChange={(event) => onActionReasonChange(event.target.value)}
            maxLength={2000}
            rows={4}
            disabled={actionLoading}
            placeholder="Explain why this report is being resolved or dismissed..."
            className="border-admin-border mt-1 w-full rounded-lg border bg-black/20 p-3 text-sm outline-none focus:border-white/40"
          />

          {actionError && (
            <p className="mt-2 text-sm text-red-400" role="alert">
              {actionError}
            </p>
          )}

          <div className="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onUpdateStatus('resolve')}
              disabled={actionLoading || !actionReason.trim()}
              className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold hover:bg-green-600 disabled:opacity-50"
            >
              {actionLoading ? 'Processing...' : 'Resolve report'}
            </button>

            <button
              type="button"
              onClick={() => onUpdateStatus('dismiss')}
              disabled={actionLoading || !actionReason.trim()}
              className="rounded-lg bg-gray-600 px-4 py-2 text-sm font-semibold hover:bg-gray-500 disabled:opacity-50"
            >
              {actionLoading ? 'Processing...' : 'Dismiss report'}
            </button>
          </div>
        </div>
      ) : (
        <p className="text-admin-muted mt-6 border-t border-white/10 pt-4 text-sm">
          This report has been closed with status: {report.status}.
        </p>
      )}
    </section>
  )
}
