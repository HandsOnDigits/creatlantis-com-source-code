import { useEffect, useState } from 'react'

import { useAuth } from '../../components/AuthContext'
import ReportButton from '../../components/ReportButton'
import { usersApi, type PublicProfile } from '../../api'
import NoteComposer from './NoteComposer'

//images
import friendsIcon from '../../assets/images/icons/friendsIcon.webp'
import viewIcon from '../../assets/images/icons/viewIcon.webp'

type FriendRequest = {
  requestId: string
  senderId: number
  recipientId: number
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED'
  direction: 'sent' | 'received'
}

type Props = {
  profile: PublicProfile
  onFollowChange: () => void
}

function ProfileActions({ profile, onFollowChange }: Props) {
  const { user } = useAuth()

  const [blockStatus, setBlockStatus] = useState<{
    blocked: boolean
    blockedBy: boolean
  } | null>(null)

  const [following, setFollowing] = useState<boolean | null>(null)
  const [friendRequest, setFriendRequest] = useState<FriendRequest | null>(null)

  const [blockStatusLoading, setBlockStatusLoading] = useState(false)
  const [relationshipLoading, setRelationshipLoading] = useState(false)
  const [actionLoading, setActionLoading] = useState(false)

  const [error, setError] = useState<string | null>(null)

  const isOwnProfile = user?.identityId === profile.identityId

  // Load block status.
  useEffect(() => {
    let cancelled = false

    async function loadBlockStatus() {
      setBlockStatus(null)
      setFollowing(null)
      setFriendRequest(null)
      setError(null)

      if (!user || isOwnProfile) {
        setBlockStatusLoading(false)
        return
      }

      setBlockStatusLoading(true)

      try {
        const response = await usersApi.getBlockStatus(profile.id)

        if (!cancelled) {
          setBlockStatus(response.data)
        }
      } catch (err) {
        if (!cancelled) {
          setError(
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
  }, [user?.id, profile.id, isOwnProfile])

  // Load follow and friend-request status when contact is available.
  useEffect(() => {
    let cancelled = false

    async function loadRelationshipStatus() {
      setFollowing(null)
      setFriendRequest(null)

      if (
        !user ||
        isOwnProfile ||
        blockStatusLoading ||
        !blockStatus ||
        blockStatus.blocked ||
        blockStatus.blockedBy
      ) {
        setRelationshipLoading(false)
        return
      }

      try {
        setRelationshipLoading(true)

        const [followResponse, friendResponse] = await Promise.all([
          usersApi.getFollowStatus(profile.id),
          usersApi.getFriendRequestStatus(profile.id),
        ])

        if (!cancelled) {
          setFollowing(followResponse.data.following)
          setFriendRequest(friendResponse.data.request)
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Failed to load relationship status.',
          )
        }
      } finally {
        if (!cancelled) {
          setRelationshipLoading(false)
        }
      }
    }

    void loadRelationshipStatus()

    return () => {
      cancelled = true
    }
  }, [user?.id, profile.id, isOwnProfile, blockStatus, blockStatusLoading])

  async function toggleFollow() {
    if (following === null || actionLoading) return

    try {
      setActionLoading(true)
      setError(null)

      if (following) {
        await usersApi.unfollow(profile.id)
        setFollowing(false)
      } else {
        await usersApi.follow(profile.id)
        setFollowing(true)
      }

      onFollowChange()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update follow status.',
      )
    } finally {
      setActionLoading(false)
    }
  }

  async function sendFriendRequest() {
    if (actionLoading) return

    try {
      setActionLoading(true)
      setError(null)

      const response = await usersApi.sendFriendRequest(profile.id)

      setFriendRequest({
        requestId: response.data.requestId,
        senderId: user!.id,
        recipientId: profile.id,
        status: 'PENDING',
        direction: 'sent',
      })
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to send friend request.',
      )
    } finally {
      setActionLoading(false)
    }
  }

  async function respondToFriendRequest(status: 'ACCEPTED' | 'DECLINED') {
    if (
      !friendRequest ||
      friendRequest.direction !== 'received' ||
      actionLoading
    ) {
      return
    }

    try {
      setActionLoading(true)
      setError(null)

      await usersApi.respondToFriendRequest(friendRequest.requestId, status)

      setFriendRequest({
        ...friendRequest,
        status,
      })
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to respond to friend request.',
      )
    } finally {
      setActionLoading(false)
    }
  }

  async function unfriend() {
    if (
      !friendRequest ||
      friendRequest.status !== 'ACCEPTED' ||
      actionLoading
    ) {
      return
    }

    const confirmed = window.confirm(
      `Are you sure you want to unfriend ${profile.username}?`,
    )

    if (!confirmed) return

    try {
      setActionLoading(true)
      setError(null)

      await usersApi.removeFriend(profile.id)
      setFriendRequest(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unfriend user.')
    } finally {
      setActionLoading(false)
    }
  }

  async function toggleBlock() {
    if (!blockStatus || actionLoading) return

    const currentlyBlocked = blockStatus.blocked

    const confirmed = window.confirm(
      currentlyBlocked
        ? `Unblock ${profile.username}?`
        : `Block ${profile.username}? They will no longer be able to contact you, and you will not be able to contact them.`,
    )

    if (!confirmed) return

    try {
      setActionLoading(true)
      setError(null)

      if (currentlyBlocked) {
        await usersApi.unblock(profile.id)
      } else {
        await usersApi.block(profile.id)
      }

      setBlockStatus((current) =>
        current
          ? {
              ...current,
              blocked: !currentlyBlocked,
            }
          : current,
      )
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update block status.',
      )
    } finally {
      setActionLoading(false)
    }
  }

  if (!user || isOwnProfile) return null

  const contactUnavailable =
    blockStatusLoading ||
    !blockStatus ||
    blockStatus.blocked ||
    blockStatus.blockedBy

  return (
    <div className="flex flex-wrap items-start gap-2">
      {!contactUnavailable && (
        <>
          <button
            type="button"
            onClick={() => void toggleFollow()}
            disabled={
              relationshipLoading || actionLoading || following === null
            }
            className="bg-background-blend w-fit pr-2"
          >
            <img src={viewIcon} className="navigation-icon" />
            {relationshipLoading || actionLoading
              ? 'Please wait...'
              : following
                ? 'Unwatch'
                : 'Watch'}
          </button>

          {friendRequest?.status === 'ACCEPTED' ? (
            <button
              type="button"
              onClick={() => void unfriend()}
              disabled={actionLoading}
              className="bg-background-blend w-fit pr-2"
            >
              <img src={friendsIcon} className="navigation-icon" />
              {actionLoading ? 'Please wait...' : 'Unfriend'}
            </button>
          ) : friendRequest?.status === 'PENDING' &&
            friendRequest.direction === 'sent' ? (
            <button
              type="button"
              disabled
              className="bg-background-blend w-fit"
            >
              Request sent
            </button>
          ) : friendRequest?.status === 'PENDING' &&
            friendRequest.direction === 'received' ? (
            <>
              <button
                type="button"
                onClick={() => void respondToFriendRequest('ACCEPTED')}
                disabled={actionLoading}
                className="bg-background-blend w-fit"
              >
                Accept
              </button>

              <button
                type="button"
                onClick={() => void respondToFriendRequest('DECLINED')}
                disabled={actionLoading}
                className="bg-background-blend w-fit"
              >
                Decline
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void sendFriendRequest()}
              disabled={relationshipLoading || actionLoading}
              className="bg-background-blend w-fit pr-2"
            >
              <img src={friendsIcon} className="navigation-icon" />
              Add friend
            </button>
          )}

          <NoteComposer
            username={profile.username}
            identityId={profile.identityId}
            contactUnavailable={false}
          />
        </>
      )}

      {!blockStatusLoading && blockStatus && (
        <>
          <button
            type="button"
            onClick={() => void toggleBlock()}
            disabled={actionLoading}
            className="bg-background-blend w-fit p-4"
          >
            {actionLoading
              ? 'Please wait...'
              : blockStatus.blocked
                ? 'Unblock'
                : 'Block'}
          </button>

          <ReportButton
            targetType="USER"
            targetId={profile.id}
            className="bg-background-blend w-fit"
          />
        </>
      )}

      {blockStatus?.blockedBy && (
        <p className="w-full text-sm opacity-60">
          This user has blocked you. You cannot contact them.
        </p>
      )}

      {error && <p className="error-feedback w-full">{error}</p>}
    </div>
  )
}

export default ProfileActions
