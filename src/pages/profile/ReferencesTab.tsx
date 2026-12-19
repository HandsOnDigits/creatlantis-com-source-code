import { useEffect, useState } from 'react'

import { referencesApi, type JournalReference } from '../../api/references'
import JournalReferencePreview from '../../components/references/JournalReferencePreview'
import MediaReferencesSection from '../../components/references/MediaReferencesSection'

import { HorizontalHR } from '../../components/HRLines'

function formatDate(value: string) {
  return new Date(value).toLocaleString()
}

function ReferencesTab() {
  const [journalReferences, setJournalReferences] = useState<
    JournalReference[]
  >([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  async function loadReferences() {
    try {
      setError(null)
      const response = await referencesApi.listJournals()
      setJournalReferences(response.data)
    } catch (err) {
      console.error('Failed to load journal references:', err)
      setError('Could not load journal references.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadReferences()
  }, [])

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

                  <JournalReferencePreview reference={reference} />
                </div>
              )
            })}
          </div>
        )}
      </div>

      <MediaReferencesSection />
    </section>
  )
}

export default ReferencesTab
