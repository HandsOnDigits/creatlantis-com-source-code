import type { Folder, PostImage } from '../../../api/index'

interface LinksMediaLibraryFieldsProps {
  folders: Folder[]
  images: PostImage[]
  loadingFolders: boolean
  loadingImages: boolean
  sourceFolderId: string | null
  selectedMediaId: string | null
  referenceUrl: string
  selectedReferenceId: string | null
  resolvingReference: boolean
  onFolderChange: (folderId: string | null) => void
  onSelectMedia: (image: PostImage) => void
  onReferenceUrlChange: (url: string) => void
  onResolveReference: () => void
}

export default function LinksMediaLibraryFields({
  folders,
  images,
  loadingFolders,
  loadingImages,
  sourceFolderId,
  selectedMediaId,
  referenceUrl,
  selectedReferenceId,
  resolvingReference,
  onFolderChange,
  onSelectMedia,
  onReferenceUrlChange,
  onResolveReference,
}: LinksMediaLibraryFieldsProps) {
  const publicImages = images.filter((image) => image.isPubliclyEligible)

  return (
    <div className="flex flex-col gap-3">
      {loadingFolders ? (
        <p className="text-sm opacity-60">Loading folders...</p>
      ) : folders.length === 0 ? (
        <p className="text-sm opacity-60">You don't have any folders yet.</p>
      ) : (
        <label className="flex flex-col gap-1">
          <span className="text-sm">Folder</span>
          <select
            value={sourceFolderId ?? ''}
            onChange={(event) => onFolderChange(event.target.value || null)}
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
      ) : publicImages.length === 0 ? (
        <p className="text-sm opacity-60">
          No publicly accessible images found in this folder.
        </p>
      ) : (
        <div className="grid max-h-64 grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3">
          {publicImages.map((image) => {
            const previewUrl = image.variants[0]?.url ?? image.originalUrl

            return (
              <button
                key={image.id}
                type="button"
                onClick={() => onSelectMedia(image)}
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
                    <span className="text-xs opacity-50">No preview</span>
                  )}
                </div>

                <span>
                  {selectedMediaId === image.id ? 'Selected' : 'Select image'}
                </span>
              </button>
            )
          })}
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-current/10 pt-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm">Private media reference URL</span>
          <input
            type="url"
            value={referenceUrl}
            onChange={(event) => onReferenceUrlChange(event.target.value)}
            placeholder="Paste your permanent media reference URL"
            className="rounded border border-current/20 p-2"
          />
        </label>

        <button
          type="button"
          onClick={onResolveReference}
          disabled={!referenceUrl.trim() || resolvingReference}
          className="cancel self-start"
        >
          {resolvingReference
            ? 'Validating reference...'
            : selectedReferenceId
              ? 'Reference validated'
              : 'Validate reference'}
        </button>

        {selectedReferenceId && (
          <p className="text-sm text-green-600">
            Private media reference validated successfully.
          </p>
        )}
      </div>
    </div>
  )
}
