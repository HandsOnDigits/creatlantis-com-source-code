import { useMemo } from 'react'
import type { Folder } from '../../api/index'

// Images
import folderIcon from '../../assets/images/icons/folderContentIcon.webp'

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
            className={`flex w-full min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors ${
              isSelected
                ? 'bg-primary/15 text-primary font-semibold'
                : 'hover:bg-background-blend'
            }`}
            style={{ paddingLeft: `${12 + depth * 18}px` }}
          >
            <span className="shrink-0" aria-hidden="true">
              <img src={folderIcon} className="navigation-icon" />
            </span>

            <span className="min-w-0 flex-1 truncate text-sm">
              {folder.name}
            </span>

            <span
              className="bg-background-blend shrink-0 rounded-full px-2 py-0.5 text-[10px] opacity-60"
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
