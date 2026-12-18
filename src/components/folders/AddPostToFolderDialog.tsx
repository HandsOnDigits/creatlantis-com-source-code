import type { Folder } from '../../api/index'
import { HorizontalHR } from '../HRLines'

interface AddPostToFolderDialogProps {
  open: boolean
  folders: Folder[]
  showCreateFolderForm: boolean
  newFolderName: string
  newFolderParentId: string
  creatingFolder: boolean
  movingPost: boolean
  moveError: string | null
  onClose: () => void
  onCreateFolder: () => void
  onAddPostToFolder: (folderId: string) => void
  onShowCreateFolderForm: () => void
  onBack: () => void
  onNewFolderNameChange: (value: string) => void
  onNewFolderParentChange: (value: string) => void
}

function AddPostToFolderDialog({
  open,
  folders,
  showCreateFolderForm,
  newFolderName,
  newFolderParentId,
  creatingFolder,
  movingPost,
  moveError,
  onClose,
  onCreateFolder,
  onAddPostToFolder,
  onShowCreateFolderForm,
  onBack,
  onNewFolderNameChange,
  onNewFolderParentChange,
}: AddPostToFolderDialogProps) {
  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-200 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-to-folder-title"
        onClick={(event) => event.stopPropagation()}
        className="bg-drop-down border-style w-full max-w-lg p-5 shadow-2xl"
      >
        <h3 id="add-to-folder-title" className="extra-big-text">
          {showCreateFolderForm ? 'Create a folder' : 'Add to folder'}
        </h3>

        <HorizontalHR />

        {showCreateFolderForm ? (
          <>
            <p className="mt-2">Create a folder and move this post into it.</p>

            <label className="mt-4 block text-sm">
              Folder name
              <input
                type="text"
                value={newFolderName}
                onChange={(event) => onNewFolderNameChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    onCreateFolder()
                  }
                }}
                placeholder="Folder name"
                disabled={creatingFolder || movingPost}
                autoFocus
                className="border-style bg-background-blend mt-2 w-full rounded-lg p-2 text-sm"
              />
            </label>

            <label className="mt-4 block text-sm">
              Parent folder
              <select
                value={newFolderParentId}
                onChange={(event) =>
                  onNewFolderParentChange(event.target.value)
                }
                disabled={creatingFolder || movingPost}
                className="border-style bg-background-blend mt-2 w-full rounded-lg p-2 text-sm"
              >
                <option value="">Root folder</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onCreateFolder}
                disabled={!newFolderName.trim() || creatingFolder || movingPost}
                className="submit"
              >
                {creatingFolder || movingPost ? 'Creating...' : 'Create folder'}
              </button>

              <button
                type="button"
                onClick={onBack}
                disabled={creatingFolder || movingPost}
                className="cancel"
              >
                Back
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mt-2">Choose a folder to move this post into.</p>

            <div className="mt-4 max-h-80 space-y-2 overflow-y-auto">
              {folders.length === 0 ? (
                <p className="text-sm opacity-70">
                  You haven't created any folders yet.
                </p>
              ) : (
                folders.map((folder) => (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => onAddPostToFolder(folder.id)}
                    disabled={movingPost}
                    className="border-style bg-background-blend hover:bg-background-blend/70 w-full rounded-lg p-3 text-left transition disabled:opacity-50"
                  >
                    {folder.name}
                  </button>
                ))
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onShowCreateFolderForm}
                disabled={movingPost}
                className="submit"
              >
                Create new folder
              </button>

              <button
                type="button"
                onClick={onClose}
                disabled={movingPost}
                className="cancel"
              >
                Cancel
              </button>
            </div>
          </>
        )}

        {moveError && (
          <p role="alert" className="error-feedback">
            {moveError}
          </p>
        )}
      </div>
    </div>
  )
}

export default AddPostToFolderDialog
