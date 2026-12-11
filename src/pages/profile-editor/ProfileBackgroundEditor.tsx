import { useEffect, useState } from 'react'

import {
  foldersApi,
  profilesApi,
  referencesApi,
  type Folder,
  type ProfileBackgroundConfig,
} from '../../api/index'

import { HorizontalHR } from '../../components/HRLines'
import ProfileBackgroundImagePicker from './ProfileBackgroundImagePicker'

function hexToRgba(hex: string, opacity: number) {
  const value = hex.replace('#', '')
  const red = parseInt(value.slice(0, 2), 16)
  const green = parseInt(value.slice(2, 4), 16)
  const blue = parseInt(value.slice(4, 6), 16)

  return `rgba(${red}, ${green}, ${blue}, ${opacity})`
}

function getBackgroundPosition(
  position: Extract<ProfileBackgroundConfig, { type: 'image' }>['position'],
) {
  if (typeof position === 'string') return position

  return `${position.x}% ${position.y}%`
}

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
  const [savedBackgroundReferenceId, setSavedBackgroundReferenceId] = useState<
    string | null
  >(null)
  const [backgroundImageUrl, setBackgroundImageUrl] = useState<string | null>(
    null,
  )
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
        setSavedBackgroundReferenceId(
          customizationResponse.data.backgroundReferenceId ?? null,
        )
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

  async function saveBackground() {
    let createdReferenceId: string | null = null

    try {
      setSaving(true)
      setError(null)
      setSuccess(false)

      const previousReferenceId = savedBackgroundReferenceId

      let referenceId =
        background.type === 'image' ? backgroundReferenceId : null

      if (background.type === 'image') {
        if (!backgroundMediaId) {
          setError('Please select a background image.')
          return
        }

        if (!referenceId) {
          const referenceResponse =
            await referencesApi.create(backgroundMediaId)

          referenceId = referenceResponse.data.id
          createdReferenceId = referenceId

          setBackgroundReferenceId(referenceId)
          setBackgroundImageUrl(referenceResponse.data.url)
        }
      }

      await profilesApi.updateMyCustomization({
        background,
        backgroundMediaId:
          background.type === 'image' ? backgroundMediaId : null,
        backgroundReferenceId: referenceId,
      })

      setSavedBackgroundReferenceId(referenceId)
      setSuccess(true)

      if (previousReferenceId && previousReferenceId !== referenceId) {
        try {
          await referencesApi.revoke(previousReferenceId)
        } catch (cleanupError) {
          console.error(
            'Failed to revoke previous profile background reference:',
            cleanupError,
          )
        }
      }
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

  function getPreviewStyle(): React.CSSProperties {
    if (background.type === 'color') {
      return {
        backgroundColor: background.color,
      }
    }

    if (background.type === 'gradient') {
      const stops = background.stops
        .map((stop, index) => `${stop.color} ${stop.position ?? index * 100}%`)
        .join(', ')

      return {
        backgroundImage:
          background.kind === 'linear'
            ? `linear-gradient(${background.angle}deg, ${stops})`
            : `radial-gradient(${stops})`,
      }
    }

    if (background.type === 'image') {
      const overlay =
        background.overlayOpacity && background.overlayOpacity > 0
          ? `linear-gradient(${hexToRgba(
              background.overlayColor ?? '#000000',
              background.overlayOpacity,
            )}, ${hexToRgba(
              background.overlayColor ?? '#000000',
              background.overlayOpacity,
            )}), `
          : ''

      return {
        backgroundColor: '#202020',
        backgroundImage: backgroundImageUrl
          ? `${overlay}url("${backgroundImageUrl}")`
          : undefined,
        backgroundSize: background.size,
        backgroundPosition: getBackgroundPosition(background.position),
        backgroundRepeat: background.repeat,
        backgroundAttachment: background.attachment,
      }
    }

    return {}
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
            } else if (type === 'color') {
              updateBackground({ type: 'color', color: '#202020' })
              setBackgroundMediaId(null)
              setBackgroundImageUrl(null)
              setBackgroundReferenceId(null)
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
        <label className="flex items-center gap-3">
          <span className="text-sm">Background color</span>
          <input
            type="color"
            value={background.color}
            onChange={(event) =>
              updateBackground({
                type: 'color',
                color: event.target.value.toUpperCase(),
              })
            }
          />
          <span className="font-mono text-sm">{background.color}</span>
        </label>
      )}

      {background.type === 'gradient' && (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-sm">Gradient type</span>
            <select
              value={background.kind}
              onChange={(event) =>
                updateBackground({
                  ...background,
                  kind: event.target.value as 'linear' | 'radial',
                })
              }
              className="bg-background-blend rounded border border-current/30 p-2"
            >
              <option value="linear">Linear</option>
              <option value="radial">Radial</option>
            </select>
          </label>

          {background.kind === 'linear' && (
            <label className="flex flex-col gap-1">
              <span className="text-sm">Angle: {background.angle}°</span>
              <input
                type="range"
                min="0"
                max="360"
                value={background.angle}
                onChange={(event) =>
                  updateBackground({
                    ...background,
                    angle: Number(event.target.value),
                  })
                }
              />
            </label>
          )}

          {background.stops.map((stop, index) => (
            <div key={index} className="flex flex-wrap items-center gap-3">
              <span className="text-sm">Color {index + 1}</span>
              <input
                type="color"
                value={stop.color}
                onChange={(event) =>
                  updateBackground({
                    ...background,
                    stops: background.stops.map((item, i) =>
                      i === index
                        ? { ...item, color: event.target.value.toUpperCase() }
                        : item,
                    ),
                  })
                }
              />
              <span className="font-mono text-xs">{stop.color}</span>
              <input
                type="number"
                min="0"
                max="100"
                value={stop.position ?? index * 100}
                aria-label={`Color ${index + 1} position`}
                onChange={(event) =>
                  updateBackground({
                    ...background,
                    stops: background.stops.map((item, i) =>
                      i === index
                        ? { ...item, position: Number(event.target.value) }
                        : item,
                    ),
                  })
                }
                className="w-20 rounded border border-current/30 bg-transparent p-1"
              />
              <span className="text-xs opacity-60">%</span>

              {background.stops.length > 2 && (
                <button
                  type="button"
                  className="cancel"
                  onClick={() =>
                    updateBackground({
                      ...background,
                      stops: background.stops.filter((_, i) => i !== index),
                    })
                  }
                >
                  Remove
                </button>
              )}
            </div>
          ))}

          {background.stops.length < 8 && (
            <button
              type="button"
              className="cancel self-start"
              onClick={() =>
                updateBackground({
                  ...background,
                  stops: [
                    ...background.stops,
                    { color: '#FFFFFF', position: 100 },
                  ],
                })
              }
            >
              Add color stop
            </button>
          )}
        </div>
      )}

      {background.type === 'image' && (
        <div className="flex flex-col gap-4">
          <ProfileBackgroundImagePicker
            folders={folders}
            selectedMediaId={backgroundMediaId}
            onSelect={(mediaId) => {
              if (mediaId !== backgroundMediaId) {
                setBackgroundReferenceId(null)
              }

              setBackgroundMediaId(mediaId)

              if (!mediaId) {
                setBackgroundImageUrl(null)
                setBackgroundReferenceId(null)
              }

              setSuccess(false)
            }}
            onPreviewUrlChange={setBackgroundImageUrl}
          />

          <label className="flex flex-col gap-1">
            <span className="text-sm">Image size</span>
            <select
              value={background.size}
              onChange={(event) =>
                updateBackground({
                  ...background,
                  size: event.target.value as 'cover' | 'contain' | 'auto',
                })
              }
              className="bg-background-blend rounded border border-current/30 p-2"
            >
              <option value="cover">Cover</option>
              <option value="contain">Contain</option>
              <option value="auto">Original size</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-sm">Image position</span>
            <select
              value={
                typeof background.position === 'string'
                  ? background.position
                  : 'custom'
              }
              onChange={(event) => {
                const value = event.target.value
                updateBackground({
                  ...background,
                  position:
                    value === 'custom'
                      ? { x: 50, y: 50 }
                      : (value as
                          'center' | 'top' | 'bottom' | 'left' | 'right'),
                })
              }}
              className="bg-background-blend rounded border border-current/30 p-2"
            >
              <option value="center">Center</option>
              <option value="top">Top</option>
              <option value="bottom">Bottom</option>
              <option value="left">Left</option>
              <option value="right">Right</option>
              <option value="custom">Custom</option>
            </select>
          </label>

          {typeof background.position !== 'string' && (
            <div className="grid grid-cols-2 gap-3">
              {(['x', 'y'] as const).map((axis) => (
                <label key={axis} className="flex flex-col gap-1 text-sm">
                  {axis === 'x' ? 'Horizontal' : 'Vertical'}:{' '}
                  {background.position[axis]}%
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={background.position[axis]}
                    onChange={(event) =>
                      updateBackground({
                        ...background,
                        position: {
                          ...(background.position as { x: number; y: number }),
                          [axis]: Number(event.target.value),
                        },
                      })
                    }
                  />
                </label>
              ))}
            </div>
          )}

          <label className="flex flex-col gap-1">
            <span className="text-sm">Repeat</span>
            <select
              value={background.repeat}
              onChange={(event) =>
                updateBackground({
                  ...background,
                  repeat: event.target.value as
                    'no-repeat' | 'repeat' | 'repeat-x' | 'repeat-y',
                })
              }
              className="bg-background-blend rounded border border-current/30 p-2"
            >
              <option value="no-repeat">No repeat</option>
              <option value="repeat">Repeat</option>
              <option value="repeat-x">Repeat horizontally</option>
              <option value="repeat-y">Repeat vertically</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-sm">Attachment</span>
            <select
              value={background.attachment}
              onChange={(event) =>
                updateBackground({
                  ...background,
                  attachment: event.target.value as 'scroll' | 'fixed',
                })
              }
              className="bg-background-blend rounded border border-current/30 p-2"
            >
              <option value="scroll">Scroll</option>
              <option value="fixed">Fixed</option>
            </select>
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              Overlay color
              <input
                type="color"
                value={background.overlayColor ?? '#000000'}
                onChange={(event) =>
                  updateBackground({
                    ...background,
                    overlayColor: event.target.value.toUpperCase(),
                  })
                }
              />
            </label>

            <label className="flex flex-col gap-1 text-sm">
              Overlay opacity:{' '}
              {Math.round((background.overlayOpacity ?? 0) * 100)}%
              <input
                type="range"
                min="0"
                max="100"
                value={(background.overlayOpacity ?? 0) * 100}
                onChange={(event) =>
                  updateBackground({
                    ...background,
                    overlayOpacity: Number(event.target.value) / 100,
                  })
                }
              />
            </label>
          </div>
        </div>
      )}

      <div>
        <h3 className="mb-2 font-semibold">Live preview</h3>
        <div
          className="flex min-h-48 items-center justify-center overflow-hidden rounded-lg border border-current/20 p-6"
          style={getPreviewStyle()}
        >
          <span className="rounded bg-black/40 px-4 py-2 text-white">
            Your profile background
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={saveBackground}
          disabled={
            saving || (background.type === 'image' && !backgroundMediaId)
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
