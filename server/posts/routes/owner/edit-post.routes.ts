import { Router } from 'express'

import { db } from '../../../../src/prisma/db'
import { mainQueryPool } from '../../../db/main-query.pool'
import { requireAuth } from '../../../auth/auth.middleware'
import { reconcileMediaPublication } from '../../../storage/media-publication.service'
import { normalizeTags, parsePostId } from '../../posts.helpers'
import {
  updatePostSchema,
  InvalidPostCategoryError,
  InvalidPostFolderError,
} from '../../posts.schemas'

const router = Router()

router.get('/:id/edit', requireAuth, async (req, res) => {
  const postId = parsePostId(req.params.id)

  if (!postId) {
    return res.status(400).json({
      error: 'Invalid post ID.',
    })
  }

  const userId = req.auth!.userId

  const post = await db.orm.public.Post.where({
    id: postId,
    authorId: userId,
  })
    .select('id', 'type', 'title', 'content', 'createdAt', 'publicationStatus')
    .first()

  if (!post) {
    return res.status(404).json({
      error: 'Post not found.',
    })
  }

  const postTags = await db.orm.public.PostTag.where({
    postId,
  }).all()

  const tags = await Promise.all(
    postTags.map(async (association) =>
      db.orm.public.Tag.where({ id: association.tagId })
        .select('id', 'name')
        .first(),
    ),
  )

  const postCategories = await db.orm.public.CategoryPost.where({
    postId,
  })
    .orderBy((association) => association.position.asc())
    .all()

  const categories = await Promise.all(
    postCategories.map(async (association) =>
      db.orm.public.Category.where({ id: association.categoryId })
        .select('id', 'name')
        .first(),
    ),
  )

  return res.json({
    data: {
      ...post,
      tags: tags.filter((tag) => tag !== null),
      categories: categories.filter((category) => category !== null),
    },
  })
})

router.patch('/:id', requireAuth, async (req, res) => {
  const postId = parsePostId(req.params.id)

  if (!postId) {
    return res.status(400).json({
      error: 'Invalid post ID.',
    })
  }

  const parsed = updatePostSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid post update.',
      details: parsed.error.flatten(),
    })
  }

  const userId = req.auth!.userId
  const data = parsed.data

  const lockClient = await mainQueryPool.connect()
  let advisoryLockAcquired = false
  let destroyLockClient = false
  let movedMediaIds: string[] = []

  try {
    await lockClient.query('SELECT pg_advisory_lock($1, $2)', [
      124657902,
      userId,
    ])
    advisoryLockAcquired = true

    const updatedPost = await db.transaction(async (tx) => {
      const existingPost = await tx.orm.public.Post.where({
        id: postId,
        authorId: userId,
      })
        .select(
          'id',
          'type',
          'title',
          'content',
          'createdAt',
          'publicationStatus',
          'folderId',
        )
        .first()

      if (!existingPost) {
        return null
      }

      // Validate the destination folder before changing the post.
      if (data.folderId !== undefined && data.folderId !== null) {
        const folder = await tx.orm.public.Folder.where({
          id: data.folderId,
          ownerId: userId,
        })
          .select('id', 'visibility')
          .first()

        if (!folder) {
          throw new InvalidPostFolderError()
        }
      }

      const isMovingPost =
        data.folderId !== undefined && data.folderId !== existingPost.folderId

      const postMedia = isMovingPost
        ? await tx.orm.public.PostMedia.where({ postId }).all()
        : []

      movedMediaIds = postMedia.map((item) => item.mediaId)

      // Update only explicitly supplied scalar fields.
      const postUpdate: {
        title?: string
        content?: string | null
        folderId?: string | null
      } = {}

      if (data.title !== undefined) {
        postUpdate.title = data.title
      }

      if (data.content !== undefined) {
        postUpdate.content = data.content
      }

      if (data.folderId !== undefined) {
        postUpdate.folderId = data.folderId
      }

      if (Object.keys(postUpdate).length > 0) {
        await tx.orm.public.Post.where({
          id: postId,
          authorId: userId,
        }).update(postUpdate)
      }

      // Keep attached media in the same folder as the post.
      if (isMovingPost) {
        for (const item of postMedia) {
          await tx.orm.public.Media.where({
            id: item.mediaId,
            userId,
          }).update({
            folderId: data.folderId ?? null,
          })
        }
      }

      // Replace tags only when tags were supplied.
      if (data.tags !== undefined) {
        const uniqueTags = normalizeTags(data.tags)

        const existingPostTags = await tx.orm.public.PostTag.where({
          postId,
        }).all()

        for (const association of existingPostTags) {
          await tx.orm.public.PostTag.where({
            postId,
            tagId: association.tagId,
          }).delete()
        }

        if (uniqueTags.length > 0) {
          await tx.orm.public.Tag.createAll(
            uniqueTags.map((name) => ({
              name,
              normalizedName: name,
            })),
            { onConflict: 'skip' },
          )

          for (const normalizedName of uniqueTags) {
            const tag = await tx.orm.public.Tag.where({ normalizedName })
              .select('id')
              .first()

            if (!tag) {
              throw new Error(`Failed to resolve tag: ${normalizedName}`)
            }

            await tx.orm.public.PostTag.create({
              postId,
              tagId: tag.id,
            })
          }
        }
      }

      // Replace categories only when categoryIds were supplied.
      if (data.categoryIds !== undefined) {
        const uniqueCategoryIds = [...new Set(data.categoryIds)]

        // Validate every category before changing existing associations.
        for (const categoryId of uniqueCategoryIds) {
          const category = await tx.orm.public.Category.where({
            id: categoryId,
          })
            .select('id')
            .first()

          if (!category) {
            throw new InvalidPostCategoryError(categoryId)
          }
        }

        const existingPostCategories = await tx.orm.public.CategoryPost.where({
          postId,
        }).all()

        for (const association of existingPostCategories) {
          await tx.orm.public.CategoryPost.where({
            postId,
            categoryId: association.categoryId,
          }).delete()
        }

        // Preserve the supplied category order.
        for (const [position, categoryId] of uniqueCategoryIds.entries()) {
          await tx.orm.public.CategoryPost.create({
            postId,
            categoryId,
            position,
          })
        }
      }

      const post = await tx.orm.public.Post.where({
        id: postId,
        authorId: userId,
      })
        .select(
          'id',
          'type',
          'title',
          'content',
          'createdAt',
          'publicationStatus',
          'folderId',
        )
        .first()

      if (!post) {
        throw new Error('Updated post could not be retrieved.')
      }

      const postTags = await tx.orm.public.PostTag.where({ postId }).all()

      const tags = []

      for (const association of postTags) {
        const tag = await tx.orm.public.Tag.where({ id: association.tagId })
          .select('id', 'name')
          .first()

        if (tag) {
          tags.push(tag)
        }
      }

      const postCategories = await tx.orm.public.CategoryPost.where({
        postId,
      })
        .orderBy((association) => association.position.asc())
        .all()

      const categories = []

      for (const association of postCategories) {
        const category = await tx.orm.public.Category.where({
          id: association.categoryId,
        })
          .select('id', 'name')
          .first()

        if (category) {
          categories.push(category)
        }
      }

      return {
        ...post,
        tags,
        categories,
      }
    })

    if (!updatedPost) {
      return res.status(404).json({
        error: 'Post not found.',
      })
    }

    // Release the content lock before acquiring the publication lock.
    // Both locks use the same per-user advisory lock.
    const unlockResult = await lockClient.query<{ unlocked: boolean }>(
      'SELECT pg_advisory_unlock($1, $2) AS unlocked',
      [124657902, userId],
    )

    advisoryLockAcquired = false

    if (!unlockResult.rows[0]?.unlocked) {
      destroyLockClient = true
      throw new Error('Failed to release post edit lock before reconciliation.')
    }

    // Synchronize public storage after the database transaction commits.
    for (const mediaId of movedMediaIds) {
      try {
        await reconcileMediaPublication(db, mediaId)
      } catch (publicationError) {
        console.error(
          `Failed to reconcile publication for media ${mediaId}:`,
          publicationError,
        )
      }
    }

    return res.json({
      data: updatedPost,
    })
  } catch (error) {
    if (error instanceof InvalidPostCategoryError) {
      return res.status(400).json({
        error: 'Invalid category ID.',
        categoryId: error.categoryId,
      })
    }

    if (error instanceof InvalidPostFolderError) {
      return res.status(400).json({
        error: 'Invalid folder ID.',
      })
    }

    console.error('Failed to update post:', error)

    return res.status(500).json({
      error: 'Failed to update post.',
    })
  } finally {
    if (advisoryLockAcquired) {
      try {
        const result = await lockClient.query<{ unlocked: boolean }>(
          'SELECT pg_advisory_unlock($1, $2) AS unlocked',
          [124657902, userId],
        )

        if (!result.rows[0]?.unlocked) {
          destroyLockClient = true
        }
      } catch (error) {
        console.error('Failed to release post edit lock:', error)
        destroyLockClient = true
      }
    }

    lockClient.release(destroyLockClient)
  }
})

export default router
