import { useEffect, useState } from 'react'

import { foldersApi, mediaApi, type Folder } from '../../api/index'

import type { PostImage } from '../../api/posts'

import FolderTree from '../../components/folders/FolderTree'

interface ProfileBackgroundImagePickerProps {
  folders: Folder[]
  selectedMediaId: string | null
  onSelect: (mediaId: string | null) => void
  onPreviewUrlChange: (url: string | null) => void
}

type ImageSource = 'all' | 'folder'

function ProfileBackgroundImagePicker({
  folders,
  selectedMediaId,
  onSelect,
  onPreviewUrlChange,
}: ProfileBackgroundImagePickerProps) {
  const [source, setSource] = useState<ImageSource>('all')
  const [sourceFolderId, setSourceFolderId] = useState<string | null>(
    folders[0]?.id ?? null,
  )
  const [images, setImages] = useState<PostImage[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!selectedMediaId) {
      return
    }

    const selectedImage = images.find(
      (image) => image.id === selectedMediaId && image.isPubliclyEligible,
    )

    if (selectedImage) {
      onPreviewUrlChange(selectedImage.variants[0]?.url ?? null)
    }
  }, [images, selectedMediaId, onPreviewUrlChange])

  useEffect(() => {
    let cancelled = false

    async function loadImages() {
      try {
        setLoading(true)
        setError(null)
        setImages([])

        const collected = new Map<string, PostImage>()

        if (source === 'all') {
          let page = 1
          let hasMore = true

          while (hasMore) {
            const response = await mediaApi.list({
              page,
              limit: 50,
            })

            if (cancelled) return

            for (const media of response.data) {
              if (!media.isPubliclyEligible) continue

              collected.set(media.id, {
                id: media.id,
                width: media.width ?? 0,
                height: media.height ?? 0,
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

            hasMore = response.pagination.hasMore
            page += 1
          }
        } else {
          if (!sourceFolderId) {
            setImages([])
            return
          }

          let mediaPage = 1
          let postsPage = 1
          let hasMoreMedia = true
          let hasMorePosts = true

          while (hasMoreMedia || hasMorePosts) {
            const response = await foldersApi.getContents(sourceFolderId, {
              postsPage,
              mediaPage,
              limit: 50,
            })

            if (cancelled) return

            for (const media of response.data.media) {
              if (!media.isPubliclyEligible) continue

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
              for (const image of post.images) {
                if (!image.isPubliclyEligible) continue
                collected.set(image.id, image)
              }
            }

            hasMoreMedia = response.pagination.media.hasMore
            hasMorePosts = response.pagination.posts.hasMore

            if (hasMoreMedia) mediaPage += 1
            if (hasMorePosts) postsPage += 1
          }
        }

        if (!cancelled) {
          setImages(Array.from(collected.values()))
        }
      } catch (err) {
        console.error('Failed to load profile background images:', err)

        if (!cancelled) {
          setError('Failed to load images.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadImages()

    return () => {
      cancelled = true
    }
  }, [source, sourceFolderId])

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSource('all')}
          aria-pressed={source === 'all'}
          className={`rounded-lg border px-3 py-2 text-sm ${
            source === 'all' ? 'border-primary text-primary' : 'border-white/10'
          }`}
        >
          All images
        </button>

        <button
          type="button"
          onClick={() => setSource('folder')}
          aria-pressed={source === 'folder'}
          className={`rounded-lg border px-3 py-2 text-sm ${
            source === 'folder'
              ? 'border-primary text-primary'
              : 'border-white/10'
          }`}
        >
          Browse folders
        </button>
      </div>

      <div
        className={`grid min-h-48 grid-cols-1 gap-3 ${
          source === 'folder'
            ? 'sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]'
            : ''
        }`}
      >
        {source === 'folder' && (
          <aside className="bg-background-blend max-h-64 overflow-y-scroll border border-white/10 p-2">
            <ol>
              <FolderTree
                folders={folders}
                selectedFolderId={sourceFolderId}
                onSelectFolder={setSourceFolderId}
              />
            </ol>
          </aside>
        )}

        <div>
          {loading ? (
            <p className="p-3 text-sm opacity-60">Loading images...</p>
          ) : error ? (
            <p role="alert" className="error-feedback p-3">
              {error}
            </p>
          ) : images.length === 0 ? (
            <p className="p-3 text-sm opacity-60">
              {source === 'all'
                ? 'No publicly available images.'
                : 'No publicly available images in this folder.'}
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {images.map((image) => {
                const previewUrl = image.variants[0]?.url

                return (
                  <button
                    key={image.id}
                    type="button"
                    onClick={() => onSelect(image.id)}
                    aria-pressed={selectedMediaId === image.id}
                    className={`flex flex-col gap-2 border ${
                      selectedMediaId === image.id
                        ? 'border-primary'
                        : 'border-white/10'
                    }`}
                  >
                    {previewUrl ? (
                      <img
                        src={previewUrl}
                        alt="Background preview"
                        loading="lazy"
                        className="object-contain"
                      />
                    ) : (
                      <span className="text-xs opacity-50">No preview</span>
                    )}

                    <span className="text-xs">
                      {selectedMediaId === image.id
                        ? 'Selected'
                        : 'Use this image'}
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
        No image
      </button>
    </div>
  )
}

export default ProfileBackgroundImagePicker
