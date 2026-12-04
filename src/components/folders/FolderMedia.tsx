import type {
  FolderMedia as FolderMediaItem,
  FolderContentsPagination,
} from '../../api'
import { HorizontalHR } from '../HRLines'

interface FolderMediaProps {
  media: FolderMediaItem[]
  pagination: FolderContentsPagination | null
  mediaPage: number
  contentsLoading: boolean
  onPageChange: (page: number) => void
}

function FolderMedia({
  media,
  pagination,
  mediaPage,
  contentsLoading,
  onPageChange,
}: FolderMediaProps) {
  return (
    <>
      <section>
        <h3 className="font-semibold">Media</h3>
        <HorizontalHR />

        {media.length === 0 ? (
          <p className="py-3 text-sm opacity-60">No media in this folder.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {media.map((item) => {
              const preview = item.variants.find(
                (variant) => variant.format === 'WEBP',
              )

              return (
                <article
                  key={item.id}
                  className="bg-background-blend flex min-w-0 flex-col gap-2 p-2"
                >
                  {preview ? (
                    <img
                      src={preview.url}
                      alt={item.originalFilename}
                      loading="lazy"
                      className="aspect-square w-full rounded object-cover"
                    />
                  ) : (
                    <div className="bg-background-blend flex aspect-square items-center justify-center text-xs opacity-50">
                      No preview
                    </div>
                  )}

                  <p className="truncate text-xs">{item.originalFilename}</p>

                  {item.width && item.height && (
                    <p className="text-xs opacity-50">
                      {item.width} × {item.height}
                    </p>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </section>

      {pagination && (
        <div className="mt-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, mediaPage - 1))}
            disabled={mediaPage === 1 || contentsLoading}
            className="cancel"
          >
            Previous
          </button>

          <span className="text-xs opacity-60">
            Page {pagination.media.page}
          </span>

          <button
            type="button"
            onClick={() => onPageChange(mediaPage + 1)}
            disabled={!pagination.media.hasMore || contentsLoading}
            className="cancel"
          >
            Next
          </button>
        </div>
      )}
    </>
  )
}

export default FolderMedia
