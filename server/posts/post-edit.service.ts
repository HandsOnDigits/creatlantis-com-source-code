import { db } from '../../src/prisma/db'
import { mainQueryPool } from '../db/main-query.pool'
import { reconcileMediaPublication } from '../storage/media-publication.service'
import { notifyPostMentions } from '../notifications/post-mentions.service'
import { normalizeTags } from './posts.helpers'
import {
  InvalidPostCategoryError,
  InvalidPostFolderError,
  InvalidPostThumbnailError,
  PostAlreadyInFolderError,
  type UpdatePostInput,
} from './posts.schemas'

const POST_CONTENT_LOCK_KEY = 124657902

export async function updatePost(
  postId: number,
  userId: number,
  data: UpdatePostInput,
) {
  const lockClient = await mainQueryPool.connect()
  let advisoryLockAcquired = false
  let destroyLockClient = false
  const mediaIdsToReconcile = new Set<string>()

  try {
    await lockClient.query('SELECT pg_advisory_lock($1, $2)', [
      POST_CONTENT_LOCK_KEY,
      userId,
    ])
    advisoryLockAcquired = true

    let previousTitle = ''
    let previousContent: string | null = null

    const updatedPost = await db.transaction(async (tx) => {
      const existingPost = await tx.orm.public.Post.where({
        id: postId,
        authorId: userId,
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
          'folderId',
          'thumbnailMediaId',
          'thumbnailReferenceId',
          'showTitleOnThumbnail',
        )
        .first()

      if (!existingPost) {
        return null
      }

      previousTitle = existingPost.title
      previousContent = existingPost.content

      const finalContentWarningEnabled =
        data.contentWarningEnabled ?? existingPost.contentWarningEnabled

      const finalContentWarningText =
        data.contentWarningText !== undefined
          ? data.contentWarningText
          : existingPost.contentWarningText

      if (finalContentWarningEnabled && !finalContentWarningText?.trim()) {
        throw new Error(
          'A warning text is required when the content warning is enabled.',
        )
      }

      if (
        data.folderId !== undefined &&
        data.folderId === existingPost.folderId &&
        Object.keys(data).every((key) => key === 'folderId')
      ) {
        throw new PostAlreadyInFolderError()
      }

      // Resolve the final thumbnail selection.
      // A non-null media ID selects media and clears the reference.
      // A non-null reference ID selects a reference and clears media.
      // Explicit null without another selection clears the thumbnail.
      // Omitting both fields preserves the current thumbnail.
      const hasThumbnailMediaUpdate = data.thumbnailMediaId !== undefined
      const hasThumbnailReferenceUpdate =
        data.thumbnailReferenceId !== undefined

      if (data.thumbnailMediaId != null && data.thumbnailReferenceId != null) {
        throw new InvalidPostThumbnailError()
      }

      let finalThumbnailMediaId = existingPost.thumbnailMediaId
      let finalThumbnailReferenceId = existingPost.thumbnailReferenceId

      if (data.thumbnailMediaId != null) {
        finalThumbnailMediaId = data.thumbnailMediaId
        finalThumbnailReferenceId = null
      } else if (data.thumbnailReferenceId != null) {
        finalThumbnailMediaId = null
        finalThumbnailReferenceId = data.thumbnailReferenceId
      } else if (hasThumbnailMediaUpdate || hasThumbnailReferenceUpdate) {
        finalThumbnailMediaId = null
        finalThumbnailReferenceId = null
      }

      // Validate a selected media thumbnail.
      if (data.thumbnailMediaId != null) {
        if (existingPost.type !== 'JOURNAL') {
          throw new InvalidPostThumbnailError()
        }

        const thumbnail = await tx.orm.public.Media.where({
          id: data.thumbnailMediaId,
          userId,
          status: 'READY',
        })
          .select('id')
          .first()

        if (!thumbnail) {
          throw new InvalidPostThumbnailError()
        }
      }

      // Validate a selected reference thumbnail.
      let newThumbnailReferenceMediaId: string | null = null

      if (data.thumbnailReferenceId != null) {
        if (existingPost.type !== 'JOURNAL') {
          throw new InvalidPostThumbnailError()
        }

        const reference = await tx.orm.public.MediaReference.where({
          id: data.thumbnailReferenceId,
          ownerId: userId,
          expiresAt: null,
          revokedAt: null,
        })
          .select('id', 'mediaId', 'variantId')
          .first()

        if (!reference || !reference.variantId) {
          throw new InvalidPostThumbnailError()
        }

        const media = await tx.orm.public.Media.where({
          id: reference.mediaId,
          userId,
          status: 'READY',
        })
          .select('id')
          .first()

        if (!media) {
          throw new InvalidPostThumbnailError()
        }

        const variant = await tx.orm.public.MediaVariant.where({
          id: reference.variantId,
          mediaId: reference.mediaId,
        })
          .select('id', 'publicObjectKey')
          .first()

        if (!variant?.publicObjectKey) {
          throw new InvalidPostThumbnailError()
        }

        newThumbnailReferenceMediaId = reference.mediaId
      }

      // The title overlay requires a journal thumbnail.
      if (data.showTitleOnThumbnail === true) {
        if (
          existingPost.type !== 'JOURNAL' ||
          (!finalThumbnailMediaId && !finalThumbnailReferenceId)
        ) {
          throw new InvalidPostThumbnailError()
        }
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

      for (const item of postMedia) {
        mediaIdsToReconcile.add(item.mediaId)
      }

      // Reconcile old and new media-backed thumbnails.
      if (existingPost.thumbnailMediaId) {
        mediaIdsToReconcile.add(existingPost.thumbnailMediaId)
      }

      if (finalThumbnailMediaId) {
        mediaIdsToReconcile.add(finalThumbnailMediaId)
      }

      // Reconcile media associated with the previous reference thumbnail.
      if (existingPost.thumbnailReferenceId) {
        const previousReference = await tx.orm.public.MediaReference.where({
          id: existingPost.thumbnailReferenceId,
        })
          .select('mediaId')
          .first()

        if (previousReference) {
          mediaIdsToReconcile.add(previousReference.mediaId)
        }
      }

      // Reconcile media associated with the new reference thumbnail.
      if (newThumbnailReferenceMediaId) {
        mediaIdsToReconcile.add(newThumbnailReferenceMediaId)
      }

      // Update only explicitly supplied scalar fields.
      const postUpdate: {
        title?: string
        content?: string | null
        contentWarningEnabled?: boolean
        contentWarningText?: string | null
        contentBlurEnabled?: boolean
        triggerWarningCategories?: UpdatePostInput['triggerWarningCategories']
        folderId?: string | null
        thumbnailMediaId?: string | null
        thumbnailReferenceId?: string | null
        showTitleOnThumbnail?: boolean
      } = {}

      if (data.title !== undefined) {
        postUpdate.title = data.title
      }

      if (data.content !== undefined) {
        postUpdate.content = data.content
      }

      if (data.contentWarningEnabled !== undefined) {
        postUpdate.contentWarningEnabled = data.contentWarningEnabled
      }

      if (data.contentWarningText !== undefined) {
        postUpdate.contentWarningText = data.contentWarningText
      }

      if (data.contentBlurEnabled !== undefined) {
        postUpdate.contentBlurEnabled = data.contentBlurEnabled
      }

      if (data.triggerWarningCategories !== undefined) {
        postUpdate.triggerWarningCategories = data.triggerWarningCategories
      }

      if (data.folderId !== undefined) {
        postUpdate.folderId = data.folderId
      }

      // Update both thumbnail columns together to keep them mutually exclusive.
      if (hasThumbnailMediaUpdate || hasThumbnailReferenceUpdate) {
        postUpdate.thumbnailMediaId = finalThumbnailMediaId
        postUpdate.thumbnailReferenceId = finalThumbnailReferenceId
      }

      if (data.showTitleOnThumbnail !== undefined) {
        postUpdate.showTitleOnThumbnail = data.showTitleOnThumbnail
      }

      // Clearing the thumbnail also clears its title overlay.
      if (
        (hasThumbnailMediaUpdate || hasThumbnailReferenceUpdate) &&
        !finalThumbnailMediaId &&
        !finalThumbnailReferenceId
      ) {
        postUpdate.showTitleOnThumbnail = false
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
          'folderId',
          'thumbnailMediaId',
          'thumbnailReferenceId',
          'showTitleOnThumbnail',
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
      return null
    }

    void notifyPostMentions({
      postPublicId: updatedPost.publicId,
      postTitle: updatedPost.title,
      content: updatedPost.content,
      actorId: userId,
      previousTitle,
      previousContent,
    }).catch((error) => {
      console.error('Failed to notify post mentions:', error)
    })

    // Release the content lock before acquiring the publication lock.
    // Both locks use the same per-user advisory lock.
    const unlockResult = await lockClient.query<{ unlocked: boolean }>(
      'SELECT pg_advisory_unlock($1, $2) AS unlocked',
      [POST_CONTENT_LOCK_KEY, userId],
    )

    advisoryLockAcquired = false

    if (!unlockResult.rows[0]?.unlocked) {
      destroyLockClient = true
      throw new Error('Failed to release post edit lock before reconciliation.')
    }

    // Synchronize public storage after the database transaction commits.
    for (const mediaId of mediaIdsToReconcile) {
      try {
        await reconcileMediaPublication(db, mediaId)
      } catch (publicationError) {
        console.error(
          `Failed to reconcile publication for media ${mediaId}:`,
          publicationError,
        )
      }
    }

    return updatedPost
  } finally {
    if (advisoryLockAcquired) {
      try {
        const result = await lockClient.query<{ unlocked: boolean }>(
          'SELECT pg_advisory_unlock($1, $2) AS unlocked',
          [POST_CONTENT_LOCK_KEY, userId],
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
}
