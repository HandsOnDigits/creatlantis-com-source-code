import { useEffect, useState } from 'react'

import {
  referencesApi,
  type MediaDownloadReference,
  type MediaReference,
} from '../../api/references'
import { HorizontalHR } from '../../components/HRLines'

function formatDate(value: string) {
  return new Date(value).toLocaleString()
}

function ReferencesTab() {
  const [references, setReferences] = useState<MediaReference[]>([])
  const [downloadReferences, setDownloadReferences] = useState<
    MediaDownloadReference[]
  >([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [downloadUrls, setDownloadUrls] = useState<Record<string, string>>({})
  const [revealingId, setRevealingId] = useState<string | null>(null)

  async function loadReferences() {
    try {
      setError(null)

      const [previewResponse, downloadResponse] = await Promise.all([
        referencesApi.list(),
        referencesApi.listDownloads(),
      ])

      setReferences(previewResponse.data)
      setDownloadReferences(downloadResponse.data)
    } catch (err) {
      console.error('Failed to load media references:', err)
      setError('Could not load media references.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadReferences()
  }, [])

  async function revokeReference(reference: MediaReference) {
    if (
      !window.confirm(
        'Revoke this public reference? Its public URL will stop working.',
      )
    ) {
      return
    }

    try {
      setBusyId(reference.id)
      await referencesApi.revoke(reference.id)
      await loadReferences()
    } catch (err) {
      console.error('Failed to revoke public reference:', err)
      setError('Could not revoke this reference.')
    } finally {
      setBusyId(null)
    }
  }

  async function deleteReference(reference: MediaReference) {
    if (
      !window.confirm(
        'Permanently delete this reference record? This cannot be undone.',
      )
    ) {
      return
    }

    try {
      setBusyId(reference.id)
      await referencesApi.delete(reference.id)
      setReferences((current) =>
        current.filter((item) => item.id !== reference.id),
      )
    } catch (err) {
      console.error('Failed to delete public reference:', err)
      setError('Could not delete this reference.')
    } finally {
      setBusyId(null)
    }
  }

  async function revokeDownloadReference(reference: MediaDownloadReference) {
    if (
      !window.confirm(
        'Revoke this private download link? Its URL will stop working.',
      )
    ) {
      return
    }

    try {
      setBusyId(reference.id)
      await referencesApi.revokeDownload(reference.id)
      await loadReferences()
    } catch (err) {
      console.error('Failed to revoke download reference:', err)
      setError('Could not revoke this download link.')
    } finally {
      setBusyId(null)
    }
  }

  async function deleteDownloadReference(reference: MediaDownloadReference) {
    if (
      !window.confirm(
        'Permanently delete this download reference? This cannot be undone.',
      )
    ) {
      return
    }

    try {
      setBusyId(reference.id)
      await referencesApi.deleteDownload(reference.id)
      setDownloadReferences((current) =>
        current.filter((item) => item.id !== reference.id),
      )
    } catch (err) {
      console.error('Failed to delete download reference:', err)
      setError('Could not delete this download link.')
    } finally {
      setBusyId(null)
    }
  }

  async function revealDownloadUrl(referenceId: string) {
    try {
      setRevealingId(referenceId)
      setError(null)

      const response = await referencesApi.getDownloadUrl(referenceId)

      setDownloadUrls((current) => ({
        ...current,
        [referenceId]: response.data.url,
      }))
    } catch (err) {
      console.error('Failed to recover download URL:', err)

      const message =
        err instanceof Error ? err.message : 'Could not recover download URL.'

      setError(message)
    } finally {
      setRevealingId(null)
    }
  }

  async function copyDownloadUrl(referenceId: string) {
    const url = downloadUrls[referenceId]

    if (!url) return

    try {
      await navigator.clipboard.writeText(url)
    } catch (err) {
      console.error('Failed to copy download URL:', err)
      setError('Could not copy download URL. Select and copy it manually.')
    }
  }

  return (
    <section className="bg-bg p-6">
      <div className="mb-6">
        <h2 className="text-xl font-semibold">Public references</h2>

        <HorizontalHR />

        <p className="mt-1">
          Manage public links created for your media. Revoking a reference
          immediately prevents its URL from serving the media.
        </p>
      </div>

      <div className="bg-background-blend mb-6 h-120 overflow-x-hidden overflow-y-scroll p-2">
        {loading ? (
          <p>Loading download links...</p>
        ) : downloadReferences.length === 0 ? (
          <p>You have no private original-download links.</p>
        ) : (
          <div className="mb-6 space-y-3">
            {downloadReferences.map((reference) => {
              const revoked = reference.revokedAt !== null
              const expired =
                reference.expiresAt !== null &&
                new Date(reference.expiresAt).getTime() <= Date.now()

              return (
                <div
                  key={reference.id}
                  className="border-style bg-background-blend p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <p>Media ID: {reference.mediaId}</p>
                      <p>
                        Created: <time>{formatDate(reference.createdAt)}</time>
                      </p>
                      <p>
                        Expires:{' '}
                        <time>
                          {reference.expiresAt
                            ? formatDate(reference.expiresAt)
                            : 'Never'}
                        </time>
                      </p>
                      <p>
                        Status:{' '}
                        <b>
                          {revoked ? 'Revoked' : expired ? 'Expired' : 'Active'}
                        </b>
                      </p>
                    </div>

                    <div className="flex shrink-0 gap-2">
                      {!revoked && !expired && (
                        <button
                          type="button"
                          disabled={busyId === reference.id}
                          onClick={() =>
                            void revokeDownloadReference(reference)
                          }
                          className="edit"
                        >
                          Revoke
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busyId === reference.id}
                        onClick={() => void deleteDownloadReference(reference)}
                        className="delete"
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 border-t border-current/20 pt-3">
                    {downloadUrls[reference.id] ? (
                      <div className="space-y-2">
                        <label
                          htmlFor={`download-url-${reference.id}`}
                          className="block text-sm font-medium"
                        >
                          Private download URL
                        </label>

                        <input
                          id={`download-url-${reference.id}`}
                          type="text"
                          readOnly
                          value={downloadUrls[reference.id]}
                          className="w-full min-w-0"
                        />

                        <button
                          type="button"
                          onClick={() => void copyDownloadUrl(reference.id)}
                          className="edit"
                        >
                          Copy URL
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={revealingId === reference.id}
                        onClick={() => void revealDownloadUrl(reference.id)}
                        className="edit"
                      >
                        {revealingId === reference.id
                          ? 'Loading URL...'
                          : 'Show URL'}
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div className="mb-6">
        <h2 className="text-xl font-semibold">Private original downloads</h2>

        <HorizontalHR />

        <p className="mt-1">
          Manage links that allow anyone with the URL to download the original
          uploaded file. These links are separate from public preview
          references.
        </p>
      </div>

      {error && (
        <p className="error-feedback" role="alert">
          {error}
        </p>
      )}

      <div className="bg-background-blend mb-6 h-120 overflow-x-hidden overflow-y-scroll p-2">
        {loading ? (
          <p>Loading references...</p>
        ) : references.length === 0 ? (
          <p>You have no public references.</p>
        ) : (
          <div className="space-y-3">
            {references.map((reference) => {
              const revoked = reference.revokedAt !== null
              const expired =
                reference.expiresAt !== null &&
                new Date(reference.expiresAt).getTime() <= Date.now()

              return (
                <div
                  key={reference.id}
                  className="border-style bg-background-blend p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <p>Media ID: {reference.mediaId}</p>
                      <p>
                        Created: <time>{formatDate(reference.createdAt)}</time>
                      </p>
                      <p>
                        Expires:{' '}
                        <time>
                          {reference.expiresAt
                            ? formatDate(reference.expiresAt)
                            : 'Never'}
                        </time>
                      </p>
                      <p>
                        Status:{' '}
                        <b>
                          {revoked ? 'Revoked' : expired ? 'Expired' : 'Active'}
                        </b>
                      </p>
                    </div>

                    <div className="flex shrink-0 gap-2">
                      {!revoked && !expired && (
                        <button
                          type="button"
                          disabled={busyId === reference.id}
                          onClick={() => void revokeReference(reference)}
                          className="edit"
                        >
                          Revoke
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busyId === reference.id}
                        onClick={() => void deleteReference(reference)}
                        className="delete"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}

export default ReferencesTab
