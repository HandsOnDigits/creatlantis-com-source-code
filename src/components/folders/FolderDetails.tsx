import { useMemo } from 'react'
import type { Folder } from '../../api'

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
          {editingFolder ? 'Cancel editing' : 'Edit folder'}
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
        <form
          onSubmit={onUpdateFolder}
          className="bg-background-blend mb-4 flex flex-col gap-3 rounded-xl border border-white/10 p-4"
        >
          <label className="flex flex-col gap-1 text-sm">
            Folder name
            <input
              value={editFolderName}
              onChange={(event) => onEditFolderNameChange(event.target.value)}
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
              className="bg-background-blend border-style"
            >
              <option value="PRIVATE">Private</option>
              <option value="PUBLIC">Public</option>
            </select>
          </label>

          <button
            type="submit"
            disabled={!editFolderName.trim() || savingFolder}
            className="submit"
          >
            {savingFolder ? 'Saving...' : 'Save changes'}
          </button>
        </form>
      )}

      <div className="bg-background-blend flex flex-col gap-2 rounded-lg border border-white/10 p-4">
        <p className="text-sm opacity-80">
          {selectedFolder.description || 'No description.'}
        </p>

        <p className="text-xs font-medium opacity-50">
          {selectedFolder.visibility === 'PUBLIC'
            ? 'Public folder'
            : 'Private folder'}
        </p>
      </div>
    </>
  )
}

export default FolderDetails
