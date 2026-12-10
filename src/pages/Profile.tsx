import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { useAuth } from '../components/AuthContext'

// Taps
import ProfileTabs from './profile/ProfileTabs'
import ProfileTab from './profile/ProfileTab'
import ContentTab from './profile/ContentTab'
import ReferencesTab from './profile/ReferencesTab'
import NoteComposer from './profile/NoteComposer'
import { useProfileContent } from './profile/useProfileContent'

import { useSpotlightEditor } from './profile/useSpotlightEditor'
import SpotlightEditor from './profile/SpotlightEditor'

// Images
import editIcon from '../assets/images/icons/editIcon.webp'

import {
  profilesApi,
  usersApi,
  type Post,
  type PublicProfile,
  type PublicProfileCustomization,
  type ProfileLayout,
} from '../api/index'

function Profile() {
  const { username } = useParams<{ username: string }>()
  const { user } = useAuth()

  const [profile, setProfile] = useState<PublicProfile | null>(null)

  const [blockStatus, setBlockStatus] = useState<{
    blocked: boolean
    blockedBy: boolean
  } | null>(null)

  const [blockStatusLoading, setBlockStatusLoading] = useState(false)
  const [blockActionLoading, setBlockActionLoading] = useState(false)
  const [blockError, setBlockError] = useState<string | null>(null)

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

  useEffect(() => {
    let cancelled = false

    async function loadBlockStatus() {
      if (!user || !profile || user.id === profile.id) {
        setBlockStatus(null)
        setBlockStatusLoading(false)
        setBlockError(null)
        return
      }

      try {
        setBlockStatusLoading(true)
        setBlockError(null)

        const response = await usersApi.getBlockStatus(profile.id)

        if (!cancelled) {
          setBlockStatus(response.data)
        }
      } catch (err) {
        if (!cancelled) {
          setBlockError(
            err instanceof Error ? err.message : 'Failed to load block status.',
          )
        }
      } finally {
        if (!cancelled) {
          setBlockStatusLoading(false)
        }
      }
    }

    void loadBlockStatus()

    return () => {
      cancelled = true
    }
  }, [user?.id, profile?.id])

  async function updateWidgetConfig(
    widgetId: string,
    field: 'title' | 'content' | 'postIds',
    value: string | number[],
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
                  [field]: value,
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

  async function toggleBlock() {
    if (!user || !profile || user.id === profile.id || blockActionLoading) {
      return
    }

    const currentlyBlocked = blockStatus?.blocked ?? false

    const confirmed = window.confirm(
      currentlyBlocked
        ? `Unblock ${profile.username}?`
        : `Block ${profile.username}? They will no longer be able to contact you, and you will not be able to contact them.`,
    )

    if (!confirmed) return

    try {
      setBlockActionLoading(true)
      setBlockError(null)

      if (currentlyBlocked) {
        await usersApi.unblock(profile.id)
      } else {
        await usersApi.block(profile.id)
      }

      setBlockStatus((current) => ({
        blocked: !currentlyBlocked,
        blockedBy: current?.blockedBy ?? false,
      }))
    } catch (err) {
      setBlockError(
        err instanceof Error ? err.message : 'Failed to update block status.',
      )
    } finally {
      setBlockActionLoading(false)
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
    <main className="relative min-h-screen">
      {/* Profile actions */}
      <div className="absolute right-0 m-4 flex items-start gap-2">
        {user && profile.identityId !== user.identityId && (
          <>
            <NoteComposer
              username={profile.username}
              identityId={profile.identityId}
              contactUnavailable={
                blockStatusLoading ||
                !blockStatus ||
                blockStatus.blocked ||
                blockStatus.blockedBy
              }
            />

            {!blockStatusLoading && (
              <button
                type="button"
                onClick={() => void toggleBlock()}
                disabled={blockActionLoading || blockStatus === null}
                className="bg-background-blend w-fit"
              >
                {blockActionLoading
                  ? 'Please wait...'
                  : blockStatus?.blocked
                    ? 'Unblock'
                    : 'Block'}
              </button>
            )}
          </>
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

      {blockError && <p className="error-feedback px-4">{blockError}</p>}

      {user &&
        profile.identityId !== user.identityId &&
        blockStatus?.blockedBy && (
          <p className="px-4 text-sm opacity-60">
            This user has blocked you. You cannot contact them.
          </p>
        )}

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
