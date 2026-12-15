export interface ReportMediaPreview {
  id: string
  originalFilename: string
  originalMimeType: string
  originalSize: number | null
  width: number | null
  height: number | null
  status: string
  originalUrl: string | null
  variants: {
    width: number
    height: number
    format: string
    url: string
  }[]
}

export default function MediaPreview({ media }: { media: ReportMediaPreview }) {
  const imageUrl = media.variants[0]?.url ?? media.originalUrl

  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-white/10 bg-black/20">
      {imageUrl ? (
        <a
          href={media.originalUrl ?? imageUrl}
          target="_blank"
          rel="noreferrer"
          className="block"
        >
          <img
            src={imageUrl}
            alt={media.originalFilename}
            loading="lazy"
            className="max-h-130 w-full object-contain"
          />
        </a>
      ) : (
        <div className="text-admin-muted flex min-h-32 items-center justify-center p-4 text-sm">
          Preview unavailable ({media.status})
        </div>
      )}

      <div className="text-admin-muted border-t border-white/10 p-3 text-xs">
        <p className="font-medium break-all text-white">
          {media.originalFilename}
        </p>
        <p className="mt-1">
          {media.width ?? '?'} × {media.height ?? '?'}
          {' · '}
          {media.originalMimeType}
          {' · '}
          {media.originalSize === null
            ? 'Unknown size'
            : `${(media.originalSize / 1024).toFixed(1)} KB`}
        </p>
      </div>
    </div>
  )
}
