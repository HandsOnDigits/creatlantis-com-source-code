import { useMemo } from 'react'
import type { Folder, PostImage } from '../../api'

import { Image } from '../PostElements'

// Images
import defaultImage from '../../assets/images/default_img.webp'
import folderIcon from '../../assets/images/icons/folderContentIcon.webp'
import { HorizontalHR } from '../HRLines'

interface FolderDetailsProps {
  selectedFolder: Folder
  folders: Folder[]

  editingFolder: boolean
  editFolderName: string
  editFolderDescription: string
  editFolderVisibility: 'PRIVATE' | 'PUBLIC'
  savingFolder: boolean

  showMoveForm: boolean
  moveDestinationId: string
  movingFolder: boolean
  deletingFolder: boolean

  onEditClick: () => void
  onDelete: () => void
  onMoveClick: () => void

  onEditFolderNameChange: (value: string) => void
  onEditFolderDescriptionChange: (value: string) => void
  onEditFolderVisibilityChange: (value: 'PRIVATE' | 'PUBLIC') => void
  onUpdateFolder: (event: React.FormEvent<HTMLFormElement>) => void

  onMoveDestinationChange: (value: string) => void
  onMoveFolder: (event: React.FormEvent<HTMLFormElement>) => void

  thumbnailOptions: PostImage[]
  editFolderThumbnailMediaId: string | null
  onEditFolderThumbnailChange: (value: string | null) => void
}

function FolderDetails({
  selectedFolder,
  folders,
  editingFolder,
  editFolderName,
  editFolderDescription,
  editFolderVisibility,
  savingFolder,
  showMoveForm,
  moveDestinationId,
  movingFolder,
  deletingFolder,
  onEditClick,
  onDelete,
  onMoveClick,
  onEditFolderNameChange,
  onEditFolderDescriptionChange,
  onEditFolderVisibilityChange,
  onUpdateFolder,
  onMoveDestinationChange,
  onMoveFolder,
  thumbnailOptions,
  editFolderThumbnailMediaId,
  onEditFolderThumbnailChange,
}: FolderDetailsProps) {
  const descendantFolderIds = useMemo(() => {
    const descendants = new Set<string>()

    function collect(parentId: string) {
      for (const folder of folders) {
        if (folder.parentId === parentId) {
          descendants.add(folder.id)
          collect(folder.id)
        }
      }
    }

    collect(selectedFolder.id)
    return descendants
  }, [folders, selectedFolder.id])

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onEditClick} className="cancel">
          Edit folder
        </button>

        <button
          type="button"
          onClick={onDelete}
          disabled={deletingFolder}
          className="delete"
        >
          {deletingFolder ? 'Deleting...' : 'Delete folder'}
        </button>

        <button type="button" onClick={onMoveClick} className="submit">
          {showMoveForm ? 'Cancel move' : 'Move folder'}
        </button>
      </div>

      {showMoveForm && (
        <form
          onSubmit={onMoveFolder}
          className="bg-background-blend mb-4 flex flex-col gap-3 rounded-xl border border-white/10 p-4"
        >
          <label className="flex flex-col gap-1 text-sm">
            Move to
            <select
              value={moveDestinationId}
              onChange={(event) => onMoveDestinationChange(event.target.value)}
              className="border-hr-line bg-background w-full rounded-lg border p-3"
            >
              <option value="">Root folder</option>

              {folders
                .filter(
                  (folder) =>
                    folder.id !== selectedFolder.id &&
                    !descendantFolderIds.has(folder.id),
                )
                .map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
            </select>
          </label>

          <button
            type="submit"
            disabled={
              movingFolder ||
              moveDestinationId === (selectedFolder.parentId ?? '')
            }
            className="submit"
          >
            {movingFolder ? 'Moving...' : 'Move folder'}
          </button>
        </form>
      )}

      {editingFolder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-folder-title"
        >
          <form
            onSubmit={onUpdateFolder}
            className="bg-drop-down border-style my-auto flex max-h-[90vh] w-full max-w-2xl flex-col gap-4 overflow-y-auto shadow-2xl"
          >
            <div className="p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="w-full">
                  <h2 id="edit-folder-title" className="extra-big-text">
                    Edit folder
                  </h2>

                  <HorizontalHR />
                </div>

                <button
                  type="button"
                  onClick={onEditClick}
                  className="cancel"
                  disabled={savingFolder}
                >
                  Close
                </button>
              </div>

              <label className="flex flex-col gap-1 text-sm">
                Folder name
                <input
                  value={editFolderName}
                  onChange={(event) =>
                    onEditFolderNameChange(event.target.value)
                  }
                  maxLength={100}
                  required
                  className="border-hr-line bg-background w-full rounded-lg border p-3"
                />
              </label>

              <label className="flex flex-col gap-1 text-sm">
                Description
                <textarea
                  value={editFolderDescription}
                  onChange={(event) =>
                    onEditFolderDescriptionChange(event.target.value)
                  }
                  maxLength={500}
                  rows={3}
                  className="border-hr-line bg-background w-full resize-y rounded-lg border p-3"
                />
              </label>

              <label className="flex flex-col gap-1 text-sm">
                Visibility
                <select
                  value={editFolderVisibility}
                  onChange={(event) =>
                    onEditFolderVisibilityChange(
                      event.target.value as 'PRIVATE' | 'PUBLIC',
                    )
                  }
                  className="bg-background-blend border-style p-4"
                >
                  <option value="PRIVATE">Private</option>
                  <option value="PUBLIC">Public</option>
                </select>
              </label>

              <div className="flex flex-col gap-2">
                <span className="text-sm">Folder thumbnail</span>

                <label className="border-style bg-background-blend flex cursor-pointer items-center gap-3 p-3">
                  <input
                    type="radio"
                    name={`folder-thumbnail-${selectedFolder.id}`}
                    checked={editFolderThumbnailMediaId === null}
                    onChange={() => onEditFolderThumbnailChange(null)}
                  />
                  <span>No thumbnail</span>
                </label>

                {thumbnailOptions.length > 0 && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {thumbnailOptions.map((image) => {
                      const previewUrl = image.variants[0]?.url

                      return (
                        <label
                          key={image.id}
                          className={`flex cursor-pointer flex-col gap-2 rounded-lg border p-2 transition-colors ${
                            editFolderThumbnailMediaId === image.id
                              ? 'border-primary'
                              : 'border-white/10'
                          }`}
                        >
                          <div className="bg-hr-line/20 flex aspect-video items-center justify-center overflow-hidden rounded">
                            {previewUrl ? (
                              <img
                                src={previewUrl}
                                alt="Folder thumbnail option"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <img
                                src={folderIcon}
                                alt=""
                                className="h-full w-full object-contain p-8"
                              />
                            )}
                          </div>
                          <input
                            type="radio"
                            name={`folder-thumbnail-${selectedFolder.id}`}
                            checked={editFolderThumbnailMediaId === image.id}
                            onChange={() =>
                              onEditFolderThumbnailChange(image.id)
                            }
                          />
                          Use this image
                        </label>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="light-to-dark-gradient flex justify-center gap-4">
              <button
                type="button"
                onClick={onEditClick}
                disabled={savingFolder}
                className="cancel"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={!editFolderName.trim() || savingFolder}
                className="submit"
              >
                {savingFolder ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="flex flex-col gap-3">
        <div className="bg-background-blend flex aspect-video w-100 items-center rounded-lg">
          {selectedFolder.thumbnail ? (
            <Image
              variants={selectedFolder.thumbnail.variants}
              originalUrl={selectedFolder.thumbnail.originalUrl}
              width={selectedFolder.thumbnail.width}
              height={selectedFolder.thumbnail.height}
              alt={`${selectedFolder.name} folder thumbnail`}
              className="h-full w-full object-cover"
            />
          ) : (
            <img src={defaultImage} alt="" className="w-full object-cover" />
          )}
        </div>
      </div>
    </>
  )
}

export default FolderDetails
