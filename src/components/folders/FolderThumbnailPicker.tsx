import { useEffect, useMemo, useState } from 'react'

import {
  foldersApi,
  referencesApi,
  type Folder,
  type FolderPost,
  type PostImage,
} from '../../api/index'

import FolderTree from './FolderTree'

import RichContent from '../RichContent'

interface FolderThumbnailPickerProps {
  folders: Folder[]
  selectedMediaId: string | null
  onSelect: (mediaId: string | null) => void
  selectedReferenceId: string | null
  onSelectReference: (referenceId: string | null) => void
  selectedPostId: number | null
  onSelectPost: (postId: number | null) => void
}

function FolderThumbnailPicker({
  folders,
  selectedMediaId,
  onSelect,
  onSelectReference,
  selectedPostId,
  onSelectPost,
}: FolderThumbnailPickerProps) {
  const [sourceFolderId, setSourceFolderId] = useState<string | null>(
    folders.find((folder) => folder.systemType !== 'PRIVATE_REFERENCES')?.id ??
      null,
  )
  const [images, setImages] = useState<PostImage[]>([])
  const [journals, setJournals] = useState<FolderPost[]>([])
  const [loading, setLoading] = useState(false)

  const [error, setError] = useState<string | null>(null)

  const [referenceUrl, setReferenceUrl] = useState('')
  const [resolvingReference, setResolvingReference] = useState(false)
  const [referenceError, setReferenceError] = useState<string | null>(null)
  const [referenceSuccess, setReferenceSuccess] = useState(false)

  const selectableFolders = useMemo(
    () =>
      folders.filter((folder) => folder.systemType !== 'PRIVATE_REFERENCES'),
    [folders],
  )

  useEffect(() => {
    if (!selectableFolders.some((folder) => folder.id === sourceFolderId)) {
      setSourceFolderId(selectableFolders[0]?.id ?? null)
    }
  }, [selectableFolders, sourceFolderId])

  useEffect(() => {
    if (!sourceFolderId) {
      setImages([])
      setJournals([])
      return
    }

    const folderId = sourceFolderId

    let cancelled = false

    async function loadImages() {
      try {
        setLoading(true)
        setError(null)
        setImages([])
        setJournals([])

        const collected = new Map<string, PostImage>()
        const collectedJournals = new Map<number, FolderPost>()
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
            if (post.type === 'JOURNAL') {
              collectedJournals.set(post.id, post)
            }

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
          setJournals(Array.from(collectedJournals.values()))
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

      onSelect(response.data.mediaId)
      onSelectPost(null)
      onSelectReference(response.data.id)

      setReferenceSuccess(true)
    } catch (err) {
      console.error('Failed to resolve thumbnail reference:', err)
      setReferenceError(
        'Unable to use this reference URL. Make sure it is a valid, permanent CreAtlantis media reference.',
      )
    } finally {
      setResolvingReference(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm opacity-70">
        Choose an image or journal from any of your folders, or paste a
        reference URL.
      </p>

      <div className="flex flex-col gap-2">
        <label
          htmlFor="folder-thumbnail-reference-url"
          className="text-sm font-semibold"
        >
          Use a reference URL
        </label>

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="folder-thumbnail-reference-url"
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
            Reference selected. Save the folder to apply it.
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
          {journals.length > 0 && (
            <div className="mb-4 flex flex-col gap-2">
              <p className="text-sm font-semibold">Journal thumbnails</p>

              <div className="grid max-h-96 min-h-64 grid-cols-1 gap-3 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                {journals.map((journal) => {
                  const selected = selectedPostId === journal.id

                  return (
                    <button
                      key={journal.id}
                      type="button"
                      onClick={() => {
                        onSelect(null)
                        onSelectReference(null)
                        onSelectPost(selected ? null : journal.id)
                        setReferenceError(null)
                        setReferenceSuccess(false)
                      }}
                      aria-pressed={selected}
                      className={`flex h-32 w-full flex-col gap-2 rounded-lg border p-3 text-left ${
                        selected ? 'border-primary' : 'border-white/10'
                      }`}
                    >
                      <span className="line-clamp-2 truncate text-sm font-semibold">
                        {journal.title || 'Untitled journal'}
                      </span>

                      <div className="relative min-h-0 flex-1 overflow-hidden opacity-70">
                        <div className="origin-top-left scale-[0.8]">
                          {journal.contentHtml ? (
                            <RichContent
                              html={journal.contentHtml}
                              customCss={`
                                * {
                                    white-space: nowrap;
                                  }
                              `}
                            />
                          ) : (
                            'Empty journal'
                          )}
                        </div>
                      </div>

                      <span className="text-xs opacity-60">
                        {selected ? 'Selected' : 'Use journal'}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {loading ? (
            <p className="p-3 text-sm opacity-60">Loading posts...</p>
          ) : error ? (
            <p role="alert" className="error-feedback p-3">
              {error}
            </p>
          ) : images.length === 0 ? (
            <p className="p-3 text-sm opacity-60">
              No images or journals in this folder.
            </p>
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
                          onSelectPost(null)
                          onSelect(image.id)
                          onSelectReference(null)
                          setReferenceError(null)
                          setReferenceSuccess(false)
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
          onSelectPost(null)
          setReferenceError(null)
          setReferenceSuccess(false)
        }}
        aria-pressed={selectedMediaId === null && selectedPostId === null}
        className={`self-start rounded-lg border px-3 py-2 text-sm ${
          selectedMediaId === null && selectedPostId === null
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
