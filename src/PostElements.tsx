import type { PostImageVariant } from './api'

import RichContent from './components/RichContent'

// --- Journal Component ---
export function Journal({ contentHtml }: { contentHtml: string }) {
  return (
    <div className="journal post h-[40vh] overflow-y-scroll p-4 leading-relaxed sm:h-[65vh] md:h-[40vh]">
      <RichContent html={contentHtml} />
    </div>
  )
}

// --- Responsive B2 Image Component ---
export function Image({
  variants,
  originalUrl,
  width,
  height,
  alt,
  onClick,
  className = '',
  useOriginal = false,
}: {
  variants: PostImageVariant[]
  originalUrl?: string | null
  width?: number | null
  height?: number | null
  alt: string
  onClick?: () => void
  className?: string
  useOriginal?: boolean
}) {
  const webp = variants
    .filter((variant) => variant.format === 'WEBP')
    .sort((a, b) => a.width - b.width)

  const avif = variants
    .filter((variant) => variant.format === 'AVIF')
    .sort((a, b) => a.width - b.width)

  const fallback = webp.at(-1) ?? avif.at(-1)
  const showOriginal = useOriginal && Boolean(originalUrl)
  const src = showOriginal ? originalUrl : (fallback?.url ?? originalUrl)

  if (!src) return null

  const makeSrcSet = (items: PostImageVariant[]) =>
    items.map((item) => `${item.url} ${item.width}w`).join(', ')

  return (
    <picture className="image post block max-w-full overflow-hidden">
      {!showOriginal && avif.length > 0 && (
        <source
          type="image/avif"
          srcSet={makeSrcSet(avif)}
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 80vw, 70vw"
        />
      )}

      {!showOriginal && webp.length > 0 && (
        <source
          type="image/webp"
          srcSet={makeSrcSet(webp)}
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 80vw, 70vw"
        />
      )}

      <img
        src={src}
        alt={alt}
        width={
          showOriginal
            ? (width ?? undefined)
            : (fallback?.width ?? width ?? undefined)
        }
        height={
          showOriginal
            ? (height ?? undefined)
            : (fallback?.height ?? height ?? undefined)
        }
        loading="lazy"
        decoding="async"
        onClick={onClick}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        onKeyDown={
          onClick
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onClick()
                }
              }
            : undefined
        }
        className={`max-h-[75vh] w-full object-contain ${
          onClick ? 'cursor-zoom-in' : ''
        } ${className}`}
      />
    </picture>
  )
}
