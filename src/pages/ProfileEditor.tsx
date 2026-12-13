import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../components/AuthContext'

import {
  profilesApi,
  type ProfileLayout,
  type PublicProfile,
  type PublicProfileCustomization,
} from '../api/index'

import { HorizontalHR } from '../components/HRLines'

import ProfileAboutEditor from './profile-editor/ProfileAboutEditor'
import ProfileBackgroundEditor from './profile-editor/ProfileBackgroundEditor'
import ProfileCssEditor from './profile-editor/ProfileCssEditor'
import ProfileLayoutEditor from './profile-editor/ProfileLayoutEditor'
import ProfileMoreInfoEditor from './profile-editor/ProfileMoreInfoEditor'
import { useProfileContent } from './profile/useProfileContent'
import { useSpotlightEditor } from './profile/useSpotlightEditor'
import ProfileTab from './profile/ProfileTab'
import { scopeProfileCss } from './profile/scopeProfileCss'
import { getProfileBackgroundStyle } from './profile/profileBackground.utils'

function ProfileEditor() {
  const { user } = useAuth()

  const {
    galleryPosts,
    galleryLoading,
    galleryHasMore,
    journalPosts,
    journalLoading,
    journalHasMore,
    loadMoreGallery,
    loadMoreJournal,
  } = useProfileContent(user?.username)

  const [profile, setProfile] = useState<PublicProfile | null>(null)
  const [customization, setCustomization] =
    useState<PublicProfileCustomization | null>(null)
  const [profileLoading, setProfileLoading] = useState(true)

  const [layout, setLayout] = useState<ProfileLayout | null>(null)
  const [layoutLoading, setLayoutLoading] = useState(true)
  const [customCss, setCustomCss] = useState('')

  const { spotlightPosts } = useSpotlightEditor({
    username: user?.username,
    identityId: user?.identityId,
    profileIdentityId: profile?.identityId,
    layout,
    setLayout,
  })

  useEffect(() => {
    let cancelled = false

    async function loadLayout() {
      try {
        const response = await profilesApi.getMyLayout()

        if (!cancelled) {
          setLayout(response.data.layout)
        }
      } catch {
        if (!cancelled) {
          setLayout(null)
        }
      } finally {
        if (!cancelled) {
          setLayoutLoading(false)
        }
      }
    }

    loadLayout()

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    async function loadProfile() {
      if (!user?.username) {
        setProfileLoading(false)
        return
      }

      try {
        setProfileLoading(true)

        const [profileResponse, customizationResponse] = await Promise.all([
          profilesApi.getByUsername(user.username),
          profilesApi.getCustomizationByUsername(user.username),
        ])

        if (!cancelled) {
          setProfile(profileResponse.data)
          setCustomization(customizationResponse.data)
          setCustomCss(customizationResponse.data.customCss ?? '')
        }
      } catch {
        if (!cancelled) {
          setProfile(null)
          setCustomization(null)
        }
      } finally {
        if (!cancelled) {
          setProfileLoading(false)
        }
      }
    }

    void loadProfile()

    return () => {
      cancelled = true
    }
  }, [user?.username])

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-8 p-6">
      <header>
        <h1 className="big-text font-bold">Profile Editor</h1>
        <p className="mt-2 opacity-60">Customize your CreAtlantis profile.</p>
        <HorizontalHR />
      </header>

      <ProfileLayoutEditor
        layout={layout}
        setLayout={setLayout}
        loading={layoutLoading}
      />

      <ProfileAboutEditor />

      <ProfileMoreInfoEditor />

      <ProfileCssEditor
        customCss={customCss}
        setCustomCss={setCustomCss}
        loading={profileLoading}
      />

      {!profileLoading && profile && layout && (
        <section className="flex flex-col gap-4">
          <h2 className="text-xl font-bold">Live Preview</h2>

          <div className="overflow-hidden rounded-lg border">
            <div
              className="ca-public-profile relative min-h-screen origin-top-left scale-[0.75]"
              style={{
                width: '133.333%',
                ...getProfileBackgroundStyle(customization),
              }}
              data-profile-id={profile.id}
            >
              <style>{scopeProfileCss(customCss)}</style>

              <ProfileTab
                profile={profile}
                customization={customization}
                layout={layout}
                canEditWidgets={false}
                onUpdateWidgetConfig={async () => {}}
                savingWidgetConfig={false}
                widgetConfigError={null}
                galleryPosts={galleryPosts}
                galleryLoading={galleryLoading}
                galleryHasMore={galleryHasMore}
                onLoadMoreGallery={loadMoreGallery}
                journalPosts={journalPosts}
                journalLoading={journalLoading}
                journalHasMore={journalHasMore}
                onLoadMoreJournal={loadMoreJournal}
                spotlightPosts={spotlightPosts}
                favoritePosts={[]}
                favoritesLoading={false}
                friends={[]}
                friendsLoading={false}
                watchers={[]}
                watchersLoading={false}
                friendsHasMore={false}
                friendsMoreLoading={false}
                onLoadMoreFriends={() => {}}
                watchersHasMore={false}
                watchersMoreLoading={false}
                onLoadMoreWatchers={() => {}}
                onEditSpotlight={() => {}}
                preview
              />
            </div>
          </div>
        </section>
      )}

      <ProfileBackgroundEditor />

      <HorizontalHR />

      <Link to="/" className="self-start underline">
        Back to profile
      </Link>
    </main>
  )
}

export default ProfileEditor
