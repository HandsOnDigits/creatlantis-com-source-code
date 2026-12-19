import { db } from '../../src/prisma/db'
import {
  createOriginalDownloadUrl,
  getMediaVariantUrl,
  getPublicObjectUrl,
} from '../storage/b2.client'
import { isMediaPubliclyEligible } from '../storage/content-visibility.service'
import { renderContent } from '../utils/rendering'

interface ThumbnailWarningSettings {
  thumbnailContentWarningEnabled: boolean
  thumbnailContentWarningText: string | null
  thumbnailContentBlurEnabled: boolean
  thumbnailTriggerWarningCategories: readonly string[]
}

const emptyWarningSettings: ThumbnailWarningSettings = {
  thumbnailContentWarningEnabled: false,
  thumbnailContentWarningText: null,
  thumbnailContentBlurEnabled: false,
  thumbnailTriggerWarningCategories: [],
}

async function getOwnerMediaThumbnail(
  mediaId: string,
  ownerId: number,
  warningSettings: ThumbnailWarningSettings,
) {
  const image = await db.orm.public.Media.where({
    id: mediaId,
    userId: ownerId,
    status: 'READY',
  })
    .select('id', 'width', 'height', 'originalKey', 'publicOriginalKey')
    .first()

  if (!image) return null

  const isPublic = await isMediaPubliclyEligible(db, image.id)

  const originalUrl = isPublic
    ? image.publicOriginalKey
      ? getPublicObjectUrl(image.publicOriginalKey)
      : null
    : await createOriginalDownloadUrl(image.originalKey)

  const variants = await db.orm.public.MediaVariant.where({
    mediaId: image.id,
  })
    .orderBy((variant) => variant.width.asc())
    .select('width', 'height', 'format', 'objectKey', 'publicObjectKey')
    .all()

  const variantData = await Promise.all(
    variants.map(async (variant) => {
      if (isPublic) {
        if (!variant.publicObjectKey) return null

        return {
          width: variant.width,
          height: variant.height,
          format: variant.format,
          url: getMediaVariantUrl(variant.publicObjectKey),
        }
      }

      return {
        width: variant.width,
        height: variant.height,
        format: variant.format,
        url: await createOriginalDownloadUrl(variant.objectKey),
      }
    }),
  )

  return {
    id: image.id,
    width: image.width,
    height: image.height,
    isPubliclyEligible: isPublic,
    originalUrl,
    variants: variantData.filter((variant) => variant !== null),
    ...warningSettings,
  }
}

export async function getOwnerFolderThumbnail(
  thumbnailMediaId: string | null,
  thumbnailPostId: number | null,
  ownerId: number,
) {
  let selectedMediaId = thumbnailMediaId
  let warningSettings = emptyWarningSettings
  let thumbnailIsPost = false

  if (thumbnailPostId !== null) {
    const post = await db.orm.public.Post.where({
      id: thumbnailPostId,
      authorId: ownerId,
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

    if (!post) {
      return {
        thumbnail: null,
        thumbnailJournalHtml: null,
        thumbnailIsPost: false,
        ...emptyWarningSettings,
      }
    }

    warningSettings = {
      thumbnailContentWarningEnabled: post.contentWarningEnabled,
      thumbnailContentWarningText: post.contentWarningText,
      thumbnailContentBlurEnabled: post.contentBlurEnabled,
      thumbnailTriggerWarningCategories: post.triggerWarningCategories,
    }

    if (post.type === 'JOURNAL') {
      return {
        thumbnail: null,
        thumbnailJournalHtml: post.content
          ? renderContent(post.content, { context: 'post' })
          : '',
        thumbnailIsPost: true,
        ...warningSettings,
      }
    }

    if (post.type === 'IMAGE') {
      const postMedia = await db.orm.public.PostMedia.where({
        postId: post.id,
      })
        .orderBy((media) => media.position.asc())
        .first()

      selectedMediaId = postMedia?.mediaId ?? null
      thumbnailIsPost = true
    } else {
      selectedMediaId = null
    }
  }

  const thumbnail = selectedMediaId
    ? await getOwnerMediaThumbnail(selectedMediaId, ownerId, warningSettings)
    : null

  return {
    thumbnail,
    thumbnailJournalHtml: null,
    thumbnailIsPost: thumbnail ? thumbnailIsPost : false,
    ...warningSettings,
  }
}
