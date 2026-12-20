import { useState } from 'react'

import type { MediaReferenceExpiry } from '../../api/references'

interface CreateShareLinkProps {
  label: string
  createLabel: string
  createdLabel: string
  create: (
    expiresIn: MediaReferenceExpiry,
  ) => Promise<{ data: { url: string } }>
  defaultExpiry?: MediaReferenceExpiry
  showExpiry?: boolean
  disabled?: boolean
  className?: string
}

function CreateShareLink({
  label,
  createLabel,
  createdLabel,
  create,
  defaultExpiry = '7d',
  showExpiry = true,
  disabled = false,
  className = '',
}: CreateShareLinkProps) {
  const [expiresIn, setExpiresIn] =
    useState<MediaReferenceExpiry>(defaultExpiry)
  const [url, setUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')

  async function createLink() {
    if (loading || disabled) return

    setLoading(true)
    setError('')
    setUrl('')
    setCopied(false)

    try {
      const response = await create(expiresIn)
      setUrl(response.data.url)
    } catch (err) {
      console.error(`Failed to create ${label.toLowerCase()}:`, err)
      setError(`Could not create ${label.toLowerCase()}.`)
    } finally {
      setLoading(false)
    }
  }

  async function copyLink() {
    if (!url) return

    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch (err) {
      console.error('Failed to copy share link:', err)
      setError('Could not copy the link. You can select and copy it manually.')
    }
  }

  return (
    <div className={`flex min-w-0 flex-col gap-2 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-sm opacity-70">{label}</label>

        {showExpiry && (
          <select
            value={expiresIn ?? 'never'}
            onChange={(event) => {
              const value = event.target.value
              setExpiresIn(
                value === 'never' ? null : (value as MediaReferenceExpiry),
              )
              setUrl('')
              setCopied(false)
            }}
            className="bg-background-blend border-style p-2"
            disabled={loading || disabled}
          >
            <option value="1h">1 hour</option>
            <option value="24h">24 hours</option>
            <option value="7d">7 days</option>
            <option value="never">Never</option>
          </select>
        )}
      </div>

      <button
        type="button"
        onClick={() => void createLink()}
        disabled={loading || disabled}
        className="edit self-start"
      >
        {loading ? 'Creating link...' : createLabel}
      </button>

      {url && (
        <div className="flex min-w-0 flex-col gap-2">
          <p className="text-xs font-medium text-green-600">{createdLabel}</p>

          <input
            type="text"
            readOnly
            value={url}
            aria-label={label}
            onFocus={(event) => event.currentTarget.select()}
            className="bg-background-blend w-full min-w-0 rounded-md border border-current/10 p-2 text-xs"
          />

          <button
            type="button"
            onClick={() => void copyLink()}
            className="cancel self-start"
          >
            {copied ? 'Copied!' : 'Copy link'}
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="error-feedback">
          {error}
        </p>
      )}
    </div>
  )
}

export default CreateShareLink
