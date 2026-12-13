import type {
  Post,
  UserDirectoryEntry,
  PublicProfile,
  PublicProfileCustomization,
  ProfileLayout,
} from '../../api/index'

import ProfileWidget from './ProfileWidget'

import type { ProfileLink } from '../../api/profiles'

interface ProfileTabProps {
  preview?: boolean
  profile: PublicProfile
  customization: PublicProfileCustomization | null
  layout: ProfileLayout

  galleryPosts: Post[]
  galleryLoading: boolean
  galleryHasMore: boolean
  onLoadMoreGallery: () => void

  spotlightPosts: Post[]
  onEditSpotlight: (widgetId: string) => void

  journalPosts: Post[]
  journalLoading: boolean
  journalHasMore: boolean
  onLoadMoreJournal: () => void

  favoritePosts: Post[]
  favoritesLoading: boolean

  friends: UserDirectoryEntry[]
  friendsLoading: boolean

  watchers: UserDirectoryEntry[]
  watchersLoading: boolean

  friendsHasMore: boolean
  friendsMoreLoading: boolean
  onLoadMoreFriends: () => void

  watchersHasMore: boolean
  watchersMoreLoading: boolean
  onLoadMoreWatchers: () => void

  canEditWidgets: boolean
  onUpdateWidgetConfig: (
    widgetId: string,
    updates: {
      title?: string
      content?: string
      postIds?: number[]
      links?: ProfileLink[]
    },
  ) => Promise<void>
  savingWidgetConfig: boolean
  widgetConfigError: string | null
}

function ProfileTab({
  preview = false,
  profile,
  customization,
  layout,
  galleryPosts,
  galleryLoading,
  galleryHasMore,
  onLoadMoreGallery,
  journalPosts,
  journalLoading,
  journalHasMore,
  onLoadMoreJournal,
  friends,
  friendsLoading,
  watchers,
  watchersLoading,
  friendsHasMore,
  friendsMoreLoading,
  onLoadMoreFriends,
  watchersHasMore,
  watchersMoreLoading,
  onLoadMoreWatchers,
  spotlightPosts,
  onEditSpotlight,
  canEditWidgets,
  onUpdateWidgetConfig,
  savingWidgetConfig,
  widgetConfigError,
}: ProfileTabProps) {
  const mainColumn = layout.columns.find((column) => column.id === 'main')
  const sidebarColumn = layout.columns.find((column) => column.id === 'sidebar')

  function renderWidget(
    widget: (typeof layout.columns)[number]['widgets'][number],
  ) {
    return (
      <ProfileWidget
        key={widget.id}
        widget={widget}
        profile={profile}
        customization={customization}
        galleryPosts={galleryPosts}
        galleryLoading={galleryLoading}
        galleryHasMore={galleryHasMore}
        onLoadMoreGallery={onLoadMoreGallery}
        spotlightPosts={spotlightPosts}
        onEditSpotlight={onEditSpotlight}
        journalPosts={journalPosts}
        journalLoading={journalLoading}
        journalHasMore={journalHasMore}
        onLoadMoreJournal={onLoadMoreJournal}
        friends={friends}
        friendsLoading={friendsLoading}
        watchers={watchers}
        watchersLoading={watchersLoading}
        friendsHasMore={friendsHasMore}
        friendsMoreLoading={friendsMoreLoading}
        onLoadMoreFriends={onLoadMoreFriends}
        watchersHasMore={watchersHasMore}
        watchersMoreLoading={watchersMoreLoading}
        onLoadMoreWatchers={onLoadMoreWatchers}
        canEditWidgets={preview ? false : canEditWidgets}
        onUpdateWidgetConfig={onUpdateWidgetConfig}
        savingWidgetConfig={savingWidgetConfig}
        widgetConfigError={widgetConfigError}
      />
    )
  }

  return (
    <div className="grid grid-cols-1 gap-8 p-6 lg:grid-cols-2">
      <section className="flex flex-col">
        {mainColumn?.widgets.map(renderWidget)}
      </section>

      <aside className="flex flex-col">
        {sidebarColumn?.widgets.map(renderWidget)}
      </aside>
    </div>
  )
}

export default ProfileTab
