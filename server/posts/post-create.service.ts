import { db } from '../../src/prisma/db'
import { mainQueryPool } from '../db/main-query.pool'
import { generatePostPublicId, normalizeTags } from './posts.helpers'
import {
  InvalidPostThumbnailError,
  type CreatePostInput,
} from './posts.schemas'

const POST_CONTENT_LOCK_KEY = 124657902

export async function createPost(userId: number, data: CreatePostInput) {
  const {
    type,
    title,
    content,
    contentWarningEnabled,
    contentWarningText,
    contentBlurEnabled,
    triggerWarningCategories,
    mediaIds,
    thumbnailMediaId,
    thumbnailReferenceId,
    showTitleOnThumbnail,
    categoryIds,
    tags,
    folderId,
  } = data

  const uniqueTags = normalizeTags(tags)

  const lockClient = await mainQueryPool.connect()
  let advisoryLockAcquired = false
  let destroyLockClient = false

  try {
    const hasThumbnail =
      Boolean(thumbnailMediaId) || Boolean(thumbnailReferenceId)

    if (showTitleOnThumbnail && (type !== 'JOURNAL' || !hasThumbnail)) {
      throw new InvalidPostThumbnailError()
    }

    await lockClient.query('SELECT pg_advisory_lock($1, $2)', [
      POST_CONTENT_LOCK_KEY,
      userId,
    ])
    advisoryLockAcquired = true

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

      // Validate that every attached media file belongs to the user and is READY.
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

      // Validate the optional journal thumbnail media.
      if (thumbnailMediaId) {
        if (type !== 'JOURNAL' || thumbnailReferenceId) {
          throw new InvalidPostThumbnailError()
        }

        const thumbnail = await tx.orm.public.Media.where({
          id: thumbnailMediaId,
          userId,
          status: 'READY',
        })
          .select('id')
          .first()

        if (!thumbnail) {
          return null
        }
      }

      // Validate the optional journal thumbnail reference.
      if (thumbnailReferenceId) {
        if (type !== 'JOURNAL' || thumbnailMediaId) {
          throw new InvalidPostThumbnailError()
        }

        const reference = await tx.orm.public.MediaReference.where({
          id: thumbnailReferenceId,
          ownerId: userId,
          expiresAt: null,
          revokedAt: null,
        })
          .select('id', 'mediaId', 'variantId')
          .first()

        if (!reference) {
          return null
        }

        const referencedMedia = await tx.orm.public.Media.where({
          id: reference.mediaId,
          userId,
          status: 'READY',
        })
          .select('id')
          .first()

        if (!referencedMedia) {
          return null
        }

        const variant = await tx.orm.public.MediaVariant.where({
          id: reference.variantId,
          mediaId: reference.mediaId,
        })
          .select('id', 'publicObjectKey')
          .first()

        if (!variant?.publicObjectKey) {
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

      const publicId = await generatePostPublicId(async (candidate) => {
        const existing = await tx.orm.public.Post.where({
          publicId: candidate,
        })
          .select('id')
          .first()

        return existing !== null
      })

      // Create the post.
      const createdPost = await tx.orm.public.Post.create({
        publicId,
        type,
        title,
        content: content ?? null,
        contentWarningEnabled,
        contentWarningText: contentWarningText ?? null,
        contentBlurEnabled,
        triggerWarningCategories,
        authorId: userId,
        folderId: folderId ?? null,
        thumbnailMediaId: thumbnailMediaId ?? null,
        thumbnailReferenceId: thumbnailReferenceId ?? null,
        showTitleOnThumbnail: showTitleOnThumbnail ?? false,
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

      const resolvedTags = await Promise.all(
        postTags.map(async (postTag) => {
          const tag = await tx.orm.public.Tag.where({ id: postTag.tagId })
            .select('id', 'name')
            .first()

          return tag
        }),
      )

      return {
        ...createdPost,
        tags: resolvedTags.filter((tag) => tag !== null),
      }
    })

    return post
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
        console.error('Failed to release post creation lock:', error)
        destroyLockClient = true
      }
    }

    lockClient.release(destroyLockClient)
  }
}
