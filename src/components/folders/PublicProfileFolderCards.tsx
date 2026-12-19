import { useState } from 'react'

import {
  TRIGGER_WARNING_CATEGORY_LABELS,
  type Folder,
  type TriggerWarningCategory,
} from '../../api/index'

import { Image } from '../PostElements'
import RichContent from '../RichContent'
import RevealOverlay from '../posts/RevealOverlay'
import { useContentPreferences } from '../ContentPreferencesContext'

import folderIcon from '../../assets/images/icons/folderContentIcon.webp'

interface PublicProfileFolderCardsProps {
  folders: Folder[]
  onSelect: (folderId: string) => void
}

function PublicProfileFolderCards({
  folders,
  onSelect,
}: PublicProfileFolderCardsProps) {
  const { disabledTriggerWarningCategories } = useContentPreferences()

  const [revealedFolderIds, setRevealedFolderIds] = useState<Set<string>>(
    () => new Set(),
  )

  function getVisibleCategories(
    categories: TriggerWarningCategory[] | undefined,
  ) {
    return (categories ?? []).filter(
      (category) => !disabledTriggerWarningCategories.includes(category),
    )
  }

  function shouldBlurPost(
    blurEnabled: boolean | undefined,
    categories: TriggerWarningCategory[] | undefined,
  ) {
    const visibleCategories = getVisibleCategories(categories)

    return (
      blurEnabled === true &&
      ((categories?.length ?? 0) === 0 || visibleCategories.length > 0)
    )
  }

  if (folders.length === 0) return null

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 p-8 sm:grid-cols-2 lg:grid-cols-3">
      {folders.map((folder) => {
        const visibleCategories = getVisibleCategories(
          folder.thumbnailTriggerWarningCategories,
        )

        return (
          <div
            key={folder.id}
            className="flex min-w-0 cursor-pointer flex-col gap-2"
            onClick={() => onSelect(folder.id)}
          >
            {folder.thumbnailContentWarningEnabled &&
              folder.thumbnailContentWarningText && (
                <div className="rounded border border-current/20 p-2 text-sm">
                  <strong>Content warning:</strong>{' '}
                  {folder.thumbnailContentWarningText}
                </div>
              )}

            {visibleCategories.length > 0 && (
              <div className="rounded border border-current/20 p-2 text-sm">
                <strong>Trigger warnings:</strong>{' '}
                {visibleCategories
                  .map((category) => TRIGGER_WARNING_CATEGORY_LABELS[category])
                  .join(', ')}
              </div>
            )}

            <div className="relative aspect-video w-full overflow-hidden rounded-lg">
              {folder.thumbnailIsPost &&
              (folder.thumbnailJournalHtml || folder.thumbnail) ? (
                <RevealOverlay
                  blurred={
                    shouldBlurPost(
                      folder.thumbnailContentBlurEnabled,
                      folder.thumbnailTriggerWarningCategories,
                    ) && !revealedFolderIds.has(folder.id)
                  }
                  onReveal={() =>
                    setRevealedFolderIds((previous) => {
                      const next = new Set(previous)
                      next.add(folder.id)
                      return next
                    })
                  }
                >
                  {folder.thumbnailJournalHtml ? (
                    <div className="absolute inset-0 p-3 text-xs">
                      <RichContent html={folder.thumbnailJournalHtml} />
                    </div>
                  ) : (
                    <Image
                      variants={folder.thumbnail!.variants}
                      originalUrl={folder.thumbnail!.originalUrl}
                      width={folder.thumbnail!.width}
                      height={folder.thumbnail!.height}
                      alt={`${folder.name} folder thumbnail`}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  )}
                </RevealOverlay>
              ) : folder.thumbnailJournalHtml ? (
                <div className="absolute inset-0 p-3 text-xs">
                  <RichContent
                    html={folder.thumbnailJournalHtml}
                    customCss={`
                    * {
                      font-size: 12px !important;
                      line-height: 1.15 !important;
                    }
      
                    p, h1, h2, h3, h4, ul, ol, blockquote, pre {
                      margin-top: 0 !important;
                      margin-bottom: 3px !important;
                    }
      
                    img {
                      max-height: 90px;
                      width: auto;
                      object-fit: contain;
                    }
                  `}
                  />
                </div>
              ) : folder.thumbnail ? (
                <Image
                  variants={folder.thumbnail.variants}
                  originalUrl={folder.thumbnail.originalUrl}
                  width={folder.thumbnail.width}
                  height={folder.thumbnail.height}
                  alt={`${folder.name} folder thumbnail`}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : (
                <div className="bg-hr-line/20 flex h-full w-full items-center justify-center">
                  <img
                    src={folderIcon}
                    className="folder-icon h-3/4 object-contain"
                    alt=""
                  />
                </div>
              )}
            </div>

            <span className="min-w-0 truncate text-left font-semibold">
              {folder.name}
            </span>
          </div>
        )
      })}
    </div>
  )
}

export default PublicProfileFolderCards
