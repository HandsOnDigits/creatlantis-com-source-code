import { useCallback, useEffect, useState } from 'react'

import ReportDetailsPanel, {
  type AdminReport,
  type ReportDetails,
} from '../components/moderation/ReportDetails'

import PendingReports from '../components/moderation/PendingReports'
import ReportWatchlist from '../components/moderation/ReportWatchlist'

interface ReportsResponse {
  data: AdminReport[]
  pagination: {
    page: number
    limit: number
    hasMore: boolean
  }
}

const API_URL = 'http://localhost:3001/api'

export default function ReportsPage() {
  const [reports, setReports] = useState<AdminReport[]>([])
  const [selectedReport, setSelectedReport] = useState<ReportDetails | null>(
    null,
  )
  const [reportDetailsLoading, setReportDetailsLoading] = useState(false)
  const [reportDetailsError, setReportDetailsError] = useState<string | null>(
    null,
  )
  const [reportsPage, setReportsPage] = useState(1)
  const [reportView, setReportView] = useState<'pending' | 'watchlist'>(
    'pending',
  )
  const [reportsHasMore, setReportsHasMore] = useState(false)
  const [reportsLoading, setReportsLoading] = useState(true)
  const [reportsError, setReportsError] = useState<string | null>(null)
  const [reportActionReason, setReportActionReason] = useState('')
  const [reportActionLoading, setReportActionLoading] = useState(false)
  const [reportActionError, setReportActionError] = useState<string | null>(
    null,
  )
  const [watchlistCount, setWatchlistCount] = useState(0)
  const [watchlistActionLoading, setWatchlistActionLoading] = useState(false)

  const loadReports = useCallback(async (targetPage: number) => {
    setReportsLoading(true)
    setReportsError(null)

    try {
      const response = await fetch(
        `${API_URL}/moderation/reports?status=PENDING&page=${targetPage}&limit=10`,
        {
          credentials: 'include',
          cache: 'no-store',
        },
      )

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error ?? 'Unable to load reports.')
      }

      const data = result as ReportsResponse

      setReports(data.data)
      setReportsPage(data.pagination.page)
      setReportsHasMore(data.pagination.hasMore)
    } catch (err) {
      setReportsError(
        err instanceof Error ? err.message : 'An unexpected error occurred.',
      )
    } finally {
      setReportsLoading(false)
    }
  }, [])

  const loadReportDetails = useCallback(async (reportId: string) => {
    setReportDetailsLoading(true)
    setReportDetailsError(null)
    setSelectedReport(null)
    setReportActionReason('')
    setReportActionError(null)

    try {
      const response = await fetch(
        `${API_URL}/moderation/reports/${reportId}`,
        {
          credentials: 'include',
          cache: 'no-store',
        },
      )

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error ?? 'Failed to load report details.')
      }

      setSelectedReport(result.data as ReportDetails)
    } catch (err) {
      setReportDetailsError(
        err instanceof Error ? err.message : 'Failed to load report details.',
      )
    } finally {
      setReportDetailsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadReports(1)
  }, [loadReports])

  async function updateReportStatus(status: 'resolve' | 'dismiss') {
    if (!selectedReport) return

    const reason = reportActionReason.trim()

    if (!reason) {
      setReportActionError('An explanation is required.')
      return
    }

    setReportActionLoading(true)
    setReportActionError(null)

    try {
      const response = await fetch(
        `${API_URL}/moderation/reports/${selectedReport.id}/${status}`,
        {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ reason }),
        },
      )

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error || 'Failed to update the report.')
      }

      setSelectedReport((current) =>
        current
          ? {
              ...current,
              status: result.status,
              assignedToAdminId: result.adminId,
            }
          : current,
      )

      setReportActionReason('')
      await loadReports(reportsPage)
    } catch (err) {
      setReportActionError(
        err instanceof Error ? err.message : 'An unexpected error occurred.',
      )
    } finally {
      setReportActionLoading(false)
    }
  }

  async function toggleReportWatchlist() {
    if (!selectedReport || watchlistActionLoading) return

    const isWatchlisted = Boolean(selectedReport.watchlistedAt)

    setWatchlistActionLoading(true)
    setReportDetailsError(null)

    try {
      const response = await fetch(
        `${API_URL}/moderation/reports/${selectedReport.id}/watchlist`,
        {
          method: isWatchlisted ? 'DELETE' : 'POST',
          credentials: 'include',
          cache: 'no-store',
        },
      )

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error ?? 'Unable to update the watchlist.')
      }

      setSelectedReport((current) =>
        current
          ? {
              ...current,
              watchlistedAt: isWatchlisted ? null : new Date().toISOString(),
            }
          : current,
      )

      setWatchlistCount((count) =>
        Math.max(0, count + (isWatchlisted ? -1 : 1)),
      )
    } catch (err) {
      setReportDetailsError(
        err instanceof Error ? err.message : 'Unable to update the watchlist.',
      )
    } finally {
      setWatchlistActionLoading(false)
    }
  }

  return (
    <section>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Report moderation</h1>
          <p className="text-admin-muted mt-2 text-sm">
            Review reports submitted by users.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadReports(reportsPage)}
          disabled={reportsLoading}
          className="border-admin-border rounded-lg border px-4 py-2 text-sm hover:bg-white/5 disabled:opacity-50"
        >
          Refresh
        </button>
      </div>

      <div className="mb-6 flex gap-2 border-b border-white/10">
        <button
          type="button"
          onClick={() => setReportView('pending')}
          className={`px-4 py-2 text-sm font-medium ${
            reportView === 'pending'
              ? 'border-b-2 border-white text-white'
              : 'text-admin-muted hover:text-white'
          }`}
        >
          Pending reports
        </button>

        <button
          type="button"
          onClick={() => setReportView('watchlist')}
          className={`px-4 py-2 text-sm font-medium ${
            reportView === 'watchlist'
              ? 'border-b-2 border-white text-white'
              : 'text-admin-muted hover:text-white'
          }`}
        >
          Watchlist ({watchlistCount})
        </button>
      </div>

      {reportDetailsLoading && (
        <p className="text-admin-muted">Loading report details...</p>
      )}

      {reportDetailsError && (
        <p role="alert" className="mb-4 text-sm text-red-400">
          {reportDetailsError}
        </p>
      )}

      {selectedReport && (
        <ReportDetailsPanel
          report={selectedReport}
          onClose={() => {
            setSelectedReport(null)
            setReportActionReason('')
            setReportActionError(null)
          }}
          actionReason={reportActionReason}
          onActionReasonChange={setReportActionReason}
          actionLoading={reportActionLoading}
          actionError={reportActionError}
          onUpdateStatus={(status) => void updateReportStatus(status)}
          onToggleWatchlist={() => void toggleReportWatchlist()}
          watchlistLoading={watchlistActionLoading}
        />
      )}

      {reportView === 'pending' ? (
        <PendingReports
          reports={reports}
          loading={reportsLoading}
          error={reportsError}
          page={reportsPage}
          hasMore={reportsHasMore}
          onPageChange={(page) => void loadReports(page)}
          onViewDetails={(reportId) => void loadReportDetails(reportId)}
        />
      ) : (
        <ReportWatchlist
          onViewDetails={(reportId) => void loadReportDetails(reportId)}
          onCountChange={setWatchlistCount}
        />
      )}
    </section>
  )
}
