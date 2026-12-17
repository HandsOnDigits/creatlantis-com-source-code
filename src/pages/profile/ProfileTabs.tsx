import NavTabs, { type NavTab } from '../../components/NavTabs'
import { ProfileIcon } from '../../components/ProfileIcon'
import { getMemberDuration } from '../../utils/member-duration'
import NumberDisplay from '../../components/NumberDisplay'

import { type PublicProfile } from '../../api/index'

type ProfileTabType = 'profile' | 'content' | 'faves' | 'references'

//images
import infoIcon from '../../assets/images/icons/infoIcon.webp'
import contentIcon from '../../assets/images/icons/contentIcon.webp'
import faveIcon from '../../assets/images/icons/faveIcon.webp'

interface ProfileTabsProps {
  activeTab: ProfileTabType
  onChange: (tab: ProfileTabType) => void
  profileInfo: PublicProfile
  showFaves: boolean
  showReferences: boolean
  watchersCount: number | null
  creationsCount: number | null
}

function ProfileTabs({
  activeTab,
  onChange,
  profileInfo,
  showFaves,
  showReferences,
  watchersCount,
  creationsCount,
}: ProfileTabsProps) {
  const tabs: NavTab<ProfileTabType>[] = [
    { id: 'profile', label: 'Profile', icon: infoIcon },
    { id: 'content', label: 'Content', icon: contentIcon },
  ]

  if (showFaves) {
    tabs.push({ id: 'faves', label: 'Faves', icon: faveIcon })
  }

  if (showReferences) {
    tabs.push({ id: 'references', label: 'References' })
  }

  return (
    <>
      <NavTabs<ProfileTabType>
        ariaLabel="Profile navigation"
        activeTab={activeTab}
        onChange={onChange}
        tabs={tabs}
      >
        <ProfileIcon
          name={profileInfo.name ?? profileInfo.username}
          image={profileInfo.avatarUrl}
          tagline={profileInfo.tagline}
        />
      </NavTabs>

      <div className="bg-bg">
        <p className="light-to-dark-gradient text-lg">
          Member for {getMemberDuration(profileInfo.createdAt)}{' '}
          {creationsCount !== null && (
            <>
              {' '}
              / <NumberDisplay value={creationsCount} /> Creations
            </>
          )}
          {watchersCount !== null && (
            <>
              {' '}
              / <NumberDisplay value={watchersCount} /> Watchers
            </>
          )}
          {' / '}
          <NumberDisplay value={profileInfo.viewCount} /> Views{' '}
          {profileInfo.birthDate && (
            <>
              / Date of birth:{' '}
              {new Date(
                `${profileInfo.birthDate}T00:00:00`,
              ).toLocaleDateString()}
            </>
          )}
          {profileInfo.gender && <> / Gender: {profileInfo.gender} </>}
        </p>
      </div>
    </>
  )
}

export default ProfileTabs
