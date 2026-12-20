import { useState } from 'react'
import { Navigate } from 'react-router-dom'

import { useAuth, AuthStatus } from '../components/AuthContext'
import { invitesApi } from '../api'
import { HorizontalHR } from '../components/HRLines'

function InviteKeys() {
  const { user, status } = useAuth()

  const [expiresInDays, setExpiresInDays] = useState('7')
  const [inviteKey, setInviteKey] = useState('')
  const [expiresAt, setExpiresAt] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)

  if (status === AuthStatus.Loading) {
    return <p>Checking session...</p>
  }

  if (status !== AuthStatus.Authenticated) {
    return <Navigate to="/login" replace />
  }

  if (!user?.canInviteUsers) {
    return <Navigate to="/" replace />
  }

  async function handleGenerate() {
    setError('')
    setInviteKey('')
    setExpiresAt(null)
    setCopied(false)
    setLoading(true)

    try {
      const response = await invitesApi.create(
        expiresInDays === 'never' ? null : Number(expiresInDays),
      )

      setInviteKey(response.data.inviteKey)
      setExpiresAt(response.data.expiresAt)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to generate invite key.',
      )
    } finally {
      setLoading(false)
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(inviteKey)
      setCopied(true)
    } catch {
      setError('Could not copy the invite key.')
    }
  }

  return (
    <main className="bg-drop-down border-style mx-auto my-12 w-2/3 p-4">
      <h1 className="extra-big-text">Invite Keys</h1>

      <HorizontalHR />

      <p className="mt-4">
        Generate single-use invite keys to allow new users to register.
      </p>

      <div className="submit-input mt-6">
        <label htmlFor="expiresInDays">Key expiration</label>{' '}
        <select
          id="expiresInDays"
          value={expiresInDays}
          onChange={(event) => setExpiresInDays(event.target.value)}
          className="bg-background-blend border-style"
        >
          <option value="1">1 day</option>
          <option value="7">7 days</option>
          <option value="30">30 days</option>
          <option value="90">90 days</option>
          <option value="365">365 days</option>
          <option value="never">Never expires</option>
        </select>
      </div>

      <button
        type="button"
        onClick={handleGenerate}
        disabled={loading}
        className="login mt-4"
      >
        {loading ? 'Generating...' : 'Generate invite key'}
      </button>

      {error && (
        <p role="alert" className="mt-4">
          {error}
        </p>
      )}

      {inviteKey && (
        <section className="mt-8">
          <h2 className="text-xl font-semibold">Your invite key</h2>

          <p className="mt-2">
            This key can only be used once. Copy it now; it won't be shown again
            after leaving this page or generating another key.
          </p>

          <div className="bg-background-blend border-style p-4">
            {inviteKey}
          </div>

          <button type="button" onClick={handleCopy} className="login mt-4">
            {copied ? 'Copied!' : 'Copy invite key'}
          </button>

          <p className="mt-4">
            Expires:{' '}
            {expiresAt ? new Date(expiresAt).toLocaleString() : 'Never'}
          </p>
        </section>
      )}
    </main>
  )
}

export default InviteKeys
