import { useCallback, useEffect, useState } from 'react'

const API_URL = 'http://localhost:3001/api'

type Warning = {
  id: string
  userId: number
  reason: string
  issuedByAdminId: string
  createdAt: string
  revokedAt: string | null
  revokedByAdminId: string | null
  revocationReason: string | null
}

type WarningsResponse = {
  warnings: Warning[]
  activeWarningCount: number
  error?: string
}

type Props = {
  userId: number
  onUserUpdated: () => void | Promise<void>
}

function formatDate(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString()
}

export default function UserWarnings({ userId, onUserUpdated }: Props) {
  const [warnings, setWarnings] = useState<Warning[]>([])
  const [activeWarningCount, setActiveWarningCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [showIssueForm, setShowIssueForm] = useState(false)
  const [issueReason, setIssueReason] = useState('')
  const [issueSubmitting, setIssueSubmitting] = useState(false)

  const [revokingWarningId, setRevokingWarningId] = useState<string | null>(
    null,
  )
  const [revocationReason, setRevocationReason] = useState('')
  const [revokeSubmitting, setRevokeSubmitting] = useState(false)

  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')

  const loadWarnings = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const response = await fetch(
        `${API_URL}/moderation/users/${userId}/warnings`,
        {
          credentials: 'include',
          cache: 'no-store',
        },
      )

      const result = (await response.json()) as WarningsResponse

      if (!response.ok) {
        throw new Error(result.error || 'Unable to load warnings.')
      }

      setWarnings(result.warnings)
      setActiveWarningCount(result.activeWarningCount)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load warnings.')
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    void loadWarnings()
  }, [loadWarnings])

  async function issueWarning() {
    const trimmedReason = issueReason.trim()

    if (!trimmedReason) {
      setActionError('A reason is required.')
      return
    }

    setIssueSubmitting(true)
    setActionError('')
    setNotice('')

    try {
      const response = await fetch(
        `${API_URL}/moderation/users/${userId}/warnings`,
        {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason: trimmedReason }),
        },
      )

      const result = (await response.json()) as {
        error?: string
        activeWarningCount?: number
        banApplied?: boolean
      }

      if (!response.ok) {
        throw new Error(result.error || 'Unable to issue warning.')
      }

      setIssueReason('')
      setShowIssueForm(false)

      if (result.banApplied) {
        setNotice(
          'Warning issued. The fifth active warning triggered an automatic permanent ban.',
        )
      } else {
        setNotice('Warning issued successfully.')
      }

      await loadWarnings()
      await onUserUpdated()
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to issue warning.',
      )
    } finally {
      setIssueSubmitting(false)
    }
  }

  async function revokeWarning(warningId: string) {
    const trimmedReason = revocationReason.trim()

    if (!trimmedReason) {
      setActionError('A revocation reason is required.')
      return
    }

    setRevokeSubmitting(true)
    setActionError('')
    setNotice('')

    try {
      const response = await fetch(
        `${API_URL}/moderation/users/${userId}/warnings/${warningId}/revoke`,
        {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason: trimmedReason }),
        },
      )

      const result = (await response.json()) as { error?: string }

      if (!response.ok) {
        throw new Error(result.error || 'Unable to revoke warning.')
      }

      setRevokingWarningId(null)
      setRevocationReason('')
      setNotice('Warning revoked. The original record remains in history.')

      await loadWarnings()
      await onUserUpdated()
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to revoke warning.',
      )
    } finally {
      setRevokeSubmitting(false)
    }
  }

  return (
    <section className="border-admin-border space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold">Warnings</h4>
          <p className="text-admin-muted mt-1 text-xs">
            {activeWarningCount} / 5 active warnings
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowIssueForm((current) => !current)
            setActionError('')
            setNotice('')
          }}
          className="rounded-lg border border-amber-500/30 px-3 py-2 text-xs text-amber-300 transition hover:bg-amber-500/10"
        >
          {showIssueForm ? 'Cancel' : 'Issue warning'}
        </button>
      </div>

      <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-amber-400 transition-all"
          style={{ width: `${Math.min(activeWarningCount / 5, 1) * 100}%` }}
        />
      </div>

      <p className="text-admin-muted text-xs">
        Five active warnings result in an automatic permanent ban. Revoked
        warnings do not count toward the threshold.
      </p>

      {notice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
          {notice}
        </div>
      )}

      {actionError && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {actionError}
        </div>
      )}

      {showIssueForm && (
        <div className="space-y-2 rounded-lg bg-white/5 p-3">
          <label className="block text-xs font-medium">
            Warning reason <span className="text-red-400">*</span>
          </label>

          <textarea
            required
            maxLength={2000}
            rows={3}
            value={issueReason}
            onChange={(event) => setIssueReason(event.target.value)}
            placeholder="Explain why this warning is being issued..."
            className="border-admin-border w-full resize-y rounded-lg border bg-black/20 px-3 py-2 text-sm text-white outline-none focus:border-white/40"
          />

          <div className="flex items-center justify-between">
            <span className="text-admin-muted text-xs">
              {issueReason.length}/2000
            </span>

            <button
              type="button"
              disabled={issueSubmitting || !issueReason.trim()}
              onClick={() => void issueWarning()}
              className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-black transition hover:bg-amber-400 disabled:opacity-50"
            >
              {issueSubmitting ? 'Issuing...' : 'Confirm warning'}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-admin-muted py-3 text-center text-xs">
          Loading warnings...
        </p>
      ) : error ? (
        <div className="space-y-2">
          <p className="text-xs text-red-300">{error}</p>
          <button
            type="button"
            onClick={() => void loadWarnings()}
            className="text-admin-muted text-xs underline"
          >
            Retry
          </button>
        </div>
      ) : warnings.length === 0 ? (
        <p className="text-admin-muted py-3 text-center text-xs">
          No warnings recorded.
        </p>
      ) : (
        <div className="divide-admin-border divide-y">
          {warnings.map((warning) => (
            <article key={warning.id} className="space-y-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium">
                  {formatDate(warning.createdAt)}
                </span>

                {warning.revokedAt ? (
                  <span className="text-admin-muted rounded-full bg-white/10 px-2 py-1 text-xs">
                    Revoked
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-500/15 px-2 py-1 text-xs text-amber-300">
                    Active
                  </span>
                )}
              </div>

              <p className="text-sm whitespace-pre-wrap">{warning.reason}</p>

              {warning.revokedAt ? (
                <div className="rounded-lg bg-white/5 p-2 text-xs">
                  <p className="text-admin-muted">
                    Revoked: {formatDate(warning.revokedAt)}
                  </p>
                  <p className="text-admin-muted mt-1">
                    Reason: {warning.revocationReason || '—'}
                  </p>
                </div>
              ) : (
                <div>
                  {revokingWarningId === warning.id ? (
                    <div className="space-y-2 rounded-lg bg-white/5 p-3">
                      <label className="block text-xs font-medium">
                        Revocation reason
                      </label>

                      <textarea
                        maxLength={2000}
                        rows={2}
                        value={revocationReason}
                        onChange={(event) =>
                          setRevocationReason(event.target.value)
                        }
                        placeholder="Explain why this warning is being revoked..."
                        className="border-admin-border w-full resize-y rounded-lg border bg-black/20 px-3 py-2 text-sm text-white outline-none focus:border-white/40"
                      />

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          disabled={revokeSubmitting}
                          onClick={() => {
                            setRevokingWarningId(null)
                            setRevocationReason('')
                            setActionError('')
                          }}
                          className="border-admin-border rounded-lg border px-3 py-2 text-xs"
                        >
                          Cancel
                        </button>

                        <button
                          type="button"
                          disabled={
                            revokeSubmitting || !revocationReason.trim()
                          }
                          onClick={() => void revokeWarning(warning.id)}
                          className="rounded-lg bg-white px-3 py-2 text-xs font-semibold text-black disabled:opacity-50"
                        >
                          {revokeSubmitting ? 'Revoking...' : 'Confirm revoke'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setRevokingWarningId(warning.id)
                        setRevocationReason('')
                        setActionError('')
                        setNotice('')
                      }}
                      className="text-xs text-red-300 transition hover:text-red-200"
                    >
                      Revoke warning
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
