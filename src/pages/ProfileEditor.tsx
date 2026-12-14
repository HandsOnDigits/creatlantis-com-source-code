import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../components/AuthContext'

import NavTabs, { type NavTab } from '../components/NavTabs'

import { HorizontalHR } from '../components/HRLines'

import { useProfileContent } from './profile/useProfileContent'
import { useSpotlightEditor } from './profile/useSpotlightEditor'
import ProfileCssEditor from './profile-editor/components/ProfileCssEditor'

import ProfileAboutEditor from './profile-editor/components/ProfileAboutEditor'
import ProfileBackgroundEditor from './profile-editor/components/ProfileBackgroundEditor'
import ProfileLayoutEditor from './profile-editor/components/ProfileLayoutEditor'
import ProfileMoreInfoEditor from './profile-editor/components/ProfileMoreInfoEditor'

import {
  profilesApi,
  type ProfileLayout,
  type PublicProfile,
  type PublicProfileCustomization,
} from '../api/index'

type ProfileEditorTab = 'layout' | 'profile' | 'background' | 'css'

function ProfileEditor() {
  const [activeTab, setActiveTab] = useState<ProfileEditorTab>('layout')

  const [layout, setLayout] = useState<ProfileLayout | null>(null)
  const [layoutLoading, setLayoutLoading] = useState(true)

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

    void loadLayout()

    return () => {
      cancelled = true
    }
  }, [])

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
  const [customCss, setCustomCss] = useState('')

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

  const { spotlightPosts } = useSpotlightEditor({
    username: user?.username,
    identityId: user?.identityId,
    profileIdentityId: profile?.identityId,
    layout,
    setLayout,
  })

  const tabs: NavTab<ProfileEditorTab>[] = [
    { id: 'layout', label: 'Layout' },
    { id: 'profile', label: 'Profile' },
    { id: 'background', label: 'Background' },
    { id: 'css', label: 'CSS Editor' },
  ]

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-8">
      <NavTabs
        tabs={tabs}
        activeTab={activeTab}
        onChange={(tab) => {
          if (
            tab === 'layout' ||
            tab === 'profile' ||
            tab === 'background' ||
            tab === 'css'
          ) {
            setActiveTab(tab)
          }
        }}
        ariaLabel="Profile editor sections"
      />

      <header>
        <h1 className="big-text font-bold">Profile Editor</h1>
        <p className="mt-2 opacity-60">Customize your CreAtlantis profile.</p>
        <HorizontalHR />
      </header>

      {activeTab === 'layout' && (
        <ProfileLayoutEditor
          layout={layout}
          setLayout={setLayout}
          loading={layoutLoading}
        />
      )}

      {activeTab === 'profile' && (
        <>
          <ProfileAboutEditor />
          <ProfileMoreInfoEditor />
        </>
      )}

      {activeTab === 'background' && <ProfileBackgroundEditor />}

      {activeTab === 'css' &&
        (profile && layout ? (
          <ProfileCssEditor
            loading={profileLoading}
            customCss={customCss}
            setCustomCss={setCustomCss}
            profileTabProps={{
              profile,
              customization,
              layout,
              canEditWidgets: false,
              onUpdateWidgetConfig: async () => {},
              savingWidgetConfig: false,
              widgetConfigError: null,
              galleryPosts,
              galleryLoading,
              galleryHasMore,
              onLoadMoreGallery: loadMoreGallery,
              journalPosts,
              journalLoading,
              journalHasMore,
              onLoadMoreJournal: loadMoreJournal,
              spotlightPosts,
              favoritePosts: [],
              favoritesLoading: false,
              friends: [],
              friendsLoading: false,
              watchers: [],
              watchersLoading: false,
              friendsHasMore: false,
              friendsMoreLoading: false,
              onLoadMoreFriends: () => {},
              watchersHasMore: false,
              watchersMoreLoading: false,
              onLoadMoreWatchers: () => {},
              onEditSpotlight: () => {},
            }}
          />
        ) : (
          <p>
            {profileLoading || layoutLoading
              ? 'Loading preview...'
              : 'Profile preview unavailable.'}
          </p>
        ))}

      <Link to="/" className="self-start underline">
        Back to profile
      </Link>
    </main>
  )
}

export default ProfileEditor
