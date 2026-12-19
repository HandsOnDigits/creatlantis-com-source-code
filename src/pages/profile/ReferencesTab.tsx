import { useEffect, useState } from 'react'

import {
  referencesApi,
  type JournalReference,
  type MediaDownloadReference,
  type MediaReference,
} from '../../api/references'

import { HorizontalHR } from '../../components/HRLines'

function formatDate(value: string) {
  return new Date(value).toLocaleString()
}

function DownloadReferencePreview({ referenceId }: { referenceId: string }) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    let objectUrl: string | null = null

    void referencesApi
      .previewDownload(referenceId)
      .then((blob) => {
        if (!active) return

        objectUrl = URL.createObjectURL(blob)
        setPreviewUrl(objectUrl)
      })
      .catch((error) => {
        console.error(`Failed to load original preview ${referenceId}:`, error)
        if (active) setFailed(true)
      })

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [referenceId])

  return (
    <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden border border-current/20">
      {previewUrl ? (
        <img
          src={previewUrl}
          alt="Original media preview"
          className="h-full w-full object-contain"
        />
      ) : (
        <span className="p-2 text-center text-xs opacity-60">
          {failed ? 'Preview unavailable' : 'Loading preview...'}
        </span>
      )}
    </div>
  )
}

function ReferencePreview({
  referenceId,
  filename,
}: {
  referenceId: string
  filename: string
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    let objectUrl: string | null = null

    void referencesApi
      .preview(referenceId)
      .then((blob) => {
        if (!active) return

        objectUrl = URL.createObjectURL(blob)
        setPreviewUrl(objectUrl)
      })
      .catch((error) => {
        console.error(`Failed to load reference preview ${referenceId}:`, error)

        if (active) setFailed(true)
      })

    return () => {
      active = false

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [referenceId])

  return (
    <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden border border-current/20">
      {previewUrl ? (
        <img
          src={previewUrl}
          alt={filename}
          className="h-full w-full object-contain"
        />
      ) : (
        <span className="p-2 text-center text-xs opacity-60">
          {failed ? 'Preview unavailable' : 'Loading preview...'}
        </span>
      )}
    </div>
  )
}

function ReferencesTab() {
  const [references, setReferences] = useState<MediaReference[]>([])
  const [journalReferences, setJournalReferences] = useState<
    JournalReference[]
  >([])
  const [downloadReferences, setDownloadReferences] = useState<
    MediaDownloadReference[]
  >([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  async function loadReferences() {
    try {
      setError(null)

      const [previewResponse, downloadResponse, journalResponse] =
        await Promise.all([
          referencesApi.list(),
          referencesApi.listDownloads(),
          referencesApi.listJournals(),
        ])

      setReferences(previewResponse.data)
      setDownloadReferences(downloadResponse.data)
      setJournalReferences(journalResponse.data)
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

  async function revokeJournalReference(reference: JournalReference) {
    if (
      !window.confirm(
        'Revoke this private journal reference? Its URL will stop working.',
      )
    ) {
      return
    }

    try {
      setBusyId(reference.id)
      await referencesApi.revokeJournal(reference.id)
      await loadReferences()
    } catch (err) {
      console.error('Failed to revoke journal reference:', err)
      setError('Could not revoke this journal reference.')
    } finally {
      setBusyId(null)
    }
  }

  async function deleteJournalReference(reference: JournalReference) {
    if (
      !window.confirm(
        'Permanently delete this journal reference? This cannot be undone.',
      )
    ) {
      return
    }

    try {
      setBusyId(reference.id)
      await referencesApi.deleteJournal(reference.id)
      setJournalReferences((current) =>
        current.filter((item) => item.id !== reference.id),
      )
    } catch (err) {
      console.error('Failed to delete journal reference:', err)
      setError('Could not delete this journal reference.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="bg-bg p-6">
      {error && (
        <p className="error-feedback mb-4" role="alert">
          {error}
        </p>
      )}

      {/* Private journal references */}
      <div className="mb-6">
        <h2 className="text-xl font-semibold">Private journal references</h2>

        <HorizontalHR />

        <p className="mt-1">
          Manage private links to your approved journals. Anyone with an active
          link can view the journal, even when it is stored in a private folder.
          Revoking a reference immediately prevents further access.
        </p>
      </div>

      <div className="bg-background-blend mb-10 h-120 overflow-x-hidden overflow-y-scroll p-2">
        {loading ? (
          <p>Loading private journal references...</p>
        ) : journalReferences.length === 0 ? (
          <p>You have no private journal references.</p>
        ) : (
          <div className="space-y-3">
            {journalReferences.map((reference) => {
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
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-semibold">{reference.title}</p>
                      <p>Post ID: {reference.postId}</p>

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

                      {reference.url && (
                        <div className="break-all">
                          <a
                            href={reference.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline"
                          >
                            Open journal reference
                          </a>
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 gap-2">
                      {!revoked && !expired && (
                        <button
                          type="button"
                          disabled={busyId === reference.id}
                          onClick={() => void revokeJournalReference(reference)}
                          className="edit"
                        >
                          Revoke
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busyId === reference.id}
                        onClick={() => void deleteJournalReference(reference)}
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

      {/* Private original downloads */}
      <div className="mb-6">
        <h2 className="text-xl font-semibold">Private original downloads</h2>

        <HorizontalHR />

        <p className="mt-1">
          Manage links that allow anyone with the URL to download the original
          uploaded file. These links are separate from public preview
          references.
        </p>
      </div>

      <div className="bg-background-blend mb-10 h-120 overflow-x-hidden overflow-y-scroll p-2">
        {loading ? (
          <p>Loading private download links...</p>
        ) : downloadReferences.length === 0 ? (
          <p>You have no private original-download links.</p>
        ) : (
          <div className="space-y-3">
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
                    <DownloadReferencePreview referenceId={reference.id} />

                    <div className="min-w-0 flex-1 space-y-1">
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
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Public references */}
      <div className="mb-6">
        <h2 className="text-xl font-semibold">Public references</h2>

        <HorizontalHR />

        <p className="mt-1">
          Manage public links created for your media. Revoking a reference
          immediately prevents its public URL from serving the media.
        </p>
      </div>

      <div className="bg-background-blend h-120 overflow-x-hidden overflow-y-scroll p-2">
        {loading ? (
          <p>Loading public references...</p>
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
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <ReferencePreview
                      referenceId={reference.id}
                      filename={reference.filename}
                    />

                    <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <p>Filename: {reference.filename}</p>
                        <p>Media ID: {reference.mediaId}</p>
                        <p>Variant ID: {reference.variantId}</p>
                        <p>
                          Created:{' '}
                          <time>{formatDate(reference.createdAt)}</time>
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
                            {revoked
                              ? 'Revoked'
                              : expired
                                ? 'Expired'
                                : 'Active'}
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
