import { useDroppable } from '@dnd-kit/core'
import type { Folder } from '../../api/index'

interface FolderDropOverlayProps {
  folders: Folder[]
  isDragging: boolean
}

function AddToFolderDropTarget() {
  const { setNodeRef, isOver } = useDroppable({
    id: 'create-folder-drop',
    data: {
      createFolder: true,
    },
  })

  return (
    <div
      ref={setNodeRef}
      className={`flex items-center gap-2 rounded-lg border border-dashed px-3 py-4 transition-colors ${
        isOver
          ? 'border-current bg-current/15 shadow-md'
          : 'bg-background border-current/30 hover:bg-current/5'
      }`}
    >
      <span aria-hidden="true">＋</span>
      <span className="flex-1 text-sm font-medium">Add to folder</span>
      <span className="text-xs opacity-60">
        {isOver ? 'Drop here' : 'Choose a folder'}
      </span>
    </div>
  )
}

function FolderDropOverlay({ isDragging }: FolderDropOverlayProps) {
  if (!isDragging) return null

  return (
    <div className="fixed inset-x-0 top-4 z-100 flex justify-center px-4">
      <section
        className="bg-background-blend w-full max-w-3xl rounded-lg border border-current/30 p-4 shadow-2xl"
        aria-label="Add post to a folder"
      >
        <div className="mb-3">
          <h3 className="font-bold">Add post to a folder</h3>
          <p className="text-xs opacity-60">
            Drop here to choose one of your folders.
          </p>
        </div>

        <AddToFolderDropTarget />
      </section>
    </div>
  )
}

export default FolderDropOverlay
