import type { ProfileBackgroundConfig } from '../../../api/index'

interface BackgroundPreviewProps {
  background: ProfileBackgroundConfig
  imageUrl: string | null
}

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

function getPreviewStyle(
  background: ProfileBackgroundConfig,
  imageUrl: string | null,
): React.CSSProperties {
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
      backgroundColor: background.backgroundColor ?? '#FFFFFF',
      backgroundImage: imageUrl ? `${overlay}url("${imageUrl}")` : undefined,
      backgroundSize: background.size,
      backgroundPosition: getBackgroundPosition(background.position),
      backgroundRepeat: background.repeat,
      backgroundAttachment: background.attachment,
    }
  }

  return {}
}

function BackgroundPreview({ background, imageUrl }: BackgroundPreviewProps) {
  return (
    <div>
      <h3 className="mb-2 font-semibold">Live preview</h3>
      <div
        className="flex min-h-48 items-center justify-center overflow-hidden rounded-lg border border-current/20 p-6"
        style={getPreviewStyle(background, imageUrl)}
      >
        <span className="rounded bg-black/40 px-4 py-2 text-white">
          Your profile background
        </span>
      </div>
    </div>
  )
}

export default BackgroundPreview
