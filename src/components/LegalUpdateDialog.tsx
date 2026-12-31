import { useEffect, useState } from 'react'

import { AuthStatus, useAuth } from './AuthContext'
import { legalApi, type PendingLegalDocument } from '../api/legal'

const GUEST_ACKNOWLEDGMENTS_KEY = 'creatlantis:legal-acknowledgments:v1'

function getGuestAcknowledgments(): Record<string, string> {
  try {
    const stored = localStorage.getItem(GUEST_ACKNOWLEDGMENTS_KEY)

    if (!stored) return {}

    const parsed: unknown = JSON.parse(stored)

    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return {}
    }

    return parsed as Record<string, string>
  } catch {
    return {}
  }
}

function saveGuestAcknowledgments(documents: PendingLegalDocument[]): void {
  const existing = getGuestAcknowledgments()

  for (const document of documents) {
    existing[document.document] = document.version
  }

  localStorage.setItem(GUEST_ACKNOWLEDGMENTS_KEY, JSON.stringify(existing))
}

export default function LegalUpdateDialog() {
  const { status } = useAuth()

  const [documents, setDocuments] = useState<PendingLegalDocument[]>([])
  const [checked, setChecked] = useState<Record<string, boolean>>({})
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true

    if (
      status !== AuthStatus.Authenticated &&
      status !== AuthStatus.Unauthenticated
    ) {
      setDocuments([])
      setChecked({})
      setError(null)
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)
    setChecked({})

    const fetchDocuments =
      status === AuthStatus.Authenticated
        ? legalApi.getPending()
        : legalApi.getCurrent().then((currentDocuments) => {
            const acknowledged = getGuestAcknowledgments()

            return currentDocuments.filter(
              (document) =>
                acknowledged[document.document] !== document.version,
            )
          })

    fetchDocuments
      .then((pendingDocuments) => {
        if (!active) return

        setDocuments(pendingDocuments)
      })
      .catch(() => {
        if (!active) return

        setError(
          'We could not check whether our legal documents have been updated. Please try again.',
        )
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [status, reloadKey])

  async function handleAcknowledge() {
    if (
      documents.length === 0 ||
      !documents.every((document) => checked[document.document]) ||
      submitting
    ) {
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      if (status === AuthStatus.Unauthenticated) {
        saveGuestAcknowledgments(documents)
      } else {
        await legalApi.acknowledge(
          documents.map(({ document, version }) => ({
            document,
            version,
          })),
        )
      }

      setDocuments([])
      setChecked({})
    } catch (error) {
      if (error instanceof Error && 'status' in error && error.status === 409) {
        setError(
          'A legal document has changed. Please review the latest version.',
        )
        setReloadKey((current) => current + 1)
      } else {
        setError(
          error instanceof Error
            ? error.message
            : 'Could not save your acknowledgment. Please try again.',
        )
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (
    status !== AuthStatus.Authenticated &&
    status !== AuthStatus.Unauthenticated
  ) {
    return null
  }

  if (!loading && documents.length === 0 && !error) {
    return null
  }

  const allChecked =
    documents.length > 0 &&
    documents.every((document) => checked[document.document])

  return (
    <div className="fixed inset-0 z-1000 flex items-center justify-center bg-black/70 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-update-title"
        className="w-full max-w-xl rounded-xl border border-gray-700 bg-gray-900 p-6 text-white shadow-2xl"
      >
        <h2 id="legal-update-title" className="mb-3 text-xl font-semibold">
          {loading
            ? 'Checking legal documents'
            : 'Updates to our legal documents'}
        </h2>

        {loading ? (
          <p className="text-sm text-gray-300">
            Please wait while we check which documents require your
            acknowledgment.
          </p>
        ) : error && documents.length === 0 ? (
          <div>
            <p className="mb-4 text-sm text-red-300">{error}</p>

            <button
              type="button"
              onClick={() => setReloadKey((current) => current + 1)}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium hover:bg-blue-500"
            >
              Try again
            </button>
          </div>
        ) : (
          <>
            <p className="mb-5 text-sm leading-relaxed text-gray-300">
              We have updated our legal documents. Please review each document
              below and acknowledge the current version before continuing to use
              CreAtlantis.
            </p>

            <div className="space-y-4">
              {documents.map((document) => (
                <div
                  key={document.document}
                  className="rounded-lg border border-gray-700 p-4"
                >
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <h3 className="font-medium">{document.title}</h3>
                    <span className="shrink-0 rounded bg-gray-800 px-2 py-1 text-xs text-gray-300">
                      Version {document.version}
                    </span>
                  </div>

                  <p className="mb-3 text-sm text-gray-400">
                    {document.summary}
                  </p>

                  <a
                    href={document.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-blue-400 underline hover:text-blue-300"
                  >
                    Read {document.title}
                  </a>

                  <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={!!checked[document.document]}
                      onChange={(event) =>
                        setChecked((current) => ({
                          ...current,
                          [document.document]: event.target.checked,
                        }))
                      }
                      className="mt-1 h-4 w-4 shrink-0 accent-blue-500"
                    />

                    <span>
                      I have read and acknowledge the current version of this
                      document.
                    </span>
                  </label>
                </div>
              ))}
            </div>

            {error && (
              <p role="alert" className="mt-4 text-sm text-red-300">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={handleAcknowledge}
              disabled={!allChecked || submitting}
              className="mt-6 w-full rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting
                ? 'Saving acknowledgment...'
                : 'Acknowledge and continue'}
            </button>
          </>
        )}
      </section>
    </div>
  )
}
