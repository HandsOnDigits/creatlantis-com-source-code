import { useState } from 'react'

import { referencesApi, type MediaReferenceExpiry } from '../../api/references'

interface OriginalDownloadLinkProps {
  mediaId: string
}

function OriginalDownloadLink({ mediaId }: OriginalDownloadLinkProps) {
  const [expiresIn, setExpiresIn] = useState<MediaReferenceExpiry>('7d')
  const [url, setUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')

  async function createLink() {
    setLoading(true)
    setError('')
    setUrl('')
    setCopied(false)

    try {
      const response = await referencesApi.createDownload(mediaId, expiresIn)

      setUrl(response.data.url)
    } catch (err) {
      console.error('Failed to create original download link:', err)
      setError('Could not create the download link.')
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
      console.error('Failed to copy download link:', err)
      setError('Could not copy the link. You can select and copy it manually.')
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="text-xs font-medium opacity-70">
        Original download link expiry
      </label>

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
        className="bg-background-blend min-w-0 rounded-md"
        disabled={loading}
      >
        <option value="1h">1 hour</option>
        <option value="24h">24 hours</option>
        <option value="7d">7 days</option>
        <option value="never">Never</option>
      </select>

      <button
        type="button"
        onClick={() => void createLink()}
        disabled={loading}
        className="cancel"
      >
        {loading ? 'Creating link...' : 'Create link'}
      </button>

      {url && (
        <div className="flex flex-col gap-2">
          <input
            type="text"
            readOnly
            value={url}
            onFocus={(event) => event.currentTarget.select()}
            className="bg-background-blend w-full min-w-0 rounded-md border border-current/10 p-2 text-xs"
          />

          <button
            type="button"
            onClick={() => void copyLink()}
            className="cancel"
          >
            {copied ? 'Copied!' : 'Copy link'}
          </button>
        </div>
      )}

      {error && <p className="error-feedback">{error}</p>}
    </div>
  )
}

export default OriginalDownloadLink
