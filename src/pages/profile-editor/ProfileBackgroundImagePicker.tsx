import { useEffect, useState } from 'react'

import { foldersApi, type Folder } from '../../api/index'
import type { PostImage } from '../../api/posts'

import FolderTree from '../../components/folders/FolderTree'

interface ProfileBackgroundImagePickerProps {
  folders: Folder[]
  selectedMediaId: string | null
  onSelect: (mediaId: string | null) => void
  onPreviewUrlChange: (url: string | null) => void
}

function ProfileBackgroundImagePicker({
  folders,
  selectedMediaId,
  onSelect,
  onPreviewUrlChange,
}: ProfileBackgroundImagePickerProps) {
  const [sourceFolderId, setSourceFolderId] = useState<string | null>(
    folders[0]?.id ?? null,
  )
  const [images, setImages] = useState<PostImage[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!selectedMediaId) {
      onPreviewUrlChange(null)
      return
    }

    const selectedImage = images.find((image) => image.id === selectedMediaId)

    if (selectedImage) {
      onPreviewUrlChange(selectedImage.variants[0]?.url ?? null)
    }
  }, [images, selectedMediaId, onPreviewUrlChange])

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
        let mediaPage = 1
        let postsPage = 1
        let hasMoreMedia = true
        let hasMorePosts = true

        while (hasMoreMedia || hasMorePosts) {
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
            for (const image of post.images) {
              collected.set(image.id, image)
            }
          }

          hasMoreMedia = response.pagination.media.hasMore
          hasMorePosts = response.pagination.posts.hasMore

          if (hasMoreMedia) mediaPage += 1
          if (hasMorePosts) postsPage += 1
        }

        if (!cancelled) {
          setImages(Array.from(collected.values()))
        }
      } catch (err) {
        console.error('Failed to load profile background images:', err)

        if (!cancelled) {
          setError('No images in this folder.')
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

  useEffect(() => {
    if (!sourceFolderId && folders.length > 0) {
      setSourceFolderId(folders[0].id)
    }
  }, [folders, sourceFolderId])

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm opacity-70">
        Choose an image from one of your folders. Private images can be used
        through a media reference.
      </p>

      <div className="grid min-h-48 grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <aside className="bg-background-blend max-h-64 overflow-y-scroll border border-white/10 p-2">
          <ol>
            <FolderTree
              folders={folders}
              selectedFolderId={sourceFolderId}
              onSelectFolder={setSourceFolderId}
            />
          </ol>
        </aside>

        <div>
          {loading ? (
            <p className="p-3 text-sm opacity-60">Loading images...</p>
          ) : error ? (
            <p role="alert" className="error-feedback p-3">
              {error}
            </p>
          ) : images.length === 0 ? (
            <p className="p-3 text-sm opacity-60">No images in this folder.</p>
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
                    className={`flex flex-col gap-2 ${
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
