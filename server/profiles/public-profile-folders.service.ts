import { db } from '../../src/prisma/db'
import { mainQueryPool } from '../db/main-query.pool'
import { getMediaVariantUrl, getPublicObjectUrl } from '../storage/b2.client'
import {
  isMediaPubliclyEligible,
  isPostPubliclyEligible,
} from '../storage/content-visibility.service'

import { renderContent } from '../utils/rendering'

export async function getPublicMediaImage(mediaId: string) {
  const image = await db.orm.public.Media.where({
    id: mediaId,
    status: 'READY',
  })
    .select('id', 'width', 'height', 'publicOriginalKey')
    .first()

  if (!image || !(await isMediaPubliclyEligible(db, image.id))) {
    return null
  }

  const variants = await db.orm.public.MediaVariant.where({
    mediaId: image.id,
  })
    .orderBy((variant) => variant.width.asc())
    .select('width', 'height', 'format', 'publicObjectKey')
    .all()

  return {
    id: image.id,
    width: image.width,
    height: image.height,
    originalUrl: image.publicOriginalKey
      ? getPublicObjectUrl(image.publicOriginalKey)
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
}

export async function getPublicFolderThumbnail(
  thumbnailMediaId: string | null,
  thumbnailReferenceId: string | null,
  thumbnailPostId: number | null,
  folderId: string,
  ownerId: number,
) {
  // Prefer the explicitly selected post itself.
  if (thumbnailPostId !== null) {
    const post = await db.orm.public.Post.where({
      id: thumbnailPostId,
      authorId: ownerId,
      publicationStatus: 'APPROVED',
    })
      .select(
        'id',
        'type',
        'content',
        'contentWarningEnabled',
        'contentWarningText',
        'contentBlurEnabled',
        'triggerWarningCategories',
      )
      .first()

    if (!post || !(await isPostPubliclyEligible(db, post.id))) {
      return null
    }

    const warningSettings = {
      contentWarningEnabled: post.contentWarningEnabled,
      contentWarningText: post.contentWarningText,
      contentBlurEnabled: post.contentBlurEnabled,
      triggerWarningCategories: post.triggerWarningCategories,
    }

    if (post.type === 'JOURNAL') {
      return {
        contentHtml: post.content
          ? renderContent(post.content, { context: 'post' })
          : '',
        ...warningSettings,
      }
    }

    if (post.type === 'IMAGE') {
      const postMedia = await db.orm.public.PostMedia.where({
        postId: post.id,
      })
        .orderBy((media) => media.position.asc())
        .first()

      if (!postMedia) return null

      const image = await getPublicMediaImage(postMedia.mediaId)

      return image
        ? {
            ...image,
            ...warningSettings,
          }
        : null
    }

    return null
  }

  // Prefer the explicitly selected media thumbnail.
  if (thumbnailMediaId) {
    const selectedImage = await getPublicMediaImage(thumbnailMediaId)

    if (selectedImage) return selectedImage

    // A private image is only available publicly through an active,
    // explicitly assigned reference.
    if (thumbnailReferenceId) {
      const reference = await db.orm.public.MediaReference.where({
        id: thumbnailReferenceId,
        ownerId,
        mediaId: thumbnailMediaId,
        revokedAt: null,
      })
        .select('id', 'mediaId', 'variantId', 'expiresAt')
        .first()

      if (
        reference &&
        (reference.expiresAt === null ||
          new Date(reference.expiresAt).getTime() > Date.now())
      ) {
        const [media, variant] = await Promise.all([
          db.orm.public.Media.where({
            id: thumbnailMediaId,
            userId: ownerId,
            status: 'READY',
          })
            .select('id', 'width', 'height')
            .first(),

          db.orm.public.MediaVariant.where({
            id: reference.variantId,
            mediaId: thumbnailMediaId,
            format: 'WEBP',
          })
            .select('width', 'height')
            .first(),
        ])

        if (media && variant) {
          return {
            id: media.id,
            width: media.width,
            height: media.height,
            originalUrl: null,
            variants: [
              {
                width: variant.width,
                height: variant.height,
                format: 'WEBP',
                url: `${process.env['API_PUBLIC_URL']?.replace(/\/+$/, '')}/api/profiles/folders/${folderId}/thumbnail`,
              },
            ],
          }
        }
      }
    }
  }

  // Otherwise, find the newest publicly eligible post image in this folder.
  const candidates = await mainQueryPool.query<{
    postId: number
    mediaId: string
    contentWarningEnabled: boolean
    contentWarningText: string | null
    contentBlurEnabled: boolean
    triggerWarningCategories: string[]
  }>(
    `
      SELECT
        p."id" AS "postId",
        pm."mediaId",
        p."contentWarningEnabled",
        p."contentWarningText",
        p."contentBlurEnabled",
        p."triggerWarningCategories"
      FROM public."Post" p
      INNER JOIN public."PostMedia" pm
        ON pm."postId" = p."id"
      WHERE p."authorId" = $1
        AND p."folderId" = $2
        AND p."publicationStatus" = 'APPROVED'
      ORDER BY
        p."createdAt" DESC,
        p."id" DESC,
        pm."position" ASC
    `,
    [ownerId, folderId],
  )

  for (const candidate of candidates.rows) {
    if (!(await isPostPubliclyEligible(db, candidate.postId))) {
      continue
    }

    const image = await getPublicMediaImage(candidate.mediaId)

    if (image) {
      return {
        ...image,
        contentWarningEnabled: candidate.contentWarningEnabled,
        contentWarningText: candidate.contentWarningText,
        contentBlurEnabled: candidate.contentBlurEnabled,
        triggerWarningCategories: candidate.triggerWarningCategories,
      }
    }
  }

  return null
}
