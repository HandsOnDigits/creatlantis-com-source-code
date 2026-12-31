import { useCallback, useEffect, useState } from 'react'

import UserWarnings from './UserWarnings'

const API_URL = 'http://localhost:3001/api'

type User = {
  id: number
  username: string
  email: string
  name: string | null
  createdAt: string
  bannedAt: string | null
  banReason: string | null
  timeoutUntil: string | null
  timeoutReason: string | null
}

type ModerationAction = 'timeout' | 'ban' | 'unban' | 'remove-timeout'

type Pagination = {
  page: number
  limit: number
  hasMore: boolean
}

type UsersResponse = {
  data: User[]
  pagination: Pagination
  error?: string
}

const actionLabels: Record<ModerationAction, string> = {
  timeout: 'Apply timeout',
  ban: 'Permanently ban',
  unban: 'Unban user',
  'remove-timeout': 'Remove timeout',
}

function isTimedOut(user: User): boolean {
  return (
    user.timeoutUntil !== null &&
    new Date(user.timeoutUntil).getTime() > Date.now()
  )
}

function getUserStatus(user: User): string {
  if (user.bannedAt) return 'Banned'
  if (isTimedOut(user)) return 'Timed out'
  return 'Active'
}

function formatDate(value: string | null): string {
  if (!value) return '—'

  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString()
}

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>([])
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: 20,
    hasMore: false,
  })

  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [selectedUser, setSelectedUser] = useState<User | null>(null)
  const [action, setAction] = useState<ModerationAction | null>(null)
  const [reason, setReason] = useState('')
  const [timeoutHours, setTimeoutHours] = useState('24')
  const [submitting, setSubmitting] = useState(false)
  const [actionError, setActionError] = useState('')

  const loadUsers = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const params = new URLSearchParams({
        page: String(pagination.page),
        limit: String(pagination.limit),
      })

      if (search) params.set('search', search)

      const response = await fetch(
        `${API_URL}/moderation/users?${params.toString()}`,
        {
          credentials: 'include',
          cache: 'no-store',
        },
      )

      const result = (await response.json()) as UsersResponse

      if (!response.ok) {
        throw new Error(result.error || 'Unable to load users.')
      }

      setUsers(result.data)
      setPagination(result.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load users.')
    } finally {
      setLoading(false)
    }
  }, [pagination.page, pagination.limit, search])

  useEffect(() => {
    void loadUsers()
  }, [loadUsers])

  function handleSearch() {
    setPagination((current) => ({ ...current, page: 1 }))
    setSearch(searchInput.trim())
  }

  function openAction(user: User, nextAction: ModerationAction) {
    setSelectedUser(user)
    setAction(nextAction)
    setReason('')
    setTimeoutHours('24')
    setActionError('')
  }

  function closeAction() {
    if (submitting) return

    setSelectedUser(null)
    setAction(null)
    setReason('')
    setActionError('')
  }

  async function submitAction() {
    if (!selectedUser || !action) return

    const trimmedReason = reason.trim()

    if (!trimmedReason) {
      setActionError('A reason is required.')
      return
    }

    if (action === 'timeout') {
      const hours = Number(timeoutHours)

      if (!Number.isInteger(hours) || hours < 1 || hours > 8760) {
        setActionError('Timeout must be between 1 and 8760 hours.')
        return
      }
    }

    setSubmitting(true)
    setActionError('')

    try {
      const body: {
        reason: string
        until?: string
      } = {
        reason: trimmedReason,
      }

      if (action === 'timeout') {
        body.until = new Date(
          Date.now() + Number(timeoutHours) * 60 * 60 * 1000,
        ).toISOString()
      }

      const response = await fetch(
        `${API_URL}/moderation/users/${selectedUser.id}/${action}`,
        {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        },
      )

      const result = (await response.json()) as {
        success?: boolean
        error?: string
      }

      if (!response.ok) {
        throw new Error(result.error || 'Moderation action failed.')
      }

      setSelectedUser(null)
      setAction(null)
      setReason('')
      await loadUsers()
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Moderation action failed.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Users</h1>
        <p className="text-admin-muted mt-1 text-sm">
          Search users and manage account restrictions.
        </p>
      </div>

      <section className="border-admin-border rounded-xl border bg-white/2 p-4">
        <form
          className="flex flex-col gap-3 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault()
            handleSearch()
          }}
        >
          <input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search username, email or user ID..."
            className="border-admin-border min-w-0 flex-1 rounded-lg border bg-black/20 px-4 py-2.5 text-sm text-white outline-none focus:border-white/40"
          />

          <button
            type="submit"
            className="rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-black transition hover:bg-white/85"
          >
            Search
          </button>

          <button
            type="button"
            onClick={() => {
              setSearchInput('')
              setSearch('')
              setPagination((current) => ({
                ...current,
                page: 1,
              }))
            }}
            className="border-admin-border rounded-lg border px-5 py-2.5 text-sm transition hover:bg-white/5"
          >
            Clear
          </button>
        </form>
      </section>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
          {error}
        </div>
      )}

      <section className="border-admin-border overflow-hidden rounded-xl border">
        <div className="border-admin-border flex items-center justify-between border-b px-4 py-3">
          <h2 className="text-sm font-semibold">User accounts</h2>

          <button
            type="button"
            onClick={() => void loadUsers()}
            disabled={loading}
            className="text-admin-muted text-sm transition hover:text-white disabled:opacity-50"
          >
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="text-admin-muted p-8 text-center text-sm">
            Loading users...
          </div>
        ) : users.length === 0 ? (
          <div className="text-admin-muted p-8 text-center text-sm">
            No users found.
          </div>
        ) : (
          <div className="divide-admin-border divide-y">
            {users.map((user) => {
              const status = getUserStatus(user)

              return (
                <article key={user.id} className="space-y-4 p-4">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold">{user.username}</h3>

                        <span
                          className={`rounded-full px-2.5 py-1 text-xs ${
                            status === 'Banned'
                              ? 'bg-red-500/15 text-red-300'
                              : status === 'Timed out'
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-emerald-500/15 text-emerald-300'
                          }`}
                        >
                          {status}
                        </span>

                        <span className="text-admin-muted text-xs">
                          ID: {user.id}
                        </span>
                      </div>

                      <p className="text-admin-muted mt-1 text-sm break-all">
                        {user.email}
                      </p>

                      {user.name && (
                        <p className="text-admin-muted mt-1 text-sm">
                          Name: {user.name}
                        </p>
                      )}

                      <p className="text-admin-muted mt-1 text-xs">
                        Joined: {formatDate(user.createdAt)}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {status === 'Banned' ? (
                        <button
                          type="button"
                          onClick={() => openAction(user, 'unban')}
                          className="rounded-lg border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300 transition hover:bg-emerald-500/10"
                        >
                          Unban
                        </button>
                      ) : (
                        <>
                          {status === 'Timed out' ? (
                            <button
                              type="button"
                              onClick={() => openAction(user, 'remove-timeout')}
                              className="rounded-lg border border-amber-500/30 px-3 py-2 text-xs text-amber-300 transition hover:bg-amber-500/10"
                            >
                              Remove timeout
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => openAction(user, 'timeout')}
                            className="rounded-lg border border-amber-500/30 px-3 py-2 text-xs text-amber-300 transition hover:bg-amber-500/10"
                          >
                            Timeout
                          </button>

                          <button
                            type="button"
                            onClick={() => openAction(user, 'ban')}
                            className="rounded-lg border border-red-500/30 px-3 py-2 text-xs text-red-300 transition hover:bg-red-500/10"
                          >
                            Ban permanently
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {user.bannedAt && (
                    <div className="rounded-lg bg-red-500/5 p-3 text-xs">
                      <p className="text-red-300">
                        Banned: {formatDate(user.bannedAt)}
                      </p>
                      <p className="text-admin-muted mt-1">
                        Reason: {user.banReason || '—'}
                      </p>
                    </div>
                  )}

                  {isTimedOut(user) && (
                    <div className="rounded-lg bg-amber-500/5 p-3 text-xs">
                      <p className="text-amber-300">
                        Timeout until: {formatDate(user.timeoutUntil)}
                      </p>
                      <p className="text-admin-muted mt-1">
                        Reason: {user.timeoutReason || '—'}
                      </p>
                    </div>
                  )}

                  <UserWarnings userId={user.id} onUserUpdated={loadUsers} />
                </article>
              )
            })}
          </div>
        )}

        <div className="border-admin-border flex items-center justify-between border-t px-4 py-3">
          <span className="text-admin-muted text-xs">
            Page {pagination.page}
          </span>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1 || loading}
              onClick={() =>
                setPagination((current) => ({
                  ...current,
                  page: current.page - 1,
                }))
              }
              className="border-admin-border rounded-lg border px-3 py-2 text-xs transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>

            <button
              type="button"
              disabled={!pagination.hasMore || loading}
              onClick={() =>
                setPagination((current) => ({
                  ...current,
                  page: current.page + 1,
                }))
              }
              className="border-admin-border rounded-lg border px-3 py-2 text-xs transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {selectedUser && action && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="border-admin-border bg-admin-bg w-full max-w-lg space-y-5 rounded-xl border p-6 shadow-2xl">
            <div>
              <h2 className="text-lg font-semibold">{actionLabels[action]}</h2>
              <p className="text-admin-muted mt-1 text-sm">
                User: {selectedUser.username} (ID: {selectedUser.id})
              </p>
            </div>

            {action === 'timeout' && (
              <div>
                <label
                  htmlFor="timeout-hours"
                  className="mb-2 block text-sm font-medium"
                >
                  Timeout duration (hours)
                </label>

                <input
                  id="timeout-hours"
                  type="number"
                  min="1"
                  max="8760"
                  step="1"
                  value={timeoutHours}
                  onChange={(event) => setTimeoutHours(event.target.value)}
                  className="border-admin-border w-full rounded-lg border bg-black/20 px-3 py-2.5 text-sm text-white outline-none focus:border-white/40"
                />

                <p className="text-admin-muted mt-1 text-xs">
                  Maximum duration: 8760 hours (one year).
                </p>
              </div>
            )}

            <div>
              <label
                htmlFor="moderation-reason"
                className="mb-2 block text-sm font-medium"
              >
                Reason <span className="text-red-400">*</span>
              </label>

              <textarea
                id="moderation-reason"
                required
                maxLength={2000}
                rows={4}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Explain why this moderation action is being taken..."
                className="border-admin-border w-full resize-y rounded-lg border bg-black/20 px-3 py-2.5 text-sm text-white outline-none focus:border-white/40"
              />

              <p className="text-admin-muted mt-1 text-right text-xs">
                {reason.length}/2000
              </p>
            </div>

            {actionError && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
                {actionError}
              </div>
            )}

            <div className="flex justify-end gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={closeAction}
                className="border-admin-border rounded-lg border px-4 py-2 text-sm transition hover:bg-white/5 disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={submitting || !reason.trim()}
                onClick={() => void submitAction()}
                className={`rounded-lg px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  action === 'ban'
                    ? 'bg-red-500 text-white hover:bg-red-400'
                    : action === 'timeout'
                      ? 'bg-amber-500 text-black hover:bg-amber-400'
                      : 'bg-white text-black hover:bg-white/85'
                }`}
              >
                {submitting ? 'Processing...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
