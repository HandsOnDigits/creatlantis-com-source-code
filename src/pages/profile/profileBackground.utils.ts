import type { PublicProfileCustomization } from '../../api/index'

export function getProfileBackgroundStyle(
  customization: PublicProfileCustomization | null,
): React.CSSProperties {
  const background = customization?.background

  if (!background || background.type === 'none') {
    return {}
  }

  if (background.type === 'color') {
    return {
      backgroundColor: background.color,
    }
  }

  if (background.type === 'gradient') {
    const stops = background.stops
      .map((stop) =>
        stop.position === undefined
          ? stop.color
          : `${stop.color} ${stop.position}%`,
      )
      .join(', ')

    return {
      backgroundImage:
        background.kind === 'linear'
          ? `linear-gradient(${background.angle}deg, ${stops})`
          : `radial-gradient(${stops})`,
    }
  }

  if (background.type === 'image') {
    const imageUrl = customization?.backgroundImageUrl
    const transparency = background.transparencyBackground

    const transparencyImage = transparency
      ? transparency.type === 'color'
        ? null
        : (() => {
            const stops = transparency.stops
              .map((stop) =>
                stop.position === undefined
                  ? stop.color
                  : `${stop.color} ${stop.position}%`,
              )
              .join(', ')

            return transparency.kind === 'linear'
              ? `linear-gradient(${transparency.angle}deg, ${stops})`
              : `radial-gradient(${stops})`
          })()
      : null

    const transparencyColor =
      transparency?.type === 'color' ? transparency.color : '#FFFFFF'

    const overlayOpacity = background.overlayOpacity ?? 0

    const overlay =
      background.overlayColor && overlayOpacity > 0
        ? `linear-gradient(rgba(${parseInt(background.overlayColor.slice(1, 3), 16)}, ${parseInt(background.overlayColor.slice(3, 5), 16)}, ${parseInt(background.overlayColor.slice(5, 7), 16)}, ${overlayOpacity}), rgba(${parseInt(background.overlayColor.slice(1, 3), 16)}, ${parseInt(background.overlayColor.slice(3, 5), 16)}, ${parseInt(background.overlayColor.slice(5, 7), 16)}, ${overlayOpacity}))`
        : null

    const layers = [
      ...(overlay ? [overlay] : []),
      ...(imageUrl ? [`url("${imageUrl}")`] : []),
      ...(transparencyImage ? [transparencyImage] : []),
    ]

    const positions = [
      ...(overlay ? ['center'] : []),
      ...(imageUrl
        ? [
            typeof background.position === 'string'
              ? background.position
              : `${background.position.x}% ${background.position.y}%`,
          ]
        : []),
      ...(transparencyImage ? ['center'] : []),
    ]

    const sizes = [
      ...(overlay ? ['100% 100%'] : []),
      ...(imageUrl ? [background.size] : []),
      ...(transparencyImage ? ['100% 100%'] : []),
    ]

    const repeats = [
      ...(overlay ? ['no-repeat'] : []),
      ...(imageUrl ? [background.repeat] : []),
      ...(transparencyImage ? ['no-repeat'] : []),
    ]

    return {
      backgroundColor: transparencyColor,
      backgroundImage: layers.length ? layers.join(', ') : undefined,
      backgroundPosition: positions.join(', '),
      backgroundSize: sizes.join(', '),
      backgroundRepeat: repeats.join(', '),
      backgroundAttachment: background.attachment,
    }
  }

  return {}
}
