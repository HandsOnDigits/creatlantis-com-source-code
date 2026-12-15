import type { AdminReport } from './ReportDetails'

interface PendingReportsProps {
  reports: AdminReport[]
  loading: boolean
  error: string | null
  page: number
  hasMore: boolean
  onPageChange: (page: number) => void
  onViewDetails: (reportId: string) => void
}

export default function PendingReports({
  reports,
  loading,
  error,
  page,
  hasMore,
  onPageChange,
  onViewDetails,
}: PendingReportsProps) {
  return (
    <>
      {error && (
        <p
          role="alert"
          className="mb-5 rounded-lg bg-red-500/10 p-3 text-sm text-red-400"
        >
          {error}
        </p>
      )}

      {loading ? (
        <p className="text-admin-muted">Loading reports...</p>
      ) : reports.length === 0 ? (
        <div className="border-admin-border rounded-xl border p-8 text-center">
          <p className="font-medium">No pending reports</p>
          <p className="text-admin-muted mt-2 text-sm">
            New user reports will appear here.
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
                  Submitted {new Date(report.createdAt).toLocaleString()}
                </span>

                <span className="text-admin-muted text-xs">
                  Report ID: {report.id}
                </span>

                <button
                  type="button"
                  onClick={() => onViewDetails(report.id)}
                  className="border-admin-border rounded-lg border px-3 py-2 text-sm hover:bg-white/5"
                >
                  View details
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="mt-6 flex items-center justify-between">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={loading || page <= 1}
          className="border-admin-border rounded-lg border px-4 py-2 text-sm disabled:opacity-40"
        >
          Previous
        </button>

        <span className="text-admin-muted text-sm">Page {page}</span>

        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={loading || !hasMore}
          className="border-admin-border rounded-lg border px-4 py-2 text-sm disabled:opacity-40"
        >
          Next
        </button>
      </div>
    </>
  )
}
