import { useMemo } from 'react'
import type { Folder } from '../../api'

interface FolderTreeProps {
  folders: Folder[]
  selectedFolderId: string | null
  onSelectFolder: (folderId: string) => void
}

function FolderTree({
  folders,
  selectedFolderId,
  onSelectFolder,
}: FolderTreeProps) {
  const folderTree = useMemo(() => {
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

    return childrenByParent
  }, [folders])

  function renderFolderTree(
    parentId: string | null,
    depth = 0,
  ): React.ReactNode {
    const children = folderTree.get(parentId) ?? []

    return children.map((folder) => {
      const isSelected = folder.id === selectedFolderId
      const hasChildren = (folderTree.get(folder.id)?.length ?? 0) > 0

      return (
        <li key={folder.id} className="flex flex-col">
          <button
            type="button"
            onClick={() => onSelectFolder(folder.id)}
            aria-current={isSelected ? 'true' : undefined}
            className="edit"
            style={{ paddingLeft: `${12 + depth * 18}px` }}
          >
            <span className="shrink-0 opacity-60">
              {hasChildren ? '▾' : '▸'}
            </span>

            <span className="min-w-0 flex-1 truncate text-sm">
              {folder.name}
            </span>

            <span
              className="shrink-0 text-xs opacity-50"
              title={
                folder.visibility === 'PUBLIC'
                  ? 'Public folder'
                  : 'Private folder'
              }
            >
              {folder.visibility === 'PUBLIC' ? 'Public' : 'Private'}
            </span>
          </button>

          {hasChildren && <ol>{renderFolderTree(folder.id, depth + 1)}</ol>}
        </li>
      )
    })
  }

  return <>{renderFolderTree(null)}</>
}

export default FolderTree
