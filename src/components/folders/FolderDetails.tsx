import { useMemo } from 'react'
import type { Folder } from '../../api/index'

import { Image } from '../PostElements'
import PostReveal from '../posts/PostReveal'
import RichContent from '../RichContent'
import FolderThumbnailPicker from './FolderThumbnailPicker'

// Images
import defaultImage from '../../assets/images/default_img.webp'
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

  editFolderThumbnailMediaId: string | null
  onEditFolderThumbnailChange: (value: string | null) => void
  editFolderThumbnailReferenceId: string | null
  onEditFolderThumbnailReferenceChange: (value: string | null) => void
  editFolderThumbnailPostId: number | null
  onEditFolderThumbnailPostChange: (value: number | null) => void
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
  editFolderThumbnailMediaId,
  onEditFolderThumbnailChange,
  editFolderThumbnailReferenceId,
  onEditFolderThumbnailReferenceChange,
  editFolderThumbnailPostId,
  onEditFolderThumbnailPostChange,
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
                <HorizontalHR />

                <span className="text-sm">Folder thumbnail</span>

                <FolderThumbnailPicker
                  folders={folders}
                  selectedMediaId={editFolderThumbnailMediaId}
                  onSelect={onEditFolderThumbnailChange}
                  selectedReferenceId={editFolderThumbnailReferenceId}
                  onSelectReference={onEditFolderThumbnailReferenceChange}
                  selectedPostId={editFolderThumbnailPostId}
                  onSelectPost={onEditFolderThumbnailPostChange}
                />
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
        <div
          className={`bg-background-blend relative flex w-full items-stretch overflow-hidden rounded-lg ${
            selectedFolder.thumbnailJournalHtml ? 'min-h-80' : 'aspect-video'
          }`}
        >
          {selectedFolder.thumbnailPostId !== null &&
          (selectedFolder.thumbnailJournalHtml || selectedFolder.thumbnail) ? (
            <div className="size-full min-w-0">
              <PostReveal
                key={`${selectedFolder.id}-${selectedFolder.thumbnailPostId}`}
                contentWarningEnabled={
                  selectedFolder.thumbnailContentWarningEnabled ?? false
                }
                contentWarningText={
                  selectedFolder.thumbnailContentWarningText ?? null
                }
                contentBlurEnabled={
                  selectedFolder.thumbnailContentBlurEnabled ?? false
                }
                triggerWarningCategories={
                  selectedFolder.thumbnailTriggerWarningCategories ?? []
                }
              >
                {selectedFolder.thumbnailJournalHtml ? (
                  <div className="min-h-80 w-full overflow-y-auto p-3">
                    <RichContent
                      html={selectedFolder.thumbnailJournalHtml}
                      customCss={`
                      * {
                        font-size: 8px !important;
                        line-height: 1.15 !important;
                      }

                      p, h1, h2, h3, h4, ul, ol, blockquote, pre {
                        margin-top: 0 !important;
                        margin-bottom: 3px !important;
                      }

                      img {
                        max-height: 45px;
                        width: auto;
                        object-fit: contain;
                      }
                    `}
                    />
                  </div>
                ) : (
                  <Image
                    variants={selectedFolder.thumbnail!.variants}
                    originalUrl={selectedFolder.thumbnail!.originalUrl}
                    width={selectedFolder.thumbnail!.width}
                    height={selectedFolder.thumbnail!.height}
                    alt={`${selectedFolder.name} folder thumbnail`}
                    className="static! block h-auto w-full object-cover"
                  />
                )}
              </PostReveal>
            </div>
          ) : selectedFolder.thumbnailJournalHtml ? (
            <div className="min-h-80 w-full overflow-y-auto p-3">
              <RichContent
                html={selectedFolder.thumbnailJournalHtml}
                customCss={`
                  * {
                    font-size: 8px !important;
                    line-height: 1.15 !important;
                  }

                  p, h1, h2, h3, h4, ul, ol, blockquote, pre {
                    margin-top: 0 !important;
                    margin-bottom: 3px !important;
                  }

                  img {
                    max-height: 45px;
                    width: auto;
                    object-fit: contain;
                  }
                `}
              />
            </div>
          ) : selectedFolder.thumbnail ? (
            <Image
              variants={selectedFolder.thumbnail.variants}
              originalUrl={selectedFolder.thumbnail.originalUrl}
              width={selectedFolder.thumbnail.width}
              height={selectedFolder.thumbnail.height}
              alt={`${selectedFolder.name} folder thumbnail`}
              className="block h-auto w-full object-cover"
            />
          ) : (
            <img
              src={defaultImage}
              alt=""
              className="block h-auto w-full object-cover"
            />
          )}
        </div>
      </div>
    </>
  )
}

export default FolderDetails
