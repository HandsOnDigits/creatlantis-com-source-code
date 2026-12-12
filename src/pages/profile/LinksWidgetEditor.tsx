import { useEffect, useState } from 'react'

import {
  foldersApi,
  referencesApi,
  type Folder,
  type PostImage,
} from '../../api/index'
import type { ProfileLink } from '../../api/profiles'

interface LinksWidgetEditorProps {
  widgetId: string
  title?: string
  links: ProfileLink[]
  onSave: (
    widgetId: string,
    title: string,
    links: ProfileLink[],
  ) => Promise<void>
  onClose: () => void
}

export default function LinksWidgetEditor({
  widgetId,
  title,
  links,
  onSave,
  onClose,
}: LinksWidgetEditorProps) {
  const [folders, setFolders] = useState<Folder[]>([])
  const [images, setImages] = useState<PostImage[]>([])
  const [loadingFolders, setLoadingFolders] = useState(true)
  const [loadingImages, setLoadingImages] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [draftLinks, setDraftLinks] = useState<ProfileLink[]>(links)
  const [sourceFolderId, setSourceFolderId] = useState<string | null>(null)
  const [selectedMediaId, setSelectedMediaId] = useState<string | null>(null)
  const [selectedReferenceId, setSelectedReferenceId] = useState<string | null>(
    null,
  )

  const [creatingReferenceForMediaId, setCreatingReferenceForMediaId] =
    useState<string | null>(null)

  const [editingLinkId, setEditingLinkId] = useState<string | null>(null)
  const [linkType, setLinkType] = useState<'image' | 'icon'>('image')
  const [linkLabel, setLinkLabel] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [imageSource, setImageSource] = useState<'media' | 'external'>('media')
  const [imageUrl, setImageUrl] = useState('')
  const [icon, setIcon] = useState('')
  const [draftTitle, setDraftTitle] = useState(title ?? '')

  // Load folders
  useEffect(() => {
    let cancelled = false

    async function loadFolders() {
      try {
        setLoadingFolders(true)
        setError(null)

        const response = await foldersApi.list()

        if (cancelled) return

        setFolders(response.data)

        if (response.data.length > 0) {
          setSourceFolderId(response.data[0].id)
        }
      } catch (err) {
        console.error('Failed to load folders for Links editor:', err)

        if (!cancelled) {
          setError('Unable to load your folders.')
        }
      } finally {
        if (!cancelled) {
          setLoadingFolders(false)
        }
      }
    }

    void loadFolders()

    return () => {
      cancelled = true
    }
  }, [])

  // Load images
  useEffect(() => {
    if (!sourceFolderId) {
      setImages([])
      return
    }

    const folderId = sourceFolderId

    let cancelled = false

    async function loadImages() {
      try {
        setLoadingImages(true)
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
        console.error('Failed to load images for Links editor:', err)

        if (!cancelled) {
          setError('Unable to load images from this folder.')
        }
      } finally {
        if (!cancelled) {
          setLoadingImages(false)
        }
      }
    }

    void loadImages()

    return () => {
      cancelled = true
    }
  }, [sourceFolderId])

  function selectMedia(image: PostImage) {
    setSelectedMediaId(image.id)
    setSelectedReferenceId(null)
  }

  async function handleCreateReference() {
    if (!selectedMediaId || creatingReferenceForMediaId !== null) return

    const image = images.find((item) => item.id === selectedMediaId)

    if (!image || image.isPubliclyEligible) return

    const confirmed = window.confirm(
      'This image is private. Creating a public reference will allow visitors to see it in this Links widget. The reference remains active until you revoke it. Do you want to continue?',
    )

    if (!confirmed) return

    try {
      setCreatingReferenceForMediaId(selectedMediaId)
      setError(null)

      const response = await referencesApi.create(selectedMediaId)

      setSelectedReferenceId(response.data.id)
    } catch (err) {
      console.error('Failed to create image reference:', err)
      setError('Unable to make this image publicly available.')
    } finally {
      setCreatingReferenceForMediaId(null)
    }
  }

  function resetLinkForm() {
    setEditingLinkId(null)
    setLinkType('image')
    setLinkLabel('')
    setLinkUrl('')
    setImageSource('media')
    setImageUrl('')
    setIcon('')
    setSelectedMediaId(null)
    setSelectedReferenceId(null)
  }

  function startEditingLink(link: ProfileLink) {
    setEditingLinkId(link.id)
    setLinkType(link.type)
    setLinkLabel(link.label)
    setLinkUrl(link.url)
    setImageSource(link.imageSource ?? 'media')
    setImageUrl(link.imageUrl ?? '')
    setIcon(link.icon ?? '')
    setSelectedMediaId(link.mediaId ?? null)
    setSelectedReferenceId(link.referenceId ?? null)
  }

  function saveLinkToDraft() {
    const label = linkLabel.trim()
    const url = linkUrl.trim()

    if (!label || !url) {
      setError('A label and destination URL are required.')
      return
    }

    try {
      const destination = new URL(url)

      if (!['http:', 'https:'].includes(destination.protocol)) {
        throw new Error('Invalid protocol')
      }
    } catch {
      setError('Enter a valid HTTP or HTTPS destination URL.')
      return
    }

    let updatedLink: ProfileLink

    if (linkType === 'image') {
      if (imageSource === 'media') {
        if (!selectedMediaId) {
          setError('Select an image from your media library.')
          return
        }

        const selectedImage = images.find(
          (image) => image.id === selectedMediaId,
        )

        if (!selectedImage) {
          setError('The selected image is no longer available.')
          return
        }

        if (!selectedImage.isPubliclyEligible && !selectedReferenceId) {
          setError('Enable public access for this private image first.')
          return
        }

        updatedLink = {
          id: editingLinkId ?? crypto.randomUUID(),
          type: 'image',
          label,
          url,
          imageSource: 'media',
          mediaId: selectedMediaId,
          ...(selectedReferenceId ? { referenceId: selectedReferenceId } : {}),
        }
      } else {
        const externalUrl = imageUrl.trim()

        try {
          const parsed = new URL(externalUrl)

          if (!['http:', 'https:'].includes(parsed.protocol)) {
            throw new Error('Invalid protocol')
          }
        } catch {
          setError('Enter a valid HTTP or HTTPS image URL.')
          return
        }

        updatedLink = {
          id: editingLinkId ?? crypto.randomUUID(),
          type: 'image',
          label,
          url,
          imageSource: 'external',
          imageUrl: externalUrl,
        }
      }
    } else {
      if (!icon.trim()) {
        setError('Enter an icon name.')
        return
      }

      updatedLink = {
        id: editingLinkId ?? crypto.randomUUID(),
        type: 'icon',
        label,
        url,
        icon: icon.trim(),
      }
    }

    setDraftLinks((current) => {
      if (editingLinkId) {
        return current.map((link) =>
          link.id === editingLinkId ? updatedLink : link,
        )
      }

      if (current.length >= 20) {
        setError('A Links widget can contain at most 20 links.')
        return current
      }

      return [...current, updatedLink]
    })

    setError(null)
    resetLinkForm()
  }

  function removeLink(linkId: string) {
    setDraftLinks((current) => current.filter((link) => link.id !== linkId))

    if (editingLinkId === linkId) {
      resetLinkForm()
    }
  }

  async function saveAllLinks() {
    try {
      setSaving(true)
      setError(null)

      await onSave(widgetId, draftTitle.trim(), draftLinks)
      onClose()
    } catch (err) {
      console.error('Failed to save Links widget:', err)
      setError('Unable to save Links widget.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="bg-bg flex flex-col gap-4 rounded-lg p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold">Edit Links</h2>

        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="rounded px-3 py-1 hover:bg-current/10"
        >
          Close
        </button>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-sm">Widget title</span>
        <input
          value={draftTitle}
          onChange={(event) => setDraftTitle(event.target.value)}
          maxLength={100}
          placeholder="e.g. Find me online"
          className="rounded border border-current/20 p-2"
        />
      </label>

      <div className="flex flex-col gap-3">
        <h3 className="font-semibold">
          {editingLinkId ? 'Edit link' : 'Add a link'}
        </h3>

        <label className="flex flex-col gap-1">
          <span className="text-sm">Link type</span>
          <select
            value={linkType}
            onChange={(event) =>
              setLinkType(event.target.value as 'image' | 'icon')
            }
            className="rounded border border-current/20 p-2"
          >
            <option value="image">Image button</option>
            <option value="icon">Icon and text</option>
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm">Label / image description</span>
          <input
            value={linkLabel}
            onChange={(event) => setLinkLabel(event.target.value)}
            maxLength={100}
            placeholder="e.g. My portfolio"
            className="rounded border border-current/20 p-2"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm">Destination URL</span>
          <input
            type="url"
            value={linkUrl}
            onChange={(event) => setLinkUrl(event.target.value)}
            placeholder="https://example.com"
            className="rounded border border-current/20 p-2"
          />
        </label>

        {linkType === 'image' ? (
          <>
            <label className="flex flex-col gap-1">
              <span className="text-sm">Image source</span>
              <select
                value={imageSource}
                onChange={(event) =>
                  setImageSource(event.target.value as 'media' | 'external')
                }
                className="rounded border border-current/20 p-2"
              >
                <option value="media">Media library</option>
                <option value="external">External image URL</option>
              </select>
            </label>

            {imageSource === 'external' ? (
              <label className="flex flex-col gap-1">
                <span className="text-sm">Image URL</span>
                <input
                  type="url"
                  value={imageUrl}
                  onChange={(event) => setImageUrl(event.target.value)}
                  placeholder="https://example.com/image.jpg"
                  className="rounded border border-current/20 p-2"
                />
              </label>
            ) : (
              <div className="flex flex-col gap-3">
                {loadingFolders ? (
                  <p className="text-sm opacity-60">Loading folders...</p>
                ) : folders.length === 0 ? (
                  <p className="text-sm opacity-60">
                    You don't have any folders yet.
                  </p>
                ) : (
                  <label className="flex flex-col gap-1">
                    <span className="text-sm">Folder</span>
                    <select
                      value={sourceFolderId ?? ''}
                      onChange={(event) =>
                        setSourceFolderId(event.target.value || null)
                      }
                      className="rounded border border-current/20 p-2"
                    >
                      {folders.map((folder) => (
                        <option key={folder.id} value={folder.id}>
                          {folder.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {loadingImages ? (
                  <p className="text-sm opacity-60">Loading images...</p>
                ) : images.length === 0 ? (
                  <p className="text-sm opacity-60">
                    No images found in this folder.
                  </p>
                ) : (
                  <div className="grid max-h-64 grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3">
                    {images.map((image) => {
                      const previewUrl =
                        image.variants[0]?.url ?? image.originalUrl

                      return (
                        <button
                          key={image.id}
                          type="button"
                          onClick={() => selectMedia(image)}
                          aria-pressed={selectedMediaId === image.id}
                          className={`flex flex-col gap-2 rounded-lg border p-2 text-left ${
                            selectedMediaId === image.id
                              ? 'border-primary'
                              : 'border-current/10'
                          }`}
                        >
                          <div className="flex aspect-video w-full items-center justify-center overflow-hidden rounded bg-current/5">
                            {previewUrl ? (
                              <img
                                src={previewUrl}
                                alt=""
                                loading="lazy"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="text-xs opacity-50">
                                No preview
                              </span>
                            )}
                          </div>

                          <span className="text-xs">
                            {selectedMediaId === image.id
                              ? 'Selected'
                              : 'Select image'}
                          </span>

                          {!image.isPubliclyEligible && (
                            <span className="text-xs opacity-60">
                              Private image
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}

                {selectedMediaId &&
                  images.find((image) => image.id === selectedMediaId)
                    ?.isPubliclyEligible === false && (
                    <div className="flex flex-col gap-2">
                      <p className="text-sm opacity-70">
                        This image is private. It needs a public reference
                        before visitors can see it.
                      </p>

                      <button
                        type="button"
                        onClick={() => void handleCreateReference()}
                        disabled={
                          creatingReferenceForMediaId !== null ||
                          selectedReferenceId !== null
                        }
                        className="cancel self-start"
                      >
                        {creatingReferenceForMediaId === selectedMediaId
                          ? 'Creating reference...'
                          : selectedReferenceId
                            ? 'Public access enabled'
                            : 'Enable public access'}
                      </button>
                    </div>
                  )}
              </div>
            )}
          </>
        ) : (
          <label className="flex flex-col gap-1">
            <span className="text-sm">Icon name</span>
            <input
              value={icon}
              onChange={(event) => setIcon(event.target.value)}
              maxLength={64}
              placeholder="e.g. globe"
              className="rounded border border-current/20 p-2"
            />
          </label>
        )}

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={saveLinkToDraft} className="submit">
            {editingLinkId ? 'Update link' : 'Add link'}
          </button>

          {editingLinkId && (
            <button type="button" onClick={resetLinkForm} className="cancel">
              Cancel editing
            </button>
          )}
        </div>
      </div>

      <hr className="border-current/10" />

      <div className="flex flex-col gap-3">
        <h3 className="font-semibold">
          Links in this widget ({draftLinks.length}/20)
        </h3>

        {draftLinks.length === 0 ? (
          <p className="text-sm opacity-60">No links added yet.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {draftLinks.map((link) => (
              <div
                key={link.id}
                className="flex items-center justify-between gap-3 rounded border border-current/10 p-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{link.label}</p>
                  <p className="truncate text-xs opacity-60">{link.url}</p>
                  <p className="text-xs opacity-50">
                    {link.type === 'image' ? 'Image button' : 'Icon and text'}
                  </p>
                </div>

                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => startEditingLink(link)}
                    className="edit"
                  >
                    Edit
                  </button>

                  <button
                    type="button"
                    onClick={() => removeLink(link.id)}
                    className="delete"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="error-feedback">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="cancel"
        >
          Cancel
        </button>

        <button
          type="button"
          onClick={() => void saveAllLinks()}
          disabled={saving}
          className="submit"
        >
          {saving ? 'Saving...' : 'Save links'}
        </button>
      </div>
    </div>
  )
}
