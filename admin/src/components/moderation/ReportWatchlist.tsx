import { useCallback, useEffect, useState } from 'react'

interface WatchlistedReport {
  id: string
  reporterUserId: number | null
  targetType: 'USER' | 'POST' | 'COMMENT' | 'MEDIA' | 'AVATAR'
  targetId: string
  reason: string
  description: string | null
  status: 'PENDING' | 'REVIEWING' | 'RESOLVED' | 'DISMISSED'
  createdAt: string
  watchlistedAt: string | null
}

interface WatchlistResponse {
  data: WatchlistedReport[]
  pagination: {
    page: number
    limit: number
    hasMore: boolean
    total: number
  }
}

interface ReportWatchlistProps {
  onViewDetails: (reportId: string) => void
  onCountChange: (count: number) => void
}

const API_URL = 'http://localhost:3001/api'

export default function ReportWatchlist({
  onViewDetails,
  onCountChange,
}: ReportWatchlistProps) {
  const [reports, setReports] = useState<WatchlistedReport[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [removingReportId, setRemovingReportId] = useState<string | null>(null)

  const loadReports = useCallback(
    async (targetPage: number) => {
      setLoading(true)
      setError(null)

      try {
        const response = await fetch(
          `${API_URL}/moderation/reports?watchlist=true&page=${targetPage}&limit=10`,
          {
            credentials: 'include',
            cache: 'no-store',
          },
        )

        const result = await response.json()

        if (!response.ok) {
          throw new Error(result.error ?? 'Unable to load watchlist.')
        }

        const data = result as WatchlistResponse

        setReports(data.data)
        setPage(data.pagination.page)
        setHasMore(data.pagination.hasMore)
        onCountChange(data.pagination.total)
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'An unexpected error occurred.',
        )
      } finally {
        setLoading(false)
      }
    },
    [onCountChange],
  )

  const removeFromWatchlist = useCallback(
    async (reportId: string) => {
      setRemovingReportId(reportId)
      setError(null)

      try {
        const response = await fetch(
          `${API_URL}/moderation/reports/${reportId}/watchlist`,
          {
            method: 'DELETE',
            credentials: 'include',
            cache: 'no-store',
          },
        )

        const result = await response.json()

        if (!response.ok) {
          throw new Error(
            result.error ?? 'Unable to remove report from watchlist.',
          )
        }

        const nextPage = reports.length === 1 && page > 1 ? page - 1 : page

        await loadReports(nextPage)
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'An unexpected error occurred.',
        )
      } finally {
        setRemovingReportId(null)
      }
    },
    [loadReports, page, reports.length],
  )

  useEffect(() => {
    void loadReports(1)
  }, [loadReports])

  if (loading) {
    return <p className="text-admin-muted">Loading watchlist...</p>
  }

  return (
    <div>
      {error && (
        <p role="alert" className="mb-4 text-sm text-red-400">
          {error}
        </p>
      )}

      <div className="mb-4 flex justify-end">
        <button
          type="button"
          onClick={() => void loadReports(page)}
          disabled={loading}
          className="border-admin-border rounded-lg border px-4 py-2 text-sm hover:bg-white/5"
        >
          Refresh
        </button>
      </div>

      {reports.length === 0 ? (
        <div className="border-admin-border rounded-xl border p-8 text-center">
          <p className="font-medium">No watchlisted reports</p>
          <p className="text-admin-muted mt-2 text-sm">
            Reports you save for follow-up will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((report) => (
            <article
              key={report.id}
              className="border-admin-border rounded-xl border bg-white/2 p-5"
            >
              <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">
                    {report.reason.replaceAll('_', ' ')}
                  </h2>

                  <p className="text-admin-muted mt-1 text-sm">
                    {report.targetType} #{report.targetId}
                  </p>

                  <p className="text-admin-muted mt-1 text-sm">
                    Reporter: {report.reporterUserId ?? 'Anonymous'}
                  </p>
                </div>

                <span className="rounded-full bg-yellow-500/10 px-3 py-1 text-xs font-semibold text-yellow-400">
                  {report.status}
                </span>
              </div>

              {report.description && (
                <p className="mb-4 text-sm whitespace-pre-wrap text-white/80">
                  {report.description}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-admin-muted text-xs">
                  Added to watchlist{' '}
                  {report.watchlistedAt
                    ? new Date(report.watchlistedAt).toLocaleString()
                    : '—'}
                </span>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onViewDetails(report.id)}
                    className="border-admin-border rounded-lg border px-3 py-2 text-sm hover:bg-white/5"
                  >
                    View details
                  </button>

                  <button
                    type="button"
                    onClick={() => void removeFromWatchlist(report.id)}
                    disabled={removingReportId !== null}
                    className="rounded-lg border border-red-500/30 px-3 py-2 text-sm text-red-400 hover:bg-red-500/10 disabled:opacity-40"
                  >
                    {removingReportId === report.id ? 'Removing...' : 'Remove'}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="mt-6 flex items-center justify-between">
        <button
          type="button"
          onClick={() => void loadReports(page - 1)}
          disabled={page <= 1}
          className="border-admin-border rounded-lg border px-4 py-2 text-sm disabled:opacity-40"
        >
          Previous
        </button>

        <span className="text-admin-muted text-sm">Page {page}</span>

        <button
          type="button"
          onClick={() => void loadReports(page + 1)}
          disabled={!hasMore}
          className="border-admin-border rounded-lg border px-4 py-2 text-sm disabled:opacity-40"
        >
          Next
        </button>
      </div>
    </div>
  )
}
