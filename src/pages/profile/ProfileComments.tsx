import type { PublicProfile } from '../../api/index'

import CommentsSection from '../../components/CommentsSection'

interface ProfileCommentsProps {
  profile: PublicProfile
}

export default function ProfileComments({ profile }: ProfileCommentsProps) {
  return (
    <CommentsSection
      target={{
        type: 'profile',
        username: profile.username,
        ownerId: profile.id,
      }}
    />
  )
}
