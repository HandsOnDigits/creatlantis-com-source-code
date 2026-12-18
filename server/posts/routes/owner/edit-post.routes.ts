import { Router } from 'express'

import { db } from '../../../../src/prisma/db'
import { requireAuth } from '../../../auth/auth.middleware'
import { updatePost } from '../../post-edit.service'
import { parsePostId, parsePostPublicId } from '../../posts.helpers'
import {
  updatePostSchema,
  InvalidPostCategoryError,
  InvalidPostFolderError,
  PostAlreadyInFolderError,
} from '../../posts.schemas'

const router = Router()

router.get('/:id/edit', requireAuth, async (req, res) => {
  const publicId = parsePostPublicId(req.params.id)

  if (publicId === null) {
    return res.status(400).json({
      error: 'Invalid post ID.',
    })
  }

  const post = await db.orm.public.Post.where({
    publicId,
    authorId: req.auth!.userId,
  })
    .select(
      'id',
      'publicId',
      'type',
      'title',
      'content',
      'contentWarningEnabled',
      'contentWarningText',
      'contentBlurEnabled',
      'triggerWarningCategories',
      'createdAt',
      'publicationStatus',
      'thumbnailMediaId',
      'showTitleOnThumbnail',
    )
    .first()

  if (!post) {
    return res.status(404).json({
      error: 'Post not found.',
    })
  }

  const postTags = await db.orm.public.PostTag.where({
    postId: post.id,
  }).all()

  const tags = await Promise.all(
    postTags.map(async (association) =>
      db.orm.public.Tag.where({ id: association.tagId })
        .select('id', 'name')
        .first(),
    ),
  )

  const postCategories = await db.orm.public.CategoryPost.where({
    postId: post.id,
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

  if (postId === null) {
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

  const post = await db.orm.public.Post.where({
    id: postId,
    authorId: req.auth!.userId,
  })
    .select('id')
    .first()

  if (!post) {
    return res.status(404).json({
      error: 'Post not found.',
    })
  }

  try {
    const updatedPost = await updatePost(post.id, req.auth!.userId, parsed.data)

    if (!updatedPost) {
      return res.status(404).json({
        error: 'Post not found.',
      })
    }

    return res.json({
      data: updatedPost,
    })
  } catch (error) {
    if (error instanceof PostAlreadyInFolderError) {
      return res.status(409).json({
        error: error.message,
      })
    }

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
  }
})

export default router
