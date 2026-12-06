import { Router } from 'express'
import { z } from 'zod'
import { db } from '../../src/prisma/db'

import { optionalAuth } from '../auth/auth.middleware'
import { renderContent } from '../utils/rendering'
import { mainQueryPool } from '../db/main-query.pool'
import {
  downloadOriginalBuffer,
  getMediaVariantUrl,
  getPublicObjectUrl,
} from '../storage/b2.client'
import {
  isFolderPublicOrRoot,
  isMediaPubliclyEligible,
  isPostPubliclyEligible,
} from '../storage/content-visibility.service'

import {
  DEFAULT_PROFILE_LAYOUT,
  parseUserId,
  renderPublicProfileLayout,
} from './profiles.helpers'

const router = Router()

const MAX_THUMBNAIL_SIZE = 10 * 1024 * 1024

const publicFolderContentsQuerySchema = z.object({
  postsPage: z.coerce.number().int().min(1).default(1),
  mediaPage: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

async function getPublicMediaImage(mediaId: string) {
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

async function getPublicFolderThumbnail(
  thumbnailMediaId: string | null,
  thumbnailReferenceId: string | null,
  folderId: string,
  ownerId: number,
) {
  // Prefer the explicitly selected thumbnail.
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
  }>(
    `
      SELECT
        p."id" AS "postId",
        pm."mediaId"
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

    if (image) return image
  }

  return null
}

// Get all public user information by username
router.get('/username/:username', async (req, res) => {
  const username = req.params.username

  if (typeof username !== 'string' || !/^[a-zA-Z0-9_]+$/.test(username)) {
    res.status(400).json({ error: 'Invalid username' })
    return
  }

  const user = await db.orm.public.User.where({ username })
    .select(
      'id',
      'identityId',
      'username',
      'favoritesArePublic',
      'name',
      'nameIsPublic',
      'birthDate',
      'birthDateIsPublic',
      'gender',
      'genderIsPublic',
      'createdAt',
      'tagline',
    )
    .first()

  if (!user) {
    res.status(404).json({ error: 'User not found' })
    return
  }

  // Load public profile information in parallel
  const [customization, savedLayout, avatar] = await Promise.all([
    db.orm.public.ProfileCustomization.where({
      userId: user.id,
    })
      .select('description')
      .first(),

    db.orm.public.ProfileLayout.where({
      userId: user.id,
    }).first(),

    db.orm.public.UserAvatar.where({
      userId: user.id,
    })
      .select('publicObjectKey', 'status')
      .first(),
  ])

  res.json({
    data: {
      id: user.id,
      identityId: user.identityId,
      username: user.username,
      favoritesArePublic: user.favoritesArePublic,
      ...(user.nameIsPublic && user.name !== null ? { name: user.name } : {}),
      ...(user.birthDateIsPublic && user.birthDate !== null
        ? { birthDate: user.birthDate }
        : {}),
      ...(user.genderIsPublic && user.gender !== null
        ? { gender: user.gender }
        : {}),
      createdAt: user.createdAt,
      tagline: user.tagline,
      avatarUrl: avatar?.publicObjectKey
        ? getPublicObjectUrl(avatar.publicObjectKey)
        : null,

      customization: {
        descriptionHtml: renderContent(customization?.description ?? '', {
          context: 'profile',
        }),
      },

      layout: {
        version: savedLayout?.version ?? 1,
        layout: renderPublicProfileLayout(
          savedLayout?.layout ?? DEFAULT_PROFILE_LAYOUT,
        ),
      },
    },
  })
})

// Stream an explicitly referenced private folder thumbnail.
router.get('/folders/:folderId/thumbnail', async (req, res) => {
  const folderId = req.params.folderId

  if (
    typeof folderId !== 'string' ||
    !z.string().uuid().safeParse(folderId).success
  ) {
    return res.status(404).end()
  }

  try {
    const folder = await db.orm.public.Folder.where({
      id: folderId,
    })
      .select('id', 'ownerId', 'thumbnailMediaId', 'thumbnailReferenceId')
      .first()

    if (
      !folder ||
      !folder.thumbnailMediaId ||
      !folder.thumbnailReferenceId ||
      !(await isFolderPublicOrRoot(db, folder.id))
    ) {
      return res.status(404).end()
    }

    const reference = await db.orm.public.MediaReference.where({
      id: folder.thumbnailReferenceId,
      ownerId: folder.ownerId,
      mediaId: folder.thumbnailMediaId,
      revokedAt: null,
    })
      .select('mediaId', 'variantId', 'expiresAt')
      .first()

    if (
      !reference ||
      (reference.expiresAt !== null &&
        new Date(reference.expiresAt).getTime() <= Date.now())
    ) {
      return res.status(404).end()
    }

    const [media, variant] = await Promise.all([
      db.orm.public.Media.where({
        id: folder.thumbnailMediaId,
        userId: folder.ownerId,
        status: 'READY',
      })
        .select('id')
        .first(),

      db.orm.public.MediaVariant.where({
        id: reference.variantId,
        mediaId: folder.thumbnailMediaId,
        format: 'WEBP',
      })
        .select('objectKey')
        .first(),
    ])

    if (!media || !variant) {
      return res.status(404).end()
    }

    const buffer = await downloadOriginalBuffer(
      variant.objectKey,
      MAX_THUMBNAIL_SIZE,
    )

    res.setHeader('Content-Type', 'image/webp')
    res.setHeader('Content-Length', buffer.byteLength)
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')

    return res.status(200).send(buffer)
  } catch (error) {
    console.error('Failed to resolve public folder thumbnail:', error)
    return res.status(500).end()
  }
})

// Get a user's publicly visible folders.
router.get('/username/:username/folders', async (req, res) => {
  const username = req.params.username

  if (typeof username !== 'string' || !/^[a-zA-Z0-9_]+$/.test(username)) {
    return res.status(400).json({ error: 'Invalid username' })
  }

  const user = await db.orm.public.User.where({ username }).select('id').first()

  if (!user) {
    return res.status(404).json({ error: 'User not found' })
  }

  const folders = await db.orm.public.Folder.where({
    ownerId: user.id,
  })
    .select(
      'id',
      'parentId',
      'name',
      'description',
      'visibility',
      'sortOrder',
      'thumbnailMediaId',
      'thumbnailReferenceId',
      'createdAt',
      'updatedAt',
    )
    .orderBy((folder) => folder.sortOrder.asc())
    .all()

  const publicFolders = await Promise.all(
    folders.map(async (folder) => {
      if (!(await isFolderPublicOrRoot(db, folder.id))) {
        return null
      }

      const thumbnail = await getPublicFolderThumbnail(
        folder.thumbnailMediaId,
        folder.thumbnailReferenceId,
        folder.id,
        user.id,
      )

      const { thumbnailReferenceId: _thumbnailReferenceId, ...publicFolder } =
        folder

      return {
        ...publicFolder,
        thumbnail,
      }
    }),
  )

  res.setHeader('Cache-Control', 'no-store')
  return res.json({
    data: publicFolders.filter((folder) => folder !== null),
  })
})

// Get the publicly visible contents of one of a user's folders.
router.get('/username/:username/folders/:id/contents', async (req, res) => {
  const username = req.params.username
  const folderId = req.params.id

  if (typeof username !== 'string' || !/^[a-zA-Z0-9_]+$/.test(username)) {
    return res.status(400).json({ error: 'Invalid username' })
  }

  if (
    typeof folderId !== 'string' ||
    !z.string().uuid().safeParse(folderId).success
  ) {
    return res.status(400).json({ error: 'Invalid folder ID.' })
  }

  const parsed = publicFolderContentsQuerySchema.safeParse(req.query)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid pagination parameters.',
      details: parsed.error.flatten(),
    })
  }

  const { postsPage, mediaPage, limit } = parsed.data

  const user = await db.orm.public.User.where({ username }).select('id').first()

  if (!user) {
    return res.status(404).json({ error: 'User not found' })
  }

  const folder = await db.orm.public.Folder.where({
    id: folderId,
    ownerId: user.id,
  })
    .select(
      'id',
      'parentId',
      'name',
      'description',
      'visibility',
      'sortOrder',
      'thumbnailMediaId',
      'thumbnailReferenceId',
      'createdAt',
      'updatedAt',
    )
    .first()

  if (!folder || !(await isFolderPublicOrRoot(db, folderId))) {
    return res.status(404).json({ error: 'Folder not found.' })
  }

  const thumbnail = await getPublicFolderThumbnail(
    folder.thumbnailMediaId,
    folder.thumbnailReferenceId,
    folder.id,
    user.id,
  )

  const { thumbnailReferenceId: _thumbnailReferenceId, ...publicFolderData } =
    folder

  const publicFolder = {
    ...publicFolderData,
    thumbnail,
  }

  // Fetch candidate IDs first. Public eligibility is checked before pagination.
  const [postResult, mediaResult] = await Promise.all([
    mainQueryPool.query<{ id: number }>(
      `
          SELECT p."id"
          FROM public."Post" p
          WHERE p."authorId" = $1
            AND p."folderId" = $2
            AND p."publicationStatus" = 'APPROVED'
          ORDER BY p."createdAt" DESC, p."id" DESC
        `,
      [user.id, folderId],
    ),

    mainQueryPool.query<{ id: string }>(
      `
          SELECT m."id"
          FROM public."Media" m
          WHERE m."userId" = $1
            AND m."folderId" = $2
            AND m."status" = 'READY'
            AND NOT EXISTS (
              SELECT 1
              FROM public."PostMedia" pm
              WHERE pm."mediaId" = m."id"
            )
          ORDER BY m."createdAt" DESC, m."id" DESC
        `,
      [user.id, folderId],
    ),
  ])

  const eligiblePostIds = (
    await Promise.all(
      postResult.rows.map(async ({ id }) =>
        (await isPostPubliclyEligible(db, id)) ? id : null,
      ),
    )
  ).filter((id): id is number => id !== null)

  const eligibleMediaIds = (
    await Promise.all(
      mediaResult.rows.map(async ({ id }) =>
        (await isMediaPubliclyEligible(db, id)) ? id : null,
      ),
    )
  ).filter((id): id is string => id !== null)

  const postStart = (postsPage - 1) * limit
  const mediaStart = (mediaPage - 1) * limit

  const pagePostIds = eligiblePostIds.slice(postStart, postStart + limit)

  const pageMediaIds = eligibleMediaIds.slice(mediaStart, mediaStart + limit)

  const posts = await Promise.all(
    pagePostIds.map(async (id) => {
      const post = await db.orm.public.Post.where({
        id,
        authorId: user.id,
        folderId,
        publicationStatus: 'APPROVED',
      })
        .select(
          'id',
          'type',
          'title',
          'content',
          'publicationStatus',
          'rejectionReason',
          'createdAt',
          'updatedAt',
        )
        .first()

      if (!post || !(await isPostPubliclyEligible(db, id))) {
        return null
      }

      const postMedia = await db.orm.public.PostMedia.where({
        postId: post.id,
      })
        .orderBy((item) => item.position.asc())
        .all()

      const images = await Promise.all(
        postMedia.map(async (postMediaItem) => {
          const image = await db.orm.public.Media.where({
            id: postMediaItem.mediaId,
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

          const variantData = variants
            .filter((variant) => variant.publicObjectKey !== null)
            .map((variant) => ({
              width: variant.width,
              height: variant.height,
              format: variant.format,
              url: getMediaVariantUrl(variant.publicObjectKey!),
            }))

          return {
            id: image.id,
            width: image.width,
            height: image.height,
            originalUrl: image.publicOriginalKey
              ? getPublicObjectUrl(image.publicOriginalKey)
              : null,
            variants: variantData,
          }
        }),
      )

      return {
        ...post,
        contentHtml: post.content
          ? renderContent(post.content, { context: 'post' })
          : '',
        images: images.filter((image) => image !== null),
      }
    }),
  )

  const media = await Promise.all(
    pageMediaIds.map(async (id) => {
      const item = await db.orm.public.Media.where({
        id,
        userId: user.id,
        folderId,
        status: 'READY',
      })
        .select(
          'id',
          'originalFilename',
          'width',
          'height',
          'createdAt',
          'publicOriginalKey',
          'originalSize',
          'originalMimeType',
        )
        .first()

      if (!item || !(await isMediaPubliclyEligible(db, item.id))) {
        return null
      }

      const variants = await db.orm.public.MediaVariant.where({
        mediaId: item.id,
      })
        .orderBy((variant) => variant.width.asc())
        .select('width', 'height', 'format', 'size', 'publicObjectKey')
        .all()

      if (variants.length === 0) {
        const originalVariant = item.publicOriginalKey
          ? {
              format: item.originalMimeType === 'image/png' ? 'PNG' : 'WEBP',
              width: item.width,
              height: item.height,
              size: Number(item.originalSize),
              url: getPublicObjectUrl(item.publicOriginalKey),
              expiresIn: null,
            }
          : null

        return {
          id: item.id,
          originalFilename: item.originalFilename,
          width: item.width,
          height: item.height,
          createdAt: item.createdAt,
          variants: originalVariant ? [originalVariant] : [],
        }
      }

      const variantData = variants
        .filter((variant) => variant.publicObjectKey !== null)
        .map((variant) => ({
          format: variant.format,
          width: variant.width,
          height: variant.height,
          size: Number(variant.size),
          url: getMediaVariantUrl(variant.publicObjectKey!),
          expiresIn: null,
        }))

      return {
        id: item.id,
        originalFilename: item.originalFilename,
        width: item.width,
        height: item.height,
        createdAt: item.createdAt,
        variants: variantData,
      }
    }),
  )

  res.setHeader('Cache-Control', 'no-store')

  return res.json({
    data: {
      folder: publicFolder,
      posts: posts.filter((post) => post !== null),
      media: media.filter((item) => item !== null),
    },
    pagination: {
      posts: {
        page: postsPage,
        limit,
        hasMore: eligiblePostIds.length > postStart + limit,
      },
      media: {
        page: mediaPage,
        limit,
        hasMore: eligibleMediaIds.length > mediaStart + limit,
      },
    },
  })
})

// Get a user's public favorite posts.
router.get('/username/:username/favorites', optionalAuth, async (req, res) => {
  const username = req.params.username

  if (typeof username !== 'string' || !/^[a-zA-Z0-9_]+$/.test(username)) {
    return res.status(400).json({ error: 'Invalid username' })
  }

  const user = await db.orm.public.User.where({ username })
    .select('id', 'favoritesArePublic')
    .first()

  if (!user) {
    return res.status(404).json({ error: 'User not found' })
  }

  if (!user.favoritesArePublic && req.auth?.userId !== user.id) {
    return res.json({ data: [] })
  }

  const result = await mainQueryPool.query<{ id: number }>(
    `
    SELECT p."id"
    FROM public."PostFavorite" AS f
    INNER JOIN public."Post" AS p
      ON p."id" = f."postId"
    WHERE f."userId" = $1
      AND p."publicationStatus" = 'APPROVED'
      AND (
        p."folderId" IS NULL
        OR EXISTS (
          SELECT 1
          FROM public."Folder" pf
          WHERE pf."id" = p."folderId"
            AND pf."visibility" = 'PUBLIC'
        )
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public."PostMedia" pm
        JOIN public."Media" m ON m."id" = pm."mediaId"
        WHERE pm."postId" = p."id"
          AND m."folderId" IS NOT NULL
          AND NOT EXISTS (
            SELECT 1
            FROM public."Folder" mf
            WHERE mf."id" = m."folderId"
              AND mf."visibility" = 'PUBLIC'
          )
      )
    ORDER BY f."createdAt" DESC
    LIMIT 50
    `,
    [user.id],
  )

  const posts = await Promise.all(
    result.rows.map(async ({ id }) => {
      const post = await db.orm.public.Post.where({
        id,
        publicationStatus: 'APPROVED',
      })
        .select('id', 'type', 'title', 'content', 'createdAt', 'authorId')
        .first()

      if (!post) return null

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
            status: 'APPROVED',
          })
            .select('publicObjectKey')
            .first()
        : null

      const postMedia = await db.orm.public.PostMedia.where({
        postId: post.id,
      })
        .orderBy((item) => item.position.asc())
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
      }
    }),
  )

  return res.json({
    data: posts.filter((post) => post !== null),
  })
})

// Get public profile customization by username
router.get('/username/:username/customization', async (req, res) => {
  const username = req.params.username

  const user = await db.orm.public.User.where({ username }).select('id').first()

  if (!user) {
    res.status(404).json({ error: 'User not found' })
    return
  }

  const customization = await db.orm.public.ProfileCustomization.where({
    userId: user.id,
  })
    .select('description')
    .first()

  res.json({
    data: {
      descriptionHtml: renderContent(customization?.description ?? '', {
        context: 'profile',
      }),
    },
  })
})

// Get public profile
router.get('/:id', async (req, res) => {
  const id = parseUserId(req.params.id)

  if (id === null) {
    res.status(400).json({ error: 'Invalid user ID' })
    return
  }

  const user = await db.orm.public.User.where({ id })
    .select('id', 'username', 'name', 'nameIsPublic')
    .first()

  if (!user) {
    res.status(404).json({ error: 'User not found' })
    return
  }

  res.json({
    data: {
      id: user.id,
      username: user.username,
      ...(user.nameIsPublic && user.name !== null ? { name: user.name } : {}),
    },
  })
})

// Get public profile layout by username
router.get('/username/:username/layout', async (req, res) => {
  const username = req.params.username

  const user = await db.orm.public.User.where({ username }).select('id').first()

  if (!user) {
    res.status(404).json({ error: 'User not found' })
    return
  }

  const savedLayout = await db.orm.public.ProfileLayout.where({
    userId: user.id,
  }).first()

  res.json({
    data: {
      version: savedLayout?.version ?? 1,
      layout: renderPublicProfileLayout(
        savedLayout?.layout ?? DEFAULT_PROFILE_LAYOUT,
      ),
    },
  })
})

// Get public profile customization
router.get('/:id/customization', async (req, res) => {
  const id = parseUserId(req.params.id)

  if (id === null) {
    res.status(400).json({ error: 'Invalid user ID' })
    return
  }

  const user = await db.orm.public.User.where({ id }).select('id').first()

  if (!user) {
    res.status(404).json({ error: 'User not found' })
    return
  }

  const customization = await db.orm.public.ProfileCustomization.where({
    userId: id,
  })
    .select('description')
    .first()

  const description = customization?.description ?? ''

  res.json({
    data: {
      descriptionHtml: renderContent(description, {
        context: 'profile',
      }),
    },
  })
})

export default router
