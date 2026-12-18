import { useEffect, useState } from 'react'

import {
  foldersApi,
  referencesApi,
  type Folder,
  type PostImage,
} from '../../api/index'
import type { ProfileLink } from '../../api/profiles'

import LinksMediaLibraryFields from './links-widget-editor/LinksMediaLibraryFields'
import LinksExternalImageFields from './links-widget-editor/LinksExternalImageFields'
import LinksIconFields from './links-widget-editor/LinksIconFields'
import LinksWidgetList from './links-widget-editor/LinksWidgetList'
import { HorizontalHR, VerticalHR } from '../../components/HRLines'

interface LinksWidgetEditorProps {
  widgetId: string
  title?: string
  links: ProfileLink[]
  buttonWidth?: number
  buttonHeight?: number
  onSave: (
    widgetId: string,
    title: string,
    links: ProfileLink[],
    buttonWidth: number,
    buttonHeight: number,
  ) => Promise<void>
  onClose: () => void
}

export default function LinksWidgetEditor({
  widgetId,
  title,
  links,
  buttonWidth,
  buttonHeight,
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
  const [referenceUrl, setReferenceUrl] = useState('')
  const [resolvingReference, setResolvingReference] = useState(false)

  const [editingLinkId, setEditingLinkId] = useState<string | null>(null)
  const [linkType, setLinkType] = useState<'image' | 'icon'>('image')
  const [linkLabel, setLinkLabel] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [imageSource, setImageSource] = useState<'media' | 'external'>('media')
  const [imageUrl, setImageUrl] = useState('')
  const [icon, setIcon] = useState('')
  const [iconColor, setIconColor] = useState('')
  const [draftTitle, setDraftTitle] = useState(title ?? '')
  const [draftButtonWidth, setDraftButtonWidth] = useState(buttonWidth ?? 180)
  const [draftButtonHeight, setDraftButtonHeight] = useState(buttonHeight ?? 48)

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
    setReferenceUrl('')
  }

  async function handleResolveReference() {
    if (!selectedMediaId || !referenceUrl.trim() || resolvingReference) {
      return
    }

    try {
      setResolvingReference(true)
      setError(null)

      const response = await referencesApi.resolve(referenceUrl.trim())

      if (!('mediaId' in response.data)) {
        throw new Error('This URL is not a media reference.')
      }

      setSelectedMediaId(response.data.mediaId)
      setSelectedReferenceId(response.data.id)
      setReferenceUrl(response.data.url)
    } catch (err) {
      console.error('Failed to resolve image reference:', err)
      setSelectedReferenceId(null)
      setError(
        'Unable to validate this reference. Check that it is permanent, active, and belongs to you.',
      )
    } finally {
      setResolvingReference(false)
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
    setIconColor('')
    setSelectedMediaId(null)
    setSelectedReferenceId(null)
    setReferenceUrl('')
  }

  async function startEditingLink(link: ProfileLink) {
    setEditingLinkId(link.id)
    setLinkType(link.type)
    setLinkLabel(link.label)
    setLinkUrl(link.url)
    setImageSource(link.imageSource ?? 'media')
    setImageUrl(link.imageUrl ?? '')
    setIcon(link.icon ?? '')
    setIconColor(link.color ?? '')
    setSelectedMediaId(link.mediaId ?? null)
    setSelectedReferenceId(link.referenceId ?? null)
    setReferenceUrl('')

    if (link.referenceId) {
      try {
        const response = await referencesApi.list()
        const reference = response.data.find(
          (item) => item.id === link.referenceId,
        )

        if (reference?.url) {
          setReferenceUrl(reference.url)
        } else {
          setError('The saved media reference is no longer available.')
        }
      } catch (err) {
        console.error('Failed to load saved media reference:', err)
        setError('Unable to load the saved media reference URL.')
      }
    }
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
          setError(
            'Select a public image or validate a private media reference.',
          )
          return
        }

        const selectedImage = images.find(
          (image) => image.id === selectedMediaId,
        )

        if (!selectedImage && !selectedReferenceId) {
          setError('The selected image is no longer available.')
          return
        }

        if (
          selectedImage &&
          !selectedImage.isPubliclyEligible &&
          !selectedReferenceId
        ) {
          setError('Validate a private media reference first.')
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
        ...(iconColor ? { color: iconColor } : {}),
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

  function reorderLinks(draggedId: string, targetId: string) {
    setDraftLinks((current) => {
      const fromIndex = current.findIndex((link) => link.id === draggedId)
      const toIndex = current.findIndex((link) => link.id === targetId)

      if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) {
        return current
      }

      const reordered = [...current]
      const [movedLink] = reordered.splice(fromIndex, 1)
      reordered.splice(toIndex, 0, movedLink)

      return reordered
    })
  }

  async function saveAllLinks() {
    try {
      setSaving(true)
      setError(null)

      await onSave(
        widgetId,
        draftTitle.trim(),
        draftLinks,
        draftButtonWidth,
        draftButtonHeight,
      )
      onClose()
    } catch (err) {
      console.error('Failed to save Links widget:', err)
      setError('Unable to save Links widget.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="bg-bg flex flex-col gap-4 rounded-lg p-4">
        <div>
          <h2 className="big-text font-bold">Edit Links</h2>

          <HorizontalHR />
        </div>

        <label className="flex flex-col gap-1">
          <h3 className="font-semibold">Widget title</h3>
          <input
            value={draftTitle}
            onChange={(event) => setDraftTitle(event.target.value)}
            maxLength={100}
            placeholder="e.g. Find me online"
            className="border-style bg-background-blend p-2"
          />
        </label>

        <div className="flex flex-col gap-3">
          <h3 className="font-semibold">Button dimensions</h3>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span>Width (px)</span>
              <input
                type="number"
                min={40}
                max={600}
                value={draftButtonWidth}
                onChange={(event) =>
                  setDraftButtonWidth(
                    Math.min(
                      600,
                      Math.max(40, Number(event.target.value) || 40),
                    ),
                  )
                }
                className="border-style bg-background-blend p-2"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span>Height (px)</span>
              <input
                type="number"
                min={24}
                max={200}
                value={draftButtonHeight}
                onChange={(event) =>
                  setDraftButtonHeight(
                    Math.min(
                      200,
                      Math.max(24, Number(event.target.value) || 24),
                    ),
                  )
                }
                className="border-style bg-background-blend p-2"
              />
            </label>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="font-semibold">
            {editingLinkId ? 'Edit link' : 'Add a link'}
          </h3>

          <label className="flex flex-col gap-1">
            <span>Link type</span>
            <select
              value={linkType}
              onChange={(event) =>
                setLinkType(event.target.value as 'image' | 'icon')
              }
              className="border-style bg-background-blend p-2"
            >
              <option value="image">Image button</option>
              <option value="icon">Icon and text</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span>Label / image description</span>
            <input
              value={linkLabel}
              onChange={(event) => setLinkLabel(event.target.value)}
              maxLength={100}
              placeholder="e.g. My portfolio"
              className="border-style bg-background-blend p-2"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span>Destination URL</span>
            <input
              type="url"
              value={linkUrl}
              onChange={(event) => setLinkUrl(event.target.value)}
              placeholder="https://example.com"
              className="border-style bg-background-blend p-2"
            />
          </label>

          {linkType === 'image' ? (
            <>
              <label className="flex flex-col gap-1">
                <span>Image source</span>
                <select
                  value={imageSource}
                  onChange={(event) =>
                    setImageSource(event.target.value as 'media' | 'external')
                  }
                  className="border-style bg-background-blend p-2"
                >
                  <option value="media">Media library</option>
                  <option value="external">External image URL</option>
                </select>
              </label>

              {imageSource === 'external' ? (
                <LinksExternalImageFields
                  imageUrl={imageUrl}
                  onChange={setImageUrl}
                />
              ) : (
                <LinksMediaLibraryFields
                  folders={folders}
                  images={images}
                  loadingFolders={loadingFolders}
                  loadingImages={loadingImages}
                  sourceFolderId={sourceFolderId}
                  selectedMediaId={selectedMediaId}
                  referenceUrl={referenceUrl}
                  selectedReferenceId={selectedReferenceId}
                  resolvingReference={resolvingReference}
                  onFolderChange={setSourceFolderId}
                  onSelectMedia={selectMedia}
                  onReferenceUrlChange={(url) => {
                    setReferenceUrl(url)
                    setSelectedReferenceId(null)
                  }}
                  onResolveReference={() => void handleResolveReference()}
                />
              )}
            </>
          ) : (
            <LinksIconFields
              icon={icon}
              color={iconColor}
              onChange={setIcon}
              onColorChange={setIconColor}
            />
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

        <LinksWidgetList
          links={draftLinks}
          onEdit={startEditingLink}
          onRemove={removeLink}
          onReorder={reorderLinks}
        />

        {error && (
          <p role="alert" className="error-feedback">
            {error}
          </p>
        )}
      </div>
      <div className="light-to-dark-gradient flex justify-center gap-3">
        <VerticalHR />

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

        <VerticalHR />
      </div>
    </>
  )
}
