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

  const thumbnailMedia = post.thumbnailMediaId
    ? await db.orm.public.Media.where({
        id: post.thumbnailMediaId,
        userId: ownerId,
        status: 'READY',
      })
        .select('id', 'width', 'height')
        .first()
    : null

  let thumbnail = null

  if (thumbnailMedia) {
    const variants = await db.orm.public.MediaVariant.where({
      mediaId: thumbnailMedia.id,
    })
      .orderBy((variant) => variant.width.asc())
      .select('id', 'width', 'height', 'format')
      .all()

    thumbnail = {
      id: thumbnailMedia.id,
      width: thumbnailMedia.width,
      height: thumbnailMedia.height,
      originalUrl: `/api/references/journal/${token}/media/${thumbnailMedia.id}`,
      variants: variants.map((variant) => ({
        width: variant.width,
        height: variant.height,
        format: variant.format,
        url: `/api/references/journal/${token}/variants/${variant.id}`,
      })),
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
