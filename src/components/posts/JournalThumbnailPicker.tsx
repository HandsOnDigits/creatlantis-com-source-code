import { useEffect, useMemo, useState } from 'react'

import { foldersApi, type Folder, type FolderMedia } from '../../api/index'

import FolderTree from '../folders/FolderTree'

interface JournalThumbnailPickerProps {
  folders: Folder[]
  selectedMediaId: string | null
  onSelect: (mediaId: string | null) => void
}

function JournalThumbnailPicker({
  folders,
  selectedMediaId,
  onSelect,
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

  return (
    <div className="flex w-full flex-col gap-3">
      <div>
        <h2 className="font-semibold">Journal thumbnail</h2>
        <p className="text-sm opacity-70">
          Choose an existing image from one of your folders. This image will be
          used as the journal cover without being added to its content.
        </p>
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
                    onClick={() => onSelect(selected ? null : image.id)}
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
        onClick={() => onSelect(null)}
        aria-pressed={selectedMediaId === null}
        className={`self-start rounded-lg border px-3 py-2 text-sm ${
          selectedMediaId === null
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
