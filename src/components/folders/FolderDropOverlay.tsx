import type { ReactNode } from 'react'
import { useDroppable } from '@dnd-kit/core'
import type { Folder } from '../../api/index'

interface FolderDropOverlayProps {
  folders: Folder[]
  isDragging: boolean
}

interface FolderDropTargetProps {
  folder: Folder
  depth: number
  children?: ReactNode
}

function FolderDropTarget({ folder, depth, children }: FolderDropTargetProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `folder-drop:${folder.id}`,
    data: {
      folderId: folder.id,
    },
  })

  return (
    <li className="flex flex-col gap-1">
      <div
        ref={setNodeRef}
        className={`flex items-center gap-2 rounded border px-3 py-2 transition-colors ${
          isOver
            ? 'border-current bg-current/15 shadow-md'
            : 'bg-background-blend border-current/15 hover:bg-current/5'
        }`}
        style={{ marginLeft: `${depth * 20}px` }}
      >
        <span aria-hidden="true">ðŸ“</span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          {folder.name}
        </span>
        <span className="text-xs opacity-50">
          {isOver ? 'Drop here' : 'Move here'}
        </span>
      </div>

      {children}
    </li>
  )
}

function CreateFolderDropTarget() {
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
      <span aria-hidden="true">ï¼‹</span>
      <span className="flex-1 text-sm font-medium">Create a new folder</span>
      <span className="text-xs opacity-60">
        {isOver ? 'Drop here' : 'Drop to create'}
      </span>
    </div>
  )
}

function FolderDropOverlay({ folders, isDragging }: FolderDropOverlayProps) {
  if (!isDragging) return null

  const childrenByParent = new Map<string | null, Folder[]>()

  for (const folder of folders) {
    const siblings = childrenByParent.get(folder.parentId) ?? []
    siblings.push(folder)
    childrenByParent.set(folder.parentId, siblings)
  }

  for (const siblings of childrenByParent.values()) {
    siblings.sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name),
    )
  }

  function renderFolders(parentId: string | null, depth = 0): ReactNode {
    const children = childrenByParent.get(parentId) ?? []

    return (
      <ol className="flex flex-col gap-1">
        {children.map((folder) => (
          <FolderDropTarget key={folder.id} folder={folder} depth={depth}>
            {renderFolders(folder.id, depth + 1)}
          </FolderDropTarget>
        ))}
      </ol>
    )
  }

  return (
    <div className="fixed inset-x-0 top-4 z-100 flex justify-center px-4">
      <section
        className="bg-background-blend max-h-[45vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-current/30 p-4 shadow-2xl"
        aria-label="Drop post into a folder"
      >
        <div className="mb-3">
          <h3 className="font-bold">Move post to a folder</h3>
          <p className="text-xs opacity-60">
            Drop the post onto one of your folders.
          </p>
        </div>

        <CreateFolderDropTarget />

        {renderFolders(null)}
      </section>
    </div>
  )
}

export default FolderDropOverlay
