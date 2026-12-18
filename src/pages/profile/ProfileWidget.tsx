import { useState } from 'react'
import { Link } from 'react-router-dom'

import { Image, Journal } from '../../components/PostElements'
import RichContent from '../../components/RichContent'
import ProfileComments from './ProfileComments'
import LinksWidgetEditor from './LinksWidgetEditor'

import { ProfileIcon } from '../../components/ProfileIcons'
import { HorizontalHR } from '../../components/HRLines'
import WidgetEditorModal from '../profile-editor/components/WidgetEditorModal'
import PostReveal from '../../components/posts/PostReveal'

/* Icons */
import editIcon from '../../assets/images/icons/editIcon.webp'
import default_pp from '../../assets/images/default_pp.webp'

import type {
  Post,
  UserDirectoryEntry,
  PublicProfile,
  PublicProfileCustomization,
  ProfileWidget as ProfileWidgetType,
} from '../../api/index'

import type { ProfileLink } from '../../api/profiles'

interface ProfileWidgetProps {
  widget: ProfileWidgetType
  profile: PublicProfile
  customization: PublicProfileCustomization | null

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
      buttonWidth?: number
      buttonHeight?: number
    },
  ) => Promise<void>
  savingWidgetConfig: boolean
  widgetConfigError: string | null
}

interface SpotlightCarouselProps {
  posts: Post[]
}

function SpotlightCarousel({ posts }: SpotlightCarouselProps) {
  const [currentIndex, setCurrentIndex] = useState(0)

  if (posts.length === 0) {
    return <p className="p-4">No posts selected for Spotlight yet.</p>
  }

  const post = posts[currentIndex]

  function changeSlide(nextIndex: number) {
    setCurrentIndex((nextIndex + posts.length) % posts.length)
  }

  const firstImage = post.images?.[0]

  return (
    <div className="flex flex-col items-center">
      <PostReveal
        contentWarningEnabled={post.contentWarningEnabled}
        contentWarningText={post.contentWarningText}
        contentBlurEnabled={post.contentBlurEnabled}
        triggerWarningCategories={post.triggerWarningCategories ?? []}
      >
        {post.type === 'JOURNAL' && post.content ? (
          <div className="h-150 w-full overflow-y-auto rounded bg-current/5 p-4">
            <Journal contentHtml={post.contentHtml ?? ''} />
            <Link
              to={`/posts/${post.publicId}`}
              className="mt-3 inline-block underline"
            >
              Read journal
            </Link>
          </div>
        ) : (
          <Link to={`/posts/${post.publicId}`} className="h-150">
            {firstImage &&
            (firstImage.variants.length > 0 || firstImage.originalUrl) ? (
              <Image
                variants={firstImage.variants}
                originalUrl={firstImage.originalUrl}
                width={firstImage.width}
                height={firstImage.height}
                alt={post.title}
                className="h-150 object-contain"
              />
            ) : null}
          </Link>
        )}
      </PostReveal>

      {posts.length > 1 && (
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => changeSlide(currentIndex - 1)}
            aria-label="Previous Spotlight post"
            className="rounded px-3 py-1 hover:bg-current/10"
          >
            &#8592;
          </button>

          <div className="flex items-center gap-2">
            {posts.map((item, index) => (
              <button
                key={item.id}
                type="button"
                onClick={() => changeSlide(index)}
                aria-label={`Show Spotlight post ${index + 1}`}
                aria-current={index === currentIndex ? 'true' : undefined}
                className={`h-2 w-2 rounded-full ${
                  index === currentIndex ? 'bg-current' : 'bg-current/30'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => changeSlide(currentIndex + 1)}
            aria-label="Next Spotlight post"
            className="rounded px-3 py-1 hover:bg-current/10"
          >
            &#8594;
          </button>
        </div>
      )}
    </div>
  )
}

function handleProfileLinkClick(
  event: React.MouseEvent<HTMLAnchorElement>,
  rawHref: string,
) {
  let destination: URL

  try {
    destination = new URL(rawHref, window.location.href)
  } catch {
    return
  }

  const isExternalHttp =
    ['http:', 'https:'].includes(destination.protocol) &&
    destination.origin !== window.location.origin

  if (!isExternalHttp) return

  event.preventDefault()

  const warningUrl = new URL('/external-link', window.location.origin)
  warningUrl.searchParams.set('url', destination.href)

  window.location.assign(warningUrl.href)
}

export default function ProfileWidget({
  widget,
  profile,
  customization,
  spotlightPosts,
  onEditSpotlight,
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
  canEditWidgets,
  onUpdateWidgetConfig,
  savingWidgetConfig,
  widgetConfigError,
}: ProfileWidgetProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [isEditingLinks, setIsEditingLinks] = useState(false)
  const [moreInfoExpanded, setMoreInfoExpanded] = useState(false)

  const moreInfo = customization?.moreInfo

  const moreInfoGroups = [
    { label: 'Hobbies', values: moreInfo?.hobbies ?? [] },
    { label: 'Interests', values: moreInfo?.interests ?? [] },
    { label: 'Favorite foods', values: moreInfo?.favoriteFoods ?? [] },
  ].filter((group) => group.values.some((value) => value.trim().length > 0))

  const moreInfoCustomFields = (moreInfo?.customFields ?? []).filter(
    (field) => field.label.trim() && field.value.trim(),
  )

  const hasMoreInfo =
    moreInfoGroups.length > 0 || moreInfoCustomFields.length > 0

  switch (widget.type) {
    case 'bio':
      return (
        <section
          aria-labelledby="about-heading"
          className="ca-profile-widget ca-widget--bio bg-bg mb-6"
        >
          <div className="bg-background-blend mb-6 flex flex-col items-center">
            <h1 id="about-heading" className="extra-big-text mt-4">
              About <b>{profile.username}</b>
            </h1>

            <HorizontalHR />

            <div className="flex size-50 items-center justify-center">
              <div>
                <img
                  src={profile.avatarUrl ?? default_pp}
                  alt="User avatar"
                  className="size-full min-h-25 min-w-25"
                />
              </div>
            </div>

            <HorizontalHR />

            <dl className="big-text">
              <div>
                <dt>Name:</dt>
                <dd>{profile.name ?? profile.username}</dd>
              </div>

              {profile.birthDate && (
                <div>
                  <dt>Date of birth:</dt>
                  <dd>
                    <time dateTime={profile.birthDate}>
                      {new Date(
                        `${profile.birthDate}T00:00:00`,
                      ).toLocaleDateString()}
                    </time>
                  </dd>
                </div>
              )}

              {profile.gender && (
                <div>
                  <dt>Gender:</dt>
                  <dd>{profile.gender}</dd>
                </div>
              )}
            </dl>

            <HorizontalHR />

            <div className="w-full px-8 pb-4">
              <RichContent
                html={customization?.descriptionHtml ?? ''}
                customCss={customization?.customCss ?? ''}
              />

              {hasMoreInfo && (
                <div className="mt-6 w-full">
                  <button
                    type="button"
                    className="flex w-full items-center justify-between"
                    aria-expanded={moreInfoExpanded}
                    onClick={() => setMoreInfoExpanded((expanded) => !expanded)}
                  >
                    <span className="text-lg font-semibold">
                      More info{' '}
                      <span className="text-sm opacity-60">
                        Click here for more info
                      </span>
                    </span>
                    <span aria-hidden="true">
                      {moreInfoExpanded ? '−' : '+'}
                    </span>
                  </button>

                  {moreInfoExpanded && (
                    <div className="mt-4 space-y-4">
                      {moreInfoGroups.map((group) => (
                        <div key={group.label}>
                          <h2 className="font-semibold">{group.label}</h2>
                          <ul className="list-inside list-disc">
                            {group.values
                              .filter((value) => value.trim().length > 0)
                              .map((value, index) => (
                                <li key={`${group.label}-${index}`}>{value}</li>
                              ))}
                          </ul>
                        </div>
                      ))}

                      {moreInfoCustomFields.map((field, index) => (
                        <div key={`${field.label}-${index}`}>
                          <h2 className="font-semibold">{field.label}</h2>
                          <p>{field.value}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      )

    case 'comments':
      return (
        <div className="ca-profile-widget ca-widget--comments bg-bg mb-6">
          <ProfileComments profile={profile} />
        </div>
      )

    case 'friends':
    case 'watchers': {
      const isFriends = widget.type === 'friends'
      const users = isFriends ? friends : watchers
      const isLoading = isFriends ? friendsLoading : watchersLoading
      const hasMore = isFriends ? friendsHasMore : watchersHasMore
      const isMoreLoading = isFriends ? friendsMoreLoading : watchersMoreLoading
      const onLoadMore = isFriends ? onLoadMoreFriends : onLoadMoreWatchers
      const title = isFriends ? 'Friends' : 'Watchers'

      return (
        <section
          className={`ca-profile-widget ca-widget--${widget.type} bg-bg mb-6`}
        >
          <div className="bg-background-blend">
            <h2 className="mb-4 p-4 pb-0 text-xl font-bold">{title}</h2>

            <HorizontalHR />

            {isLoading && users.length === 0 ? (
              <p className="p-4 text-sm opacity-60">
                Loading {title.toLowerCase()}...
              </p>
            ) : users.length === 0 ? (
              <p className="p-4 text-sm opacity-60">
                {isFriends ? 'No friends yet.' : 'No watchers yet.'}
              </p>
            ) : (
              <div className="flex flex-col">
                {users.map((listedUser) => (
                  <Link
                    key={listedUser.id}
                    to={`/profile/${listedUser.username}`}
                    className="flex items-center gap-3 p-3 transition-colors hover:bg-current/5"
                  >
                    <img
                      src={listedUser.avatarUrl ?? undefined}
                      className="size-12 object-cover"
                    />

                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {listedUser.name ?? listedUser.username}
                      </p>
                      <p className="truncate text-sm opacity-60">
                        {listedUser.username}
                      </p>
                    </div>
                  </Link>
                ))}

                {hasMore && (
                  <div className="p-3 text-center">
                    <button
                      type="button"
                      onClick={onLoadMore}
                      disabled={isMoreLoading}
                      className="rounded px-4 py-2 text-sm hover:bg-current/5 disabled:opacity-50"
                    >
                      {isMoreLoading ? 'Loading...' : 'Show more'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )
    }

    case 'featured': {
      const title = widget.config?.title ?? ''

      return (
        <section className="ca-profile-widget ca-widget--featured bg-bg mb-6 w-200 self-center">
          <div className="bg-background-blend h-200">
            {canEditWidgets && (
              <div className="mb-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => onEditSpotlight(widget.id)}
                  className="bg-background-blend"
                  title="Edit Spotlight"
                  aria-label="Edit Spotlight"
                >
                  <img src={editIcon} />
                </button>
              </div>
            )}

            <div className="flex flex-col items-center">
              {title.trim() && (
                <h2 className="big-text font-semibold">{title}</h2>
              )}

              <HorizontalHR />
            </div>

            <SpotlightCarousel
              posts={(widget.config?.postIds ?? [])
                .map((id) => spotlightPosts.find((post) => post.id === id))
                .filter((post): post is Post => post !== undefined)}
            />
          </div>
        </section>
      )
    }

    case 'links': {
      const links = widget.config?.links ?? []

      return (
        <section className="ca-profile-widget ca-widget--links bg-bg mb-6">
          <div className="bg-background-blend p-4">
            {canEditWidgets && (
              <div className="mb-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => setIsEditingLinks((current) => !current)}
                  className={isEditingLinks ? 'cancel' : 'bg-background-blend'}
                  title={isEditingLinks ? 'Close Links editor' : 'Edit Links'}
                  aria-label={
                    isEditingLinks ? 'Close Links editor' : 'Edit Links'
                  }
                >
                  {isEditingLinks ? 'Close' : <img src={editIcon} />}
                </button>
              </div>
            )}

            {!isEditingLinks && widget.config?.title?.trim() && (
              <>
                <h2 className="extra-big-text text-center font-semibold">
                  {widget.config.title}
                </h2>
                <HorizontalHR />
              </>
            )}

            {canEditWidgets && isEditingLinks ? (
              <LinksWidgetEditor
                widgetId={widget.id}
                title={widget.config?.title ?? ''}
                links={links}
                buttonWidth={widget.config?.buttonWidth}
                buttonHeight={widget.config?.buttonHeight}
                onSave={(
                  widgetId,
                  title,
                  updatedLinks,
                  updatedButtonWidth,
                  updatedButtonHeight,
                ) =>
                  onUpdateWidgetConfig(widgetId, {
                    title,
                    links: updatedLinks,
                    buttonWidth: updatedButtonWidth,
                    buttonHeight: updatedButtonHeight,
                  })
                }
                onClose={() => setIsEditingLinks(false)}
              />
            ) : links.length === 0 ? (
              <p className="text-sm opacity-60">No links added yet.</p>
            ) : (
              <div className="flex max-h-240 flex-col items-center gap-3 overflow-y-scroll">
                {links.map((link) => (
                  <a
                    key={link.id}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(event) => handleProfileLinkClick(event, link.url)}
                    style={{
                      width: `${widget.config?.buttonWidth ?? 180}px`,
                      height: `${widget.config?.buttonHeight ?? 48}px`,
                    }}
                    className="flex items-center justify-center gap-2 overflow-hidden transition-colors hover:bg-current/5"
                  >
                    {link.type === 'image' ? (
                      <img
                        src={
                          link.imageSource === 'external'
                            ? link.imageUrl
                            : (link.resolvedImageUrl ?? undefined)
                        }
                        alt={link.label}
                        className="h-5/2"
                        loading="lazy"
                      />
                    ) : (
                      <>
                        <span
                          aria-hidden="true"
                          style={{ color: link.color || undefined }}
                        >
                          <ProfileIcon name={link.icon ?? 'globe'} size={33} />
                        </span>
                        <span className="big-text">{link.label}</span>
                      </>
                    )}
                  </a>
                ))}
              </div>
            )}
          </div>
        </section>
      )
    }

    case 'customText':
      return (
        <section className="ca-profile-widget ca-widget--custom-text mb-6">
          {canEditWidgets && (
            <div className="bg-bg flex justify-end">
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="bg-background-blend"
                title="Edit Custom Text"
                aria-label="Edit Custom Text"
              >
                <img src={editIcon} />
              </button>
            </div>
          )}

          <RichContent
            html={widget.config?.content ?? ''}
            customCss={customization?.customCss ?? ''}
          />

          {canEditWidgets && isEditing && (
            <WidgetEditorModal
              widgetId={widget.id}
              initialContent={widget.config?.content ?? ''}
              saving={savingWidgetConfig}
              error={widgetConfigError}
              onSave={(widgetId, content) =>
                onUpdateWidgetConfig(widgetId, { content })
              }
              onClose={() => setIsEditing(false)}
            />
          )}
        </section>
      )

    default:
      return (
        <section className="mb-6 rounded border border-current/10 p-4">
          <h2 className="font-bold capitalize">{widget.type}</h2>
          <p className="mt-2 text-sm opacity-50">
            This widget has not been implemented yet.
          </p>
        </section>
      )
  }
}
