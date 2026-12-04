import { Router } from 'express'

import { db } from '../../../../src/prisma/db'
import { mainQueryPool } from '../../../db/main-query.pool'
import { requireAuth } from '../../../auth/auth.middleware'
import { publishLiveEvent } from '../../../live/live.service'
import { normalizeTags } from '../../posts.helpers'
import { createPostSchema } from '../../posts.schemas'

const router = Router()

router.post('/', requireAuth, async (req, res) => {
  const parsed = createPostSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid post data',
      details: parsed.error.flatten(),
    })
  }

  const { type, title, content, mediaIds, categoryIds, tags, folderId } =
    parsed.data
  const uniqueTags = normalizeTags(tags)
  const userId = req.auth!.userId

  const lockClient = await mainQueryPool.connect()
  let lockTransactionStarted = false

  try {
    await lockClient.query('BEGIN')
    lockTransactionStarted = true

    await lockClient.query('SELECT pg_advisory_xact_lock($1, $2)', [
      124657902,
      userId,
    ])

    const post = await db.transaction(async (tx) => {
      // Validate that the selected folder belongs to the user.
      if (folderId) {
        const folder = await tx.orm.public.Folder.where({
          id: folderId,
          ownerId: userId,
        })
          .select('id')
          .first()

        if (!folder) {
          return null
        }
      }

      // Validate that every media file belongs to the user and is READY.
      for (const mediaId of mediaIds) {
        const media = await tx.orm.public.Media.where({
          id: mediaId,
          userId,
          status: 'READY',
        })
          .select('id')
          .first()

        if (!media) {
          return null
        }
      }

      // Validate that every category exists.
      for (const categoryId of categoryIds) {
        const category = await tx.orm.public.Category.where({ id: categoryId })
          .select('id')
          .first()

        if (!category) {
          return null
        }
      }

      // Create the post.
      const createdPost = await tx.orm.public.Post.create({
        type,
        title,
        content: content ?? null,
        authorId: userId,
        folderId: folderId ?? null,
        publicationStatus: 'PENDING_APPROVAL',
      })

      if (uniqueTags.length > 0) {
        await tx.orm.public.Tag.createAll(
          uniqueTags.map((name) => ({
            name,
            normalizedName: name,
          })),
          { onConflict: 'skip' },
        )
      }

      for (const normalizedName of uniqueTags) {
        const tag = await tx.orm.public.Tag.where({ normalizedName })
          .select('id')
          .first()

        if (!tag) {
          throw new Error(`Failed to retrieve tag: ${normalizedName}`)
        }

        await tx.orm.public.PostTag.create({
          postId: createdPost.id,
          tagId: tag.id,
        })
      }

      // Attach categories in the supplied order.
      for (const [position, categoryId] of categoryIds.entries()) {
        await tx.orm.public.CategoryPost.create({
          postId: createdPost.id,
          categoryId,
          position,
        })
      }

      // Keep attached media in the same folder as the post.
      for (const mediaId of mediaIds) {
        await tx.orm.public.Media.where({
          id: mediaId,
          userId,
        }).update({
          folderId: folderId ?? null,
        })
      }

      // Attach media in the supplied order.
      for (const [position, mediaId] of mediaIds.entries()) {
        await tx.orm.public.PostMedia.create({
          postId: createdPost.id,
          mediaId,
          position,
        })
      }

      const postTags = await tx.orm.public.PostTag.where({
        postId: createdPost.id,
      }).all()

      const tags = await Promise.all(
        postTags.map(async (postTag) => {
          const tag = await tx.orm.public.Tag.where({ id: postTag.tagId })
            .select('id', 'name')
            .first()

          return tag
        }),
      )

      return {
        ...createdPost,
        tags: tags.filter((tag) => tag !== null),
      }
    })

    await lockClient.query('COMMIT')
    lockTransactionStarted = false

    if (!post) {
      return res.status(400).json({
        error: 'One or more media files or categories are unavailable.',
      })
    }

    publishLiveEvent(
      'post.created',
      {
        postId: post.id,
        publicationStatus: post.publicationStatus,
      },
      { userIds: [userId] },
    )

    return res.status(201).json({
      data: post,
    })
  } catch (error) {
    if (lockTransactionStarted) {
      await lockClient.query('ROLLBACK').catch(() => undefined)
    }

    console.error('Failed to create post:', error)
    return res.status(500).json({ error: 'Failed to create post.' })
  } finally {
    lockClient.release()
  }
})

// Get post with its processed images

export default router
