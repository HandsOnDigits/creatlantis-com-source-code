import type { Folder, PostImage } from '../../../api/index'
import { HorizontalHR } from '../../../components/HRLines'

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
          <span>Folder</span>
          <select
            value={sourceFolderId ?? ''}
            onChange={(event) => onFolderChange(event.target.value || null)}
            className="border-style bg-background-blend p-2"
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
        <div className="grid h-64 grid-cols-2 gap-3 overflow-y-scroll sm:grid-cols-3">
          {publicImages.map((image) => {
            const previewUrl = image.variants[0]?.url ?? image.originalUrl

            return (
              <button
                key={image.id}
                type="button"
                onClick={() => onSelectMedia(image)}
                aria-pressed={selectedMediaId === image.id}
                className={`bordertext-left flex h-fit flex-col gap-2 rounded-lg ${
                  selectedMediaId === image.id
                    ? 'border-primary'
                    : 'border-current/10'
                }`}
              >
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    loading="lazy"
                    className="object-contain"
                  />
                ) : (
                  <span>No preview</span>
                )}

                <span>
                  {selectedMediaId === image.id ? 'Selected' : 'Select image'}
                </span>
              </button>
            )
          })}
        </div>
      )}

      <HorizontalHR />

      <div className="flex flex-col gap-2 pt-3">
        <label className="flex flex-col gap-1">
          <span>Private media reference URL</span>
          <input
            type="url"
            value={referenceUrl}
            onChange={(event) => onReferenceUrlChange(event.target.value)}
            placeholder="Paste your permanent media reference URL"
            className="border-style bg-background-blend p-2"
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
