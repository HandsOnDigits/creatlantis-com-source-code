import { useEffect, useState } from 'react'

import {
  disableAdminPush,
  enableAdminPush,
  getAdminPushStatus,
  type AdminPushStatus,
} from '../lib/admin-push'

export default function AdminNotificationSettings() {
  const [status, setStatus] = useState<AdminPushStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function refreshStatus() {
    const nextStatus = await getAdminPushStatus()
    setStatus(nextStatus)
  }

  useEffect(() => {
    let active = true

    getAdminPushStatus()
      .then((result) => {
        if (active) setStatus(result)
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load notification settings.',
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  async function handleToggle() {
    setSaving(true)
    setError(null)

    try {
      if (status?.enabled) {
        await disableAdminPush()
      } else {
        await enableAdminPush()
      }

      await refreshStatus()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to update notification settings.',
      )
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <span className="text-admin-muted text-xs">Loading notifications…</span>
    )
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => void handleToggle()}
        disabled={saving}
        className="rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-white transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {saving
          ? 'Updating…'
          : status?.enabled
            ? 'Disable notifications'
            : 'Enable notifications'}
      </button>

      {status && (
        <span className="text-admin-muted text-xs">
          {status.deviceCount} registered device
          {status.deviceCount === 1 ? '' : 's'}
        </span>
      )}

      {error && (
        <span className="max-w-64 text-right text-xs text-red-400">
          {error}
        </span>
      )}
    </div>
  )
}
