import { useEffect, useState } from 'react'

import {
  foldersApi,
  profilesApi,
  referencesApi,
  type Folder,
  type ProfileBackgroundConfig,
} from '../../../api/index'

import { HorizontalHR } from '../../../components/HRLines'

import GradientEditor from '../background/GradientEditor'
import SolidColorEditor from '../background/SolidColorEditor'
import ImageBackgroundEditor from '../background/ImageBackgroundEditor'
import BackgroundPreview from '../background/BackgroundPreview'

function ProfileBackgroundEditor() {
  const [background, setBackground] = useState<ProfileBackgroundConfig>({
    type: 'none',
  })
  const [backgroundMediaId, setBackgroundMediaId] = useState<string | null>(
    null,
  )
  const [backgroundReferenceId, setBackgroundReferenceId] = useState<
    string | null
  >(null)

  const [backgroundImageUrl, setBackgroundImageUrl] = useState<string | null>(
    null,
  )
  const [referenceUrl, setReferenceUrl] = useState('')
  const [resolvingReference, setResolvingReference] = useState(false)

  const [folders, setFolders] = useState<Folder[]>([])

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        setLoading(true)
        setError(null)

        const [customizationResponse, foldersResponse] = await Promise.all([
          profilesApi.getMyCustomization(),
          foldersApi.list(),
        ])

        if (cancelled) return

        setBackground(customizationResponse.data.background ?? { type: 'none' })
        setBackgroundMediaId(
          customizationResponse.data.backgroundMediaId ?? null,
        )
        setBackgroundReferenceId(
          customizationResponse.data.backgroundReferenceId ?? null,
        )
        setReferenceUrl(customizationResponse.data.backgroundImageUrl ?? '')
        setBackgroundImageUrl(
          customizationResponse.data.backgroundImageUrl ?? null,
        )
        setFolders(foldersResponse.data)
      } catch {
        if (!cancelled) {
          setError('Failed to load profile background settings.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [])

  async function resolveBackgroundReference() {
    const url = referenceUrl.trim()

    if (!url) {
      setError('Please enter an image URL.')
      return
    }

    try {
      setResolvingReference(true)
      setError(null)
      setSuccess(false)

      // Try resolving it as a CreAtlantis media reference first.
      try {
        const response = await referencesApi.resolve(url)

        if (!('mediaId' in response.data)) {
          throw new Error('This URL is not a media reference.')
        }

        setBackgroundMediaId(response.data.mediaId)
        setBackgroundReferenceId(response.data.id)
        setBackgroundImageUrl(response.data.url)
        setBackground((current) =>
          current.type === 'image'
            ? { ...current, imageUrl: undefined }
            : current,
        )
        setReferenceUrl(response.data.url)
        return
      } catch {
        // If it is not a valid CreAtlantis reference, validate it as an external URL.
      }

      const parsedUrl = new URL(url)

      if (
        !['http:', 'https:'].includes(parsedUrl.protocol) ||
        parsedUrl.username ||
        parsedUrl.password
      ) {
        throw new Error(
          'Image URL must use HTTP or HTTPS and cannot contain credentials.',
        )
      }

      setBackgroundMediaId(null)
      setBackgroundReferenceId(null)
      setBackgroundImageUrl(url)
      setBackground((current) =>
        current.type === 'image' ? { ...current, imageUrl: url } : current,
      )
      setReferenceUrl(url)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Please enter a valid CreAtlantis reference or HTTP(S) image URL.',
      )
    } finally {
      setResolvingReference(false)
    }
  }

  async function saveBackground() {
    let createdReferenceId: string | null = null

    try {
      setSaving(true)
      setError(null)
      setSuccess(false)

      let referenceId =
        background.type === 'image' && !background.imageUrl
          ? backgroundReferenceId
          : null

      let mediaId =
        background.type === 'image' && !background.imageUrl
          ? backgroundMediaId
          : null

      if (background.type === 'image' && !background.imageUrl) {
        if (!mediaId) {
          setError('Please select a background image or enter an image URL.')
          return
        }

        if (!referenceId) {
          const referenceResponse = await referencesApi.create(mediaId)

          referenceId = referenceResponse.data.id
          createdReferenceId = referenceId

          setBackgroundReferenceId(referenceId)
          setBackgroundImageUrl(referenceResponse.data.url)
        }
      }

      await profilesApi.updateMyCustomization({
        background,
        backgroundMediaId: mediaId,
        backgroundReferenceId: referenceId,
      })

      setSuccess(true)
    } catch (err) {
      if (createdReferenceId) {
        try {
          await referencesApi.revoke(createdReferenceId)
        } catch (cleanupError) {
          console.error(
            'Failed to revoke unused profile background reference:',
            cleanupError,
          )
        }

        setBackgroundReferenceId(null)
      }

      setError(
        err instanceof Error
          ? err.message
          : 'Failed to save profile background.',
      )
    } finally {
      setSaving(false)
    }
  }

  function updateBackground(next: ProfileBackgroundConfig) {
    setBackground(next)
    setSuccess(false)
  }

  if (loading) {
    return <p className="text-sm opacity-60">Loading background settings...</p>
  }

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-bold">Profile background</h2>
        <HorizontalHR />
        <p className="mt-1 text-sm opacity-60">
          Customize the background of your public profile.
        </p>
      </div>

      <label className="flex flex-col gap-2">
        <span className="text-sm font-medium">Background type</span>
        <select
          value={background.type}
          onChange={(event) => {
            const type = event.target.value

            if (type === 'none') {
              updateBackground({ type: 'none' })
              setBackgroundMediaId(null)
              setBackgroundImageUrl(null)
              setBackgroundReferenceId(null)
              setReferenceUrl('')
            } else if (type === 'color') {
              updateBackground({ type: 'color', color: '#202020' })
              setBackgroundMediaId(null)
              setBackgroundImageUrl(null)
              setBackgroundReferenceId(null)
              setReferenceUrl('')
            } else if (type === 'gradient') {
              updateBackground({
                type: 'gradient',
                kind: 'linear',
                angle: 90,
                stops: [
                  { color: '#202020', position: 0 },
                  { color: '#404080', position: 100 },
                ],
              })
              setBackgroundMediaId(null)
              setBackgroundImageUrl(null)
              setBackgroundReferenceId(null)
              setReferenceUrl('')
            } else if (type === 'image') {
              updateBackground({
                type: 'image',
                size: 'cover',
                position: 'center',
                repeat: 'no-repeat',
                attachment: 'scroll',
              })
            }
          }}
          className="bg-background-blend rounded border border-current/30 p-2"
        >
          <option value="none">None</option>
          <option value="color">Solid color</option>
          <option value="gradient">Gradient</option>
          <option value="image">Image</option>
        </select>
      </label>

      {background.type === 'color' && (
        <SolidColorEditor background={background} onChange={updateBackground} />
      )}

      {background.type === 'gradient' && (
        <GradientEditor
          background={background}
          onChange={(gradient) =>
            updateBackground({
              type: 'gradient',
              ...gradient,
            })
          }
        />
      )}

      {background.type === 'image' && (
        <ImageBackgroundEditor
          background={background}
          onChange={updateBackground}
          folders={folders}
          selectedMediaId={backgroundMediaId}
          onSelect={(mediaId) => {
            if (mediaId !== backgroundMediaId) {
              setBackgroundReferenceId(null)
              setReferenceUrl('')
              setBackgroundImageUrl(null)

              setBackground((current) =>
                current.type === 'image'
                  ? { ...current, imageUrl: undefined }
                  : current,
              )
            }

            setBackgroundMediaId(mediaId)

            if (!mediaId) {
              setBackgroundImageUrl(null)
              setBackgroundReferenceId(null)
              setReferenceUrl('')
            }

            setSuccess(false)
          }}
          onPreviewUrlChange={setBackgroundImageUrl}
          referenceUrl={referenceUrl}
          onReferenceUrlChange={setReferenceUrl}
          resolvingReference={resolvingReference}
          onResolveReference={resolveBackgroundReference}
        />
      )}

      <BackgroundPreview
        background={background}
        imageUrl={backgroundImageUrl}
      />

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={saveBackground}
          disabled={
            saving ||
            (background.type === 'image' &&
              !backgroundMediaId &&
              !background.imageUrl)
          }
          className="save"
        >
          {saving ? 'Saving background...' : 'Save background'}
        </button>

        <button
          type="button"
          className="cancel"
          onClick={() => {
            updateBackground({ type: 'none' })
            setBackgroundMediaId(null)
            setBackgroundImageUrl(null)
            setBackgroundReferenceId(null)
            setReferenceUrl('')
          }}
        >
          Reset background
        </button>

        {success && (
          <p role="status" className="text-green-500">
            Profile background saved.
          </p>
        )}
      </div>

      {error && (
        <p role="alert" className="error-feedback">
          {error}
        </p>
      )}
    </section>
  )
}

export default ProfileBackgroundEditor
