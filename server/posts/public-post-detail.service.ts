import { db } from '../../src/prisma/db'
import { getMediaVariantUrl, getPublicObjectUrl } from '../storage/b2.client'
import { isPostPubliclyEligible } from '../storage/content-visibility.service'
import { renderContent } from '../utils/rendering'

export async function getPublicPostDetail(
  postId: number,
  expectedOwnerId?: number,
  expectedType?: 'JOURNAL',
) {
  const post = await db.orm.public.Post.where({
    id: postId,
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

  if (
    !post ||
    (expectedOwnerId !== undefined && post.authorId !== expectedOwnerId) ||
    (expectedType !== undefined && post.type !== expectedType) ||
    !(await isPostPubliclyEligible(db, post.id))
  ) {
    return null
  }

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

  const author = await db.orm.public.User.where({ id: post.authorId })
    .select('id', 'username', 'name', 'nameIsPublic')
    .first()

  const avatar = author
    ? await db.orm.public.UserAvatar.where({
        userId: author.id,
      })
        .select('publicObjectKey')
        .first()
    : null

  const postMedia = await db.orm.public.PostMedia.where({ postId: post.id })
    .orderBy((media) => media.position.asc())
    .all()

  const images = await Promise.all(
    postMedia.map(async (item) => {
      const media = await db.orm.public.Media.where({
        id: item.mediaId,
        status: 'READY',
      })
        .select('id', 'width', 'height', 'publicOriginalKey')
        .first()

      if (!media) return null

      const variants = await db.orm.public.MediaVariant.where({
        mediaId: media.id,
      })
        .orderBy((variant) => variant.width.asc())
        .select('width', 'height', 'format', 'publicObjectKey')
        .all()

      return {
        id: media.id,
        width: media.width,
        height: media.height,
        originalUrl: media.publicOriginalKey
          ? getPublicObjectUrl(media.publicOriginalKey)
          : null,
        variants: variants
          .filter((variant) => variant.publicObjectKey !== null)
          .map((variant) => ({
            width: variant.width,
            height: variant.height,
            format: variant.format,
            url: getMediaVariantUrl(variant.publicObjectKey!),
          })),
      }
    }),
  )

  const thumbnailMedia = post.thumbnailMediaId
    ? await db.orm.public.Media.where({
        id: post.thumbnailMediaId,
        userId: post.authorId,
        status: 'READY',
      })
        .select('id', 'width', 'height', 'publicOriginalKey')
        .first()
    : null

  let thumbnail = null

  if (thumbnailMedia) {
    const variants = await db.orm.public.MediaVariant.where({
      mediaId: thumbnailMedia.id,
    })
      .orderBy((variant) => variant.width.asc())
      .select('width', 'height', 'format', 'publicObjectKey')
      .all()

    thumbnail = {
      id: thumbnailMedia.id,
      width: thumbnailMedia.width,
      height: thumbnailMedia.height,
      originalUrl: thumbnailMedia.publicOriginalKey
        ? getPublicObjectUrl(thumbnailMedia.publicOriginalKey)
        : null,
      variants: variants
        .filter((variant) => variant.publicObjectKey !== null)
        .map((variant) => ({
          width: variant.width,
          height: variant.height,
          format: variant.format,
          url: getMediaVariantUrl(variant.publicObjectKey!),
        })),
    }
  } else if (post.thumbnailReferenceId) {
    const reference = await db.orm.public.MediaReference.where({
      id: post.thumbnailReferenceId,
      ownerId: post.authorId,
      expiresAt: null,
      revokedAt: null,
    })
      .select('id', 'mediaId', 'variantId')
      .first()

    if (reference?.variantId) {
      const media = await db.orm.public.Media.where({
        id: reference.mediaId,
        userId: post.authorId,
        status: 'READY',
      })
        .select('id', 'width', 'height')
        .first()

      const variant = await db.orm.public.MediaVariant.where({
        id: reference.variantId,
        mediaId: reference.mediaId,
      })
        .select('width', 'height', 'format', 'publicObjectKey')
        .first()

      if (media && variant?.publicObjectKey) {
        thumbnail = {
          id: media.id,
          width: media.width,
          height: media.height,
          originalUrl: null,
          variants: [
            {
              width: variant.width,
              height: variant.height,
              format: variant.format,
              url: getMediaVariantUrl(variant.publicObjectKey),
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
            ? getPublicObjectUrl(avatar.publicObjectKey)
            : null,
        }
      : null,
    images: images.filter((image) => image !== null),
    thumbnail,
  }
}
