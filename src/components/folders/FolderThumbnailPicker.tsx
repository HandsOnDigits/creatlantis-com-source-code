import { useEffect, useState } from 'react'
import {
  foldersApi,
  referencesApi,
  type Folder,
  type PostImage,
} from '../../api/index'

import FolderTree from './FolderTree'

interface FolderThumbnailPickerProps {
  folders: Folder[]
  selectedMediaId: string | null
  onSelect: (mediaId: string | null) => void
  selectedReferenceId: string | null
  onSelectReference: (referenceId: string | null) => void
}

function FolderThumbnailPicker({
  folders,
  selectedMediaId,
  onSelect,
  selectedReferenceId,
  onSelectReference,
}: FolderThumbnailPickerProps) {
  const [sourceFolderId, setSourceFolderId] = useState<string | null>(
    folders[0]?.id ?? null,
  )
  const [images, setImages] = useState<PostImage[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [creatingReferenceForMediaId, setCreatingReferenceForMediaId] =
    useState<string | null>(null)

  useEffect(() => {
    if (!folders.some((folder) => folder.id === sourceFolderId)) {
      setSourceFolderId(folders[0]?.id ?? null)
    }
  }, [folders, sourceFolderId])

  useEffect(() => {
    if (!sourceFolderId) {
      setImages([])
      return
    }

    const folderId = sourceFolderId

    let cancelled = false

    async function loadImages() {
      try {
        setLoading(true)
        setError(null)
        setImages([])

        const collected = new Map<string, PostImage>()
        let postsPage = 1
        let mediaPage = 1
        let postsHasMore = true
        let mediaHasMore = true

        while (postsHasMore || mediaHasMore) {
          const response = await foldersApi.getContents(folderId, {
            postsPage,
            mediaPage,
            limit: 50,
          })

          if (cancelled) return

          for (const media of response.data.media) {
            collected.set(media.id, {
              id: media.id,
              width: media.width,
              height: media.height,
              isPubliclyEligible: media.isPubliclyEligible,
              originalUrl: null,
              variants: media.variants.map((variant) => ({
                format: variant.format,
                width: variant.width,
                height: variant.height,
                url: variant.url,
              })),
            })
          }

          for (const post of response.data.posts) {
            for (const image of post.images ?? []) {
              collected.set(image.id, image)
            }
          }

          postsHasMore = response.pagination.posts.hasMore
          mediaHasMore = response.pagination.media.hasMore

          if (postsHasMore) postsPage += 1
          if (mediaHasMore) mediaPage += 1
        }

        if (!cancelled) {
          setImages(Array.from(collected.values()))
        }
      } catch (err) {
        console.error('Failed to load thumbnail images:', err)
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

  async function handleCreateReference(mediaId: string) {
    const image = images.find((item) => item.id === mediaId)

    if (
      !image ||
      image.isPubliclyEligible ||
      creatingReferenceForMediaId !== null
    ) {
      return
    }

    const confirmed = window.confirm(
      'This image is private. Creating a public reference will allow visitors to see it as this folder&apos;s thumbnail. The reference remains active until you revoke it. Do you want to continue?',
    )

    if (!confirmed) return

    try {
      setCreatingReferenceForMediaId(mediaId)
      setError(null)

      const response = await referencesApi.create(mediaId)
      onSelect(mediaId)
      onSelectReference(response.data.id)
    } catch (err) {
      console.error('Failed to create thumbnail reference:', err)
      setError('Unable to make this image available as a public thumbnail.')
    } finally {
      setCreatingReferenceForMediaId(null)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm opacity-70">
        Choose an image from any of your folders, including Private References.
      </p>

      <div className="grid min-h-48 grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <aside className="bg-background-blend max-h-64 overflow-y-auto rounded-lg border border-white/10 p-2">
          <ol>
            <FolderTree
              folders={folders}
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
            <div className="grid max-h-64 grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3">
              {images.map((image) => {
                const previewUrl = image.variants[0]?.url ?? image.originalUrl

                return (
                  <div
                    key={image.id}
                    className={`flex h-fit min-w-0 flex-col gap-2 rounded-lg border p-2 ${
                      selectedMediaId === image.id
                        ? 'border-primary'
                        : 'border-white/10'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedMediaId !== image.id) {
                          onSelect(image.id)
                          onSelectReference(null)
                        }
                      }}
                      aria-pressed={selectedMediaId === image.id}
                      className="flex h-fit min-w-0 flex-col gap-2 text-left"
                    >
                      <div className="bg-hr-line/20 flex aspect-video w-full items-center justify-center overflow-hidden rounded">
                        {previewUrl ? (
                          <img
                            src={previewUrl}
                            alt="Image thumbnail"
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="text-xs opacity-50">No preview</span>
                        )}
                      </div>

                      <span className="text-xs">
                        {selectedMediaId === image.id
                          ? 'Selected'
                          : 'Use this image'}
                      </span>
                    </button>

                    {!image.isPubliclyEligible &&
                      selectedMediaId === image.id && (
                        <button
                          type="button"
                          onClick={() => void handleCreateReference(image.id)}
                          disabled={
                            creatingReferenceForMediaId !== null ||
                            selectedReferenceId !== null
                          }
                          className="cancel text-xs"
                        >
                          {creatingReferenceForMediaId === image.id
                            ? 'Creating reference...'
                            : selectedReferenceId
                              ? 'Public reference enabled'
                              : 'Allow public thumbnail'}
                        </button>
                      )}
                  </div>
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
        }}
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

export default FolderThumbnailPicker
