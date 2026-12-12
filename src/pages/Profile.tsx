import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { useAuth } from '../components/AuthContext'

import type { ProfileLink } from '../api/profiles'

// Taps
import ProfileTabs from './profile/ProfileTabs'
import ProfileTab from './profile/ProfileTab'
import ContentTab from './profile/ContentTab'
import ReferencesTab from './profile/ReferencesTab'
import { useProfileContent } from './profile/useProfileContent'

import ProfileActions from './profile/ProfileActions'
import { scopeProfileCss } from './profile/scopeProfileCss'

import { useSpotlightEditor } from './profile/useSpotlightEditor'
import SpotlightEditor from './profile/SpotlightEditor'

// Images
import editIcon from '../assets/images/icons/editIcon.webp'

import {
  profilesApi,
  usersApi,
  type Post,
  type UserDirectoryEntry,
  type PublicProfile,
  type PublicProfileCustomization,
  type ProfileLayout,
} from '../api/index'

function getProfileBackgroundStyle(
  customization: PublicProfileCustomization | null,
): React.CSSProperties {
  const background = customization?.background

  if (!background || background.type === 'none') {
    return {}
  }

  if (background.type === 'color') {
    return {
      backgroundColor: background.color,
    }
  }

  if (background.type === 'gradient') {
    const stops = background.stops
      .map((stop) =>
        stop.position === undefined
          ? stop.color
          : `${stop.color} ${stop.position}%`,
      )
      .join(', ')

    return {
      backgroundImage:
        background.kind === 'linear'
          ? `linear-gradient(${background.angle}deg, ${stops})`
          : `radial-gradient(${stops})`,
    }
  }

  if (background.type === 'image') {
    const imageUrl = customization?.backgroundImageUrl
    const transparency = background.transparencyBackground

    const transparencyImage = transparency
      ? transparency.type === 'color'
        ? null
        : (() => {
            const stops = transparency.stops
              .map((stop) =>
                stop.position === undefined
                  ? stop.color
                  : `${stop.color} ${stop.position}%`,
              )
              .join(', ')

            return transparency.kind === 'linear'
              ? `linear-gradient(${transparency.angle}deg, ${stops})`
              : `radial-gradient(${stops})`
          })()
      : null

    const transparencyColor =
      transparency?.type === 'color' ? transparency.color : '#FFFFFF'

    const overlayOpacity = background.overlayOpacity ?? 0

    const overlay =
      background.overlayColor && overlayOpacity > 0
        ? `linear-gradient(rgba(${parseInt(background.overlayColor.slice(1, 3), 16)}, ${parseInt(background.overlayColor.slice(3, 5), 16)}, ${parseInt(background.overlayColor.slice(5, 7), 16)}, ${overlayOpacity}), rgba(${parseInt(background.overlayColor.slice(1, 3), 16)}, ${parseInt(background.overlayColor.slice(3, 5), 16)}, ${parseInt(background.overlayColor.slice(5, 7), 16)}, ${overlayOpacity}))`
        : null

    const layers = [
      ...(overlay ? [overlay] : []),
      ...(imageUrl ? [`url("${imageUrl}")`] : []),
      ...(transparencyImage ? [transparencyImage] : []),
    ]

    const positions = [
      ...(overlay ? ['center'] : []),
      ...(imageUrl
        ? [
            typeof background.position === 'string'
              ? background.position
              : `${background.position.x}% ${background.position.y}%`,
          ]
        : []),
      ...(transparencyImage ? ['center'] : []),
    ]

    const sizes = [
      ...(overlay ? ['100% 100%'] : []),
      ...(imageUrl ? [background.size] : []),
      ...(transparencyImage ? ['100% 100%'] : []),
    ]

    const repeats = [
      ...(overlay ? ['no-repeat'] : []),
      ...(imageUrl ? [background.repeat] : []),
      ...(transparencyImage ? ['no-repeat'] : []),
    ]

    return {
      backgroundColor: transparencyColor,
      backgroundImage: layers.length ? layers.join(', ') : undefined,
      backgroundPosition: positions.join(', '),
      backgroundSize: sizes.join(', '),
      backgroundRepeat: repeats.join(', '),
      backgroundAttachment: background.attachment,
    }
  }

  return {}
}

function Profile() {
  const { username } = useParams<{ username: string }>()
  const { user } = useAuth()

  const [profile, setProfile] = useState<PublicProfile | null>(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [customization, setCustomization] =
    useState<PublicProfileCustomization | null>(null)

  const [layout, setLayout] = useState<ProfileLayout | null>(null)
  const [savingWidgetConfig, setSavingWidgetConfig] = useState(false)
  const [widgetConfigError, setWidgetConfigError] = useState<string | null>(
    null,
  )

  const [searchParams, setSearchParams] = useSearchParams()

  const [favoritePosts, setFavoritePosts] = useState<Post[]>([])
  const [favoritesLoading, setFavoritesLoading] = useState(false)

  const [friends, setFriends] = useState<UserDirectoryEntry[]>([])
  const [friendsLoading, setFriendsLoading] = useState(false)
  const [friendsHasMore, setFriendsHasMore] = useState(false)
  const [friendsMoreLoading, setFriendsMoreLoading] = useState(false)

  const [watchers, setWatchers] = useState<UserDirectoryEntry[]>([])
  const [watchersLoading, setWatchersLoading] = useState(false)
  const [watchersHasMore, setWatchersHasMore] = useState(false)
  const [watchersMoreLoading, setWatchersMoreLoading] = useState(false)

  const isOwnProfile = user?.identityId === profile?.identityId

  const showFaves =
    profile !== null && (profile.favoritesArePublic || isOwnProfile)

  const requestedTab = searchParams.get('tab')

  const activeTab: 'profile' | 'content' | 'faves' | 'references' =
    requestedTab === 'content'
      ? 'content'
      : requestedTab === 'faves' && showFaves
        ? 'faves'
        : requestedTab === 'references' && isOwnProfile
          ? 'references'
          : 'profile'

  function changeTab(tab: 'profile' | 'content' | 'faves' | 'references') {
    const nextParams = new URLSearchParams(searchParams)

    if (tab === 'profile') {
      nextParams.delete('tab')
    } else {
      nextParams.set('tab', tab)
    }

    setSearchParams(nextParams)
  }

  const [folderRefreshKey, setFolderRefreshKey] = useState(0)
  const {
    contentPosts,
    contentLoading,
    contentHasMore,
    galleryPosts,
    galleryLoading,
    galleryHasMore,
    journalPosts,
    journalLoading,
    journalHasMore,
    loadMoreGallery,
    loadMoreJournal,
    loadMoreContent,
    removeContentPost,
  } = useProfileContent(username)

  const {
    spotlightPosts,
    editingSpotlightId,
    setEditingSpotlightId,
    spotlightTitle,
    setSpotlightTitle,
    selectedSpotlightPosts,
    setSelectedSpotlightPosts,
    spotlightSelectorOpen,
    setSpotlightSelectorOpen,
    savingSpotlight,
    spotlightError,
    openSpotlightEditor,
    saveSpotlight,
  } = useSpotlightEditor({
    username,
    identityId: user?.identityId,
    profileIdentityId: profile?.identityId,
    layout,
    setLayout,
  })

  async function updateWidgetConfig(
    widgetId: string,
    updates: {
      title?: string
      content?: string
      postIds?: number[]
      links?: ProfileLink[]
    },
  ) {
    if (!layout || !profile || user?.identityId !== profile.identityId) {
      return
    }

    const updatedLayout: ProfileLayout = {
      ...layout,
      columns: layout.columns.map((column) => ({
        ...column,
        widgets: column.widgets.map((widget) =>
          widget.id === widgetId
            ? {
                ...widget,
                config: {
                  ...widget.config,
                  ...updates,
                },
              }
            : widget,
        ),
      })),
    }

    try {
      setSavingWidgetConfig(true)
      setWidgetConfigError(null)

      const response = await profilesApi.updateMyLayout(updatedLayout)
      setLayout(response.data.layout)
    } catch (err) {
      setWidgetConfigError(
        err instanceof Error ? err.message : 'Failed to save widget.',
      )
    } finally {
      setSavingWidgetConfig(false)
    }
  }

  useEffect(() => {
    let cancelled = false

    async function loadProfile() {
      if (!username || !/^[a-zA-Z0-9_]+$/.test(username)) {
        setError('Invalid username.')
        setLoading(false)
        return
      }

      try {
        setLoading(true)
        setError(null)

        const [profileResponse, customizationResponse, layoutResponse] =
          await Promise.all([
            profilesApi.getByUsername(username),
            profilesApi.getCustomizationByUsername(username),
            profilesApi.getLayoutByUsername(username),
          ])

        if (!cancelled) {
          setProfile(profileResponse.data)
          setCustomization(customizationResponse.data)
          setLayout(layoutResponse.data.layout)
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Failed to load profile.',
          )
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadProfile()

    return () => {
      cancelled = true
    }
  }, [username])

  useEffect(() => {
    let cancelled = false

    async function loadFavorites() {
      setFavoritePosts([])

      if (
        !username ||
        !profile ||
        (!profile.favoritesArePublic && !isOwnProfile)
      ) {
        setFavoritesLoading(false)
        return
      }

      try {
        setFavoritesLoading(true)

        const response = await profilesApi.getFavoritesByUsername(username)

        if (!cancelled) {
          setFavoritePosts(response.data)
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to load profile favorites:', err)
          setFavoritePosts([])
        }
      } finally {
        if (!cancelled) {
          setFavoritesLoading(false)
        }
      }
    }

    void loadFavorites()

    return () => {
      cancelled = true
    }
  }, [
    username,
    profile?.favoritesArePublic,
    profile?.identityId,
    user?.identityId,
  ])

  useEffect(() => {
    let cancelled = false

    const hasFriendsWidget =
      layout?.columns.some((column) =>
        column.widgets.some((widget) => widget.type === 'friends'),
      ) ?? false

    const hasWatchersWidget =
      layout?.columns.some((column) =>
        column.widgets.some((widget) => widget.type === 'watchers'),
      ) ?? false

    setFriends([])
    setFriendsHasMore(false)
    setWatchers([])
    setWatchersHasMore(false)
    setFriendsLoading(hasFriendsWidget)
    setWatchersLoading(hasWatchersWidget)

    if (!profile || (!hasFriendsWidget && !hasWatchersWidget)) {
      return () => {
        cancelled = true
      }
    }

    async function loadRelationshipLists() {
      const [friendsResult, watchersResult] = await Promise.allSettled([
        hasFriendsWidget ? usersApi.getFriends(profile!.id) : null,
        hasWatchersWidget ? usersApi.getWatchers(profile!.id) : null,
      ])

      if (cancelled) return

      if (friendsResult.status === 'fulfilled' && friendsResult.value) {
        setFriends(friendsResult.value.data)
        setFriendsHasMore(friendsResult.value.pagination.hasMore)
      }

      if (watchersResult.status === 'fulfilled' && watchersResult.value) {
        setWatchers(watchersResult.value.data)
        setWatchersHasMore(watchersResult.value.pagination.hasMore)
      }

      if (friendsResult.status === 'rejected') {
        console.error('Failed to load profile friends:', friendsResult.reason)
      }

      if (watchersResult.status === 'rejected') {
        console.error('Failed to load profile watchers:', watchersResult.reason)
      }

      setFriendsLoading(false)
      setWatchersLoading(false)
    }

    void loadRelationshipLists()

    return () => {
      cancelled = true
    }
  }, [profile?.id, layout])

  async function loadMoreFriends() {
    if (!profile || friendsMoreLoading || !friendsHasMore) return

    try {
      setFriendsMoreLoading(true)

      const response = await usersApi.getFriends(
        profile.id,
        Math.floor(friends.length / 24) + 1,
      )

      setFriends((current) => [...current, ...response.data])
      setFriendsHasMore(response.pagination.hasMore)
    } catch (err) {
      console.error('Failed to load more friends:', err)
    } finally {
      setFriendsMoreLoading(false)
    }
  }

  async function loadMoreWatchers() {
    if (!profile || watchersMoreLoading || !watchersHasMore) return

    try {
      setWatchersMoreLoading(true)

      const response = await usersApi.getWatchers(
        profile.id,
        Math.floor(watchers.length / 24) + 1,
      )

      setWatchers((current) => [...current, ...response.data])
      setWatchersHasMore(response.pagination.hasMore)
    } catch (err) {
      console.error('Failed to load more watchers:', err)
    } finally {
      setWatchersMoreLoading(false)
    }
  }

  if (loading) {
    return <div className="p-8">Loading profile...</div>
  }

  if (error || !profile || !layout) {
    return (
      <main className="mx-auto max-w-4xl p-8">
        <p className="error-feedback">{error ?? 'Profile not found.'}</p>

        <Link to="/" className="mt-4 inline-block underline">
          Back to collection
        </Link>
      </main>
    )
  }

  return (
    <main
      className="ca-public-profile relative min-h-screen"
      style={getProfileBackgroundStyle(customization)}
      data-profile-id={profile.id}
    >
      <style>{scopeProfileCss(customization?.customCss ?? '')}</style>

      {/* Profile actions */}
      <div className="bg-bg absolute right-0 m-4 flex flex-wrap items-start gap-2">
        {user && profile.identityId !== user.identityId && (
          <ProfileActions profile={profile} />
        )}

        {user && profile.identityId === user.identityId && (
          <Link to="/profile/edit">
            <button
              aria-label="Edit profile"
              className="bg-background-blend w-fit"
            >
              <img src={editIcon} className="navigation-icon" />
              <p className="mr-2 text-nowrap">Edit profile</p>
            </button>
          </Link>
        )}
      </div>

      <ProfileTabs
        activeTab={activeTab}
        onChange={changeTab}
        profileInfo={profile}
        showFaves={showFaves}
        showReferences={isOwnProfile}
      />

      <SpotlightEditor
        username={profile.username}
        editingSpotlightId={editingSpotlightId}
        onClose={() => setEditingSpotlightId(null)}
        title={spotlightTitle}
        onTitleChange={setSpotlightTitle}
        selectedPosts={selectedSpotlightPosts}
        onSelectedPostsChange={setSelectedSpotlightPosts}
        selectorOpen={spotlightSelectorOpen}
        onSelectorOpenChange={setSpotlightSelectorOpen}
        saving={savingSpotlight}
        error={spotlightError}
        onSave={() => void saveSpotlight()}
      />

      {/* Profile tab */}
      {activeTab === 'profile' && (
        <ProfileTab
          profile={profile}
          customization={customization}
          layout={layout}
          canEditWidgets={user?.identityId === profile.identityId}
          onUpdateWidgetConfig={updateWidgetConfig}
          savingWidgetConfig={savingWidgetConfig}
          widgetConfigError={widgetConfigError}
          galleryPosts={galleryPosts}
          galleryLoading={galleryLoading}
          galleryHasMore={galleryHasMore}
          onLoadMoreGallery={loadMoreGallery}
          journalPosts={journalPosts}
          journalLoading={journalLoading}
          journalHasMore={journalHasMore}
          onLoadMoreJournal={loadMoreJournal}
          spotlightPosts={spotlightPosts}
          onEditSpotlight={openSpotlightEditor}
          favoritePosts={favoritePosts}
          favoritesLoading={favoritesLoading}
          friends={friends}
          friendsLoading={friendsLoading}
          watchers={watchers}
          watchersLoading={watchersLoading}
          friendsHasMore={friendsHasMore}
          friendsMoreLoading={friendsMoreLoading}
          onLoadMoreFriends={loadMoreFriends}
          watchersHasMore={watchersHasMore}
          watchersMoreLoading={watchersMoreLoading}
          onLoadMoreWatchers={loadMoreWatchers}
        />
      )}

      {/* Content tab */}
      {activeTab === 'content' && (
        <ContentTab
          posts={contentPosts}
          loading={contentLoading}
          hasMore={contentHasMore}
          showFolders={isOwnProfile}
          username={username ?? ''}
          onLoadMore={loadMoreContent}
          onPostMoved={(postId) => {
            removeContentPost(postId)
            setFolderRefreshKey((current) => current + 1)
          }}
          onPostDeleted={(postId) => {
            removeContentPost(postId)
            setFolderRefreshKey((current) => current + 1)
          }}
          folderRefreshKey={folderRefreshKey}
        />
      )}

      {/* Faves tab */}
      {activeTab === 'faves' && showFaves && (
        <ContentTab
          posts={favoritePosts}
          loading={favoritesLoading}
          hasMore={false}
          onLoadMore={() => {}}
          emptyMessage="No favorite posts yet."
          onPostMoved={() => {}}
          onPostDeleted={() => {}}
          folderRefreshKey={folderRefreshKey}
        />
      )}

      {/* References tab */}
      {activeTab === 'references' && isOwnProfile && <ReferencesTab />}
    </main>
  )
}

export default Profile
