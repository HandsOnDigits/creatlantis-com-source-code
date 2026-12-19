import { useState } from 'react'

import type { FolderReferences } from '../../api/references'
import { referencesApi } from '../../api/references'

interface PrivateReferencesProps {
  references: FolderReferences
  onDeleted: (type: keyof FolderReferences, id: string) => void
}

function PrivateReferences({ references, onDeleted }: PrivateReferencesProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function deleteReference(type: keyof FolderReferences, id: string) {
    if (deletingId) return

    const confirmed = window.confirm(
      'Delete this reference? The original media or journal will not be deleted.',
    )

    if (!confirmed) return

    const key = `${type}:${id}`
    setDeletingId(key)
    setError(null)

    try {
      if (type === 'images') {
        await referencesApi.delete(id)
      } else if (type === 'downloads') {
        await referencesApi.deleteDownload(id)
      } else {
        await referencesApi.deleteJournal(id)
      }

      onDeleted(type, id)
    } catch {
      setError('Could not delete this reference.')
    } finally {
      setDeletingId(null)
    }
  }

  function getReferenceTitle(
    type: keyof FolderReferences,
    reference:
      | FolderReferences['images'][number]
      | FolderReferences['downloads'][number]
      | FolderReferences['journals'][number],
  ): string {
    if (type === 'journals') {
      return 'title' in reference ? reference.title : ''
    }

    return 'filename' in reference ? reference.filename : ''
  }

  return (
    <section className="mb-6 flex flex-col gap-4">
      <h3 className="text-lg font-semibold">Private references</h3>

      {error && (
        <p role="alert" className="error-feedback text-sm">
          {error}
        </p>
      )}

      {(
        [
          ['images', 'Image references'],
          ['downloads', 'Download references'],
          ['journals', 'Journal references'],
        ] as const
      ).map(([type, heading]) => {
        const entries = references[type]

        if (entries.length === 0) return null

        return (
          <div key={type} className="flex flex-col gap-2">
            <h4 className="font-semibold">{heading}</h4>

            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {entries.map((reference) => {
                const key = `${type}:${reference.id}`
                const title = getReferenceTitle(type, reference)

                return (
                  <article
                    key={reference.id}
                    className="bg-background border-hr-line flex min-w-0 flex-col gap-2 rounded-lg border p-3"
                  >
                    <p className="truncate font-medium" title={title}>
                      {title}
                    </p>

                    <p className="text-xs opacity-50">
                      Created{' '}
                      {new Date(reference.createdAt).toLocaleDateString()}
                    </p>

                    {reference.revokedAt && (
                      <p className="text-xs opacity-60">Revoked</p>
                    )}

                    {reference.expiresAt && (
                      <p className="text-xs opacity-60">
                        Expires{' '}
                        {new Date(reference.expiresAt).toLocaleDateString()}
                      </p>
                    )}

                    {reference.url && !reference.revokedAt && (
                      <a
                        href={reference.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm underline hover:opacity-60"
                      >
                        Open reference
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => void deleteReference(type, reference.id)}
                      disabled={deletingId !== null}
                      className="cancel mt-1"
                    >
                      {deletingId === key ? 'Deleting...' : 'Delete reference'}
                    </button>
                  </article>
                )
              })}
            </div>
          </div>
        )
      })}

      {references.images.length === 0 &&
        references.downloads.length === 0 &&
        references.journals.length === 0 && (
          <p className="text-sm opacity-60">
            You don't have any references yet.
          </p>
        )}
    </section>
  )
}

export default PrivateReferences
