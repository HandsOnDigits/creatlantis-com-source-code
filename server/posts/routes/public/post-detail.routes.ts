import { Router } from 'express'

import { db } from '../../../../src/prisma/db'
import { mainQueryPool } from '../../../db/main-query.pool'
import { getMediaVariantUrl, getPublicObjectUrl } from '../../../storage/b2.client'
import { isPostPubliclyEligible } from '../../../storage/content-visibility.service'
import { renderContent } from '../../../utils/rendering'
import { parsePostId } from '../../posts.helpers'

const router = Router()

router.get('/:id', async (req, res) => {
  const id = parsePostId(req.params.id)

  if (id === null) {
    return res.status(400).json({ error: 'Invalid post ID' })
  }

  const post = await db.orm.public.Post.where({
    id,
    publicationStatus: 'APPROVED',
  })
    .select('id', 'type', 'title', 'content', 'createdAt', 'authorId')
    .first()

  if (!post) {
    return res.status(404).json({ error: 'Post not found' })
  }

  if (!(await isPostPubliclyEligible(db, id))) {
    return res.status(404).json({ error: 'Post not found' })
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

  const postMedia = await db.orm.public.PostMedia.where({ postId: id })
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

  return res.json({
    data: {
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
    },
  })
})

// Get a user's approved image posts for their profile gallery


export default router
