import { db } from '../../src/prisma/db'
import { isJournalReferenceEligible } from '../storage/content-visibility.service'
import { renderContent } from '../utils/rendering'

export async function getJournalReferenceDetail(
  postId: number,
  ownerId: number,
  token: string,
) {
  if (!(await isJournalReferenceEligible(db, postId, ownerId))) {
    return null
  }

  const post = await db.orm.public.Post.where({
    id: postId,
    authorId: ownerId,
    type: 'JOURNAL',
    publicationStatus: 'APPROVED',
  })
    .select(
      'id',
      'publicId',
      'type',
      'title',
      'content',
      'createdAt',
      'authorId',
      'thumbnailMediaId',
      'thumbnailReferenceId',
      'showTitleOnThumbnail',
      'contentWarningEnabled',
      'contentWarningText',
      'contentBlurEnabled',
      'triggerWarningCategories',
    )
    .first()

  if (!post) return null

  const postTags = await db.orm.public.PostTag.where({
    postId: post.id,
  }).all()

  const tags = await Promise.all(
    postTags.map(async (postTag) =>
      db.orm.public.Tag.where({ id: postTag.tagId })
        .select('id', 'name')
        .first(),
    ),
  )

  const author = await db.orm.public.User.where({ id: ownerId })
    .select('id', 'username', 'name', 'nameIsPublic')
    .first()

  const avatar = author
    ? await db.orm.public.UserAvatar.where({
        userId: author.id,
      })
        .select('publicObjectKey')
        .first()
    : null

  const postMedia = await db.orm.public.PostMedia.where({
    postId: post.id,
  })
    .orderBy((media) => media.position.asc())
    .all()

  const images = await Promise.all(
    postMedia.map(async (item) => {
      const media = await db.orm.public.Media.where({
        id: item.mediaId,
        userId: ownerId,
        status: 'READY',
      })
        .select('id', 'width', 'height')
        .first()

      if (!media) return null

      const variants = await db.orm.public.MediaVariant.where({
        mediaId: media.id,
      })
        .orderBy((variant) => variant.width.asc())
        .select('id', 'width', 'height', 'format')
        .all()

      return {
        id: media.id,
        width: media.width,
        height: media.height,
        originalUrl: `/api/references/journal/${token}/media/${media.id}`,
        variants: variants.map((variant) => ({
          width: variant.width,
          height: variant.height,
          format: variant.format,
          url: `/api/references/journal/${token}/variants/${variant.id}`,
        })),
      }
    }),
  )

  let thumbnail = null

  if (post.thumbnailMediaId) {
    const media = await db.orm.public.Media.where({
      id: post.thumbnailMediaId,
      userId: ownerId,
      status: 'READY',
    })
      .select('id', 'width', 'height')
      .first()

    if (media) {
      const variants = await db.orm.public.MediaVariant.where({
        mediaId: media.id,
      })
        .orderBy((variant) => variant.width.asc())
        .select('id', 'width', 'height', 'format')
        .all()

      thumbnail = {
        id: media.id,
        width: media.width,
        height: media.height,
        originalUrl: `/api/references/journal/${token}/media/${media.id}`,
        variants: variants.map((variant) => ({
          width: variant.width,
          height: variant.height,
          format: variant.format,
          url: `/api/references/journal/${token}/variants/${variant.id}`,
        })),
      }
    }
  } else if (post.thumbnailReferenceId) {
    const reference = await db.orm.public.MediaReference.where({
      id: post.thumbnailReferenceId,
      ownerId,
      expiresAt: null,
      revokedAt: null,
    })
      .select('id', 'mediaId', 'variantId')
      .first()

    if (reference?.variantId) {
      const media = await db.orm.public.Media.where({
        id: reference.mediaId,
        userId: ownerId,
        status: 'READY',
      })
        .select('id', 'width', 'height')
        .first()

      const variant = await db.orm.public.MediaVariant.where({
        id: reference.variantId,
        mediaId: reference.mediaId,
      })
        .select('id', 'width', 'height', 'format', 'publicObjectKey')
        .first()

      if (media && variant?.publicObjectKey) {
        thumbnail = {
          id: media.id,
          width: variant.width,
          height: variant.height,
          originalUrl: null,
          variants: [
            {
              width: variant.width,
              height: variant.height,
              format: variant.format,
              url: `/api/references/journal/${token}/variants/${variant.id}`,
            },
          ],
        }
      }
    }
  }

  return {
    ...post,
    contentHtml: post.content
      ? renderContent(post.content, { context: 'post' })
      : '',
    tags: tags.filter((tag) => tag !== null),
    author: author
      ? {
          id: author.id,
          username: author.username,
          name: author.nameIsPublic ? author.name : null,
          avatarUrl: avatar?.publicObjectKey
            ? `/api/references/journal/${token}/avatar`
            : null,
        }
      : null,
    images: images.filter((image) => image !== null),
    thumbnail,
  }
}
