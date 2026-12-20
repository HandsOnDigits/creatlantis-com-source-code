import { useEffect, useMemo, useState } from 'react'

import {
  foldersApi,
  referencesApi,
  type Folder,
  type FolderMedia,
} from '../../api/index'

import FolderTree from '../folders/FolderTree'

interface JournalThumbnailPickerProps {
  folders: Folder[]
  selectedMediaId: string | null
  onSelect: (mediaId: string | null) => void
  selectedReferenceId: string | null
  onSelectReference: (referenceId: string | null) => void
}

function JournalThumbnailPicker({
  folders,
  selectedMediaId,
  onSelect,
  selectedReferenceId,
  onSelectReference,
}: JournalThumbnailPickerProps) {
  const selectableFolders = useMemo(
    () =>
      folders.filter((folder) => folder.systemType !== 'PRIVATE_REFERENCES'),
    [folders],
  )

  const [sourceFolderId, setSourceFolderId] = useState<string | null>(
    selectableFolders[0]?.id ?? null,
  )
  const [images, setImages] = useState<FolderMedia[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [referenceUrl, setReferenceUrl] = useState('')
  const [resolvingReference, setResolvingReference] = useState(false)
  const [referenceError, setReferenceError] = useState<string | null>(null)
  const [referenceSuccess, setReferenceSuccess] = useState(false)

  useEffect(() => {
    if (!selectableFolders.some((folder) => folder.id === sourceFolderId)) {
      setSourceFolderId(selectableFolders[0]?.id ?? null)
    }
  }, [selectableFolders, sourceFolderId])

  useEffect(() => {
    if (!sourceFolderId) {
      setImages([])
      return
    }

    let cancelled = false

    async function loadImages() {
      try {
        setLoading(true)
        setError(null)
        setImages([])

        const collected = new Map<string, FolderMedia>()
        let page = 1
        let hasMore = true

        while (hasMore) {
          const response = await foldersApi.getContents(sourceFolderId!, {
            mediaPage: page,
            limit: 50,
            includeAttachedMedia: true,
          })

          if (cancelled) return

          for (const media of response.data.media) {
            collected.set(media.id, media)
          }

          hasMore = response.pagination.media.hasMore
          page += 1
        }

        if (!cancelled) {
          setImages(Array.from(collected.values()))
        }
      } catch (err) {
        console.error('Failed to load journal thumbnail images:', err)

        if (!cancelled) {
          setError('Unable to load images from this folder.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadImages()

    return () => {
      cancelled = true
    }
  }, [sourceFolderId])

  async function handleUseReferenceUrl() {
    const url = referenceUrl.trim()

    if (!url || resolvingReference) return

    try {
      setResolvingReference(true)
      setReferenceError(null)
      setReferenceSuccess(false)

      const response = await referencesApi.resolve(url)

      if (!('mediaId' in response.data)) {
        throw new Error('This URL is not a media reference.')
      }

      onSelect(null)
      onSelectReference(response.data.id)

      setReferenceSuccess(true)
    } catch (err) {
      console.error('Failed to resolve journal thumbnail reference:', err)
      setReferenceError(
        'Unable to use this reference URL. Make sure it is a valid, permanent CreAtlantis media reference.',
      )
    } finally {
      setResolvingReference(false)
    }
  }

  return (
    <div className="flex w-full flex-col gap-3">
      <div>
        <h2 className="font-semibold">Journal thumbnail</h2>
        <p className="text-sm opacity-70">
          Choose an existing image from one of your folders, or use a permanent
          CreAtlantis media-reference URL. The image will be used as the journal
          cover without being added to its content.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <label
          htmlFor="journal-thumbnail-reference-url"
          className="text-sm font-semibold"
        >
          Use a reference URL
        </label>

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="journal-thumbnail-reference-url"
            type="url"
            value={referenceUrl}
            onChange={(event) => {
              setReferenceUrl(event.target.value)
              setReferenceError(null)
              setReferenceSuccess(false)
            }}
            placeholder="Paste a permanent CreAtlantis media-reference URL"
            className="border-hr-line bg-background min-w-0 flex-1 rounded-lg border p-3"
          />

          <button
            type="button"
            onClick={() => void handleUseReferenceUrl()}
            disabled={!referenceUrl.trim() || resolvingReference}
            className="submit"
          >
            {resolvingReference ? 'Checking...' : 'Use URL'}
          </button>
        </div>

        {referenceError && (
          <p role="alert" className="error-feedback text-sm">
            {referenceError}
          </p>
        )}

        {referenceSuccess && (
          <p className="text-sm text-green-500">
            Reference selected. Save the journal to apply it.
          </p>
        )}

        {selectedReferenceId && !referenceSuccess && (
          <p className="text-sm opacity-70">
            A reference URL is currently selected.
          </p>
        )}
      </div>

      <div className="grid min-h-48 grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <aside className="bg-background-blend max-h-64 overflow-y-auto rounded-lg border border-white/10 p-2">
          <ol>
            <FolderTree
              folders={selectableFolders}
              selectedFolderId={sourceFolderId}
              onSelectFolder={setSourceFolderId}
            />
          </ol>
        </aside>

        <div className="min-w-0">
          {loading ? (
            <p className="p-3 text-sm opacity-60">Loading images...</p>
          ) : error ? (
            <p role="alert" className="error-feedback p-3">
              {error}
            </p>
          ) : images.length === 0 ? (
            <p className="p-3 text-sm opacity-60">No images in this folder.</p>
          ) : (
            <div className="grid max-h-80 grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3">
              {images.map((image) => {
                const previewUrl = image.variants[0]?.url
                const selected = selectedMediaId === image.id

                return (
                  <button
                    key={image.id}
                    type="button"
                    onClick={() => {
                      onSelect(selected ? null : image.id)
                      onSelectReference(null)
                      setReferenceError(null)
                      setReferenceSuccess(false)
                    }}
                    aria-pressed={selected}
                    className={`flex min-w-0 flex-col gap-2 rounded-lg border p-2 text-left ${
                      selected ? 'border-primary' : 'border-white/10'
                    }`}
                  >
                    <div className="bg-hr-line/20 flex aspect-video w-full items-center justify-center overflow-hidden rounded">
                      {previewUrl ? (
                        <img
                          src={previewUrl}
                          alt={image.originalFilename}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="text-xs opacity-50">No preview</span>
                      )}
                    </div>

                    <span className="truncate text-xs">
                      {image.originalFilename}
                    </span>

                    <span className="text-xs opacity-60">
                      {selected ? 'Selected' : 'Use this image'}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          onSelect(null)
          onSelectReference(null)
          setReferenceError(null)
          setReferenceSuccess(false)
        }}
        aria-pressed={!selectedMediaId && !selectedReferenceId}
        className={`self-start rounded-lg border px-3 py-2 text-sm ${
          !selectedMediaId && !selectedReferenceId
            ? 'border-primary text-primary'
            : 'border-white/10'
        }`}
      >
        No thumbnail
      </button>
    </div>
  )
}

export default JournalThumbnailPicker
