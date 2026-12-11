import type { Folder, ProfileBackgroundConfig } from '../../../api/index'

import type { ImageTransparencyBackground } from '../../../api/profiles'
import GradientEditor from './GradientEditor'
import ProfileBackgroundImagePicker from '../ProfileBackgroundImagePicker'

type ImageBackground = Extract<ProfileBackgroundConfig, { type: 'image' }>

interface ImageBackgroundEditorProps {
  background: ImageBackground
  onChange: (background: ImageBackground) => void
  folders: Folder[]
  selectedMediaId: string | null
  onSelect: (mediaId: string | null) => void
  onPreviewUrlChange: (url: string | null) => void
  referenceUrl: string
  onReferenceUrlChange: (url: string) => void
  resolvingReference: boolean
  onResolveReference: () => void
}

function ImageBackgroundEditor({
  background,
  onChange,
  folders,
  selectedMediaId,
  onSelect,
  onPreviewUrlChange,
  referenceUrl,
  onReferenceUrlChange,
  resolvingReference,
  onResolveReference,
}: ImageBackgroundEditorProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label
          htmlFor="profile-background-reference"
          className="text-sm font-medium"
        >
          Use an existing media-reference URL
        </label>

        <input
          id="profile-background-reference"
          type="url"
          value={referenceUrl}
          onChange={(event) => onReferenceUrlChange(event.target.value)}
          placeholder="https://your-creatlantis-api/api/references/public/..."
          className="bg-background-blend w-full rounded border border-current/30 p-2"
        />

        <button
          type="button"
          className="cancel self-start"
          onClick={onResolveReference}
          disabled={resolvingReference || !referenceUrl.trim()}
        >
          {resolvingReference ? 'Validating URL...' : 'Use this reference'}
        </button>

        <p>
          Only permanent, active CreAtlantis media references belonging to your
          account can be used. Or choose a publicly available image for your
          profile background.
        </p>
      </div>

      <ProfileBackgroundImagePicker
        folders={folders}
        selectedMediaId={selectedMediaId}
        onSelect={onSelect}
        onPreviewUrlChange={onPreviewUrlChange}
      />

      <label className="flex flex-col gap-1">
        <span className="text-sm">Image size</span>
        <select
          value={background.size}
          onChange={(event) =>
            onChange({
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
            onChange({
              ...background,
              position:
                value === 'custom'
                  ? { x: 50, y: 50 }
                  : (value as 'center' | 'top' | 'bottom' | 'left' | 'right'),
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

      {typeof background.position !== 'string' &&
        (() => {
          const position = background.position

          return (
            <div className="grid grid-cols-2 gap-3">
              {(['x', 'y'] as const).map((axis) => (
                <label key={axis} className="flex flex-col gap-1 text-sm">
                  {axis === 'x' ? 'Horizontal' : 'Vertical'}: {position[axis]}%
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={position[axis]}
                    onChange={(event) =>
                      onChange({
                        ...background,
                        position: {
                          ...position,
                          [axis]: Number(event.target.value),
                        },
                      })
                    }
                  />
                </label>
              ))}
            </div>
          )
        })()}

      <label className="flex flex-col gap-1">
        <span className="text-sm">Repeat</span>
        <select
          value={background.repeat}
          onChange={(event) =>
            onChange({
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
            onChange({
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

      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">
            Transparent areas background
          </span>
          <select
            value={background.transparencyBackground?.type ?? 'color'}
            onChange={(event) => {
              const transparencyBackground: ImageTransparencyBackground =
                event.target.value === 'gradient'
                  ? {
                      type: 'gradient',
                      kind: 'linear',
                      angle: 90,
                      stops: [
                        { color: '#FFFFFF', position: 0 },
                        { color: '#8080FF', position: 100 },
                      ],
                    }
                  : {
                      type: 'color',
                      color: '#FFFFFF',
                    }

              onChange({ ...background, transparencyBackground })
            }}
            className="bg-background-blend rounded border border-current/30 p-2"
          >
            <option value="color">Solid color</option>
            <option value="gradient">Gradient</option>
          </select>
        </label>

        {(() => {
          const transparencyBackground = background.transparencyBackground ?? {
            type: 'color' as const,
            color: '#FFFFFF',
          }

          if (transparencyBackground.type === 'color') {
            return (
              <label className="flex items-center gap-2 text-sm">
                Background color
                <input
                  type="color"
                  value={transparencyBackground.color}
                  onChange={(event) =>
                    onChange({
                      ...background,
                      transparencyBackground: {
                        type: 'color',
                        color: event.target.value.toUpperCase(),
                      },
                    })
                  }
                />
              </label>
            )
          }

          return (
            <GradientEditor
              background={transparencyBackground}
              onChange={(gradient) =>
                onChange({
                  ...background,
                  transparencyBackground: {
                    type: 'gradient',
                    ...gradient,
                  },
                })
              }
            />
          )
        })()}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          Overlay color
          <input
            type="color"
            value={background.overlayColor ?? '#000000'}
            onChange={(event) =>
              onChange({
                ...background,
                overlayColor: event.target.value.toUpperCase(),
              })
            }
          />
        </label>

        <label className="flex flex-col gap-1 text-sm">
          Overlay opacity: {Math.round((background.overlayOpacity ?? 0) * 100)}%
          <input
            type="range"
            min="0"
            max="100"
            value={(background.overlayOpacity ?? 0) * 100}
            onChange={(event) =>
              onChange({
                ...background,
                overlayOpacity: Number(event.target.value) / 100,
              })
            }
          />
        </label>
      </div>
    </div>
  )
}

export default ImageBackgroundEditor
