import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { db } from '../../src/prisma/db'

import { optionalAuth } from '../auth/auth.middleware'
import { renderContent } from '../utils/rendering'
import { mainQueryPool } from '../db/main-query.pool'
import { getMediaVariantUrl, getPublicObjectUrl } from '../storage/b2.client'
import { isPostPubliclyEligible } from '../storage/content-visibility.service'

import {
  DEFAULT_PROFILE_LAYOUT,
  parseUserId,
  renderPublicProfileLayout,
} from './profiles.helpers'

import publicProfileFolderRoutes from './public-profile-folders.routes'
import { getProfileBackgroundImageUrl } from './profile-background-reference'
import { resolveProfileLinksMedia } from './profile-links-media'

const router = Router()

async function resolvePublicBackgroundImageUrl(
  background: unknown,
  referenceId: string | null | undefined,
  userId: number,
): Promise<string | null> {
  if (
    !background ||
    typeof background !== 'object' ||
    Array.isArray(background) ||
    !('type' in background) ||
    background.type !== 'image'
  ) {
    return null
  }

  if ('imageUrl' in background && typeof background.imageUrl === 'string') {
    return background.imageUrl
  }

  return getProfileBackgroundImageUrl(referenceId, userId)
}

// Get all public user information by username
router.get('/username/:username', optionalAuth, async (req, res) => {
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

  const viewerId = req.auth?.userId

  if (viewerId !== undefined && viewerId !== user.id) {
    await mainQueryPool.query(
      `
      INSERT INTO public."ProfileView" (
        "id",
        "profileId",
        "viewerId",
        "viewerKey"
      )
      VALUES ($1, $2, $3, $4)
      ON CONFLICT ("profileId", "viewerKey") DO NOTHING
      `,
      [randomUUID(), user.id, viewerId, `user:${viewerId}`],
    )
  }

  const viewCountResult = await mainQueryPool.query<{ count: number }>(
    `
    SELECT COUNT(*)::int AS "count"
    FROM public."ProfileView"
    WHERE "profileId" = $1
    `,
    [user.id],
  )

  const viewCount = viewCountResult.rows[0]?.count ?? 0

  // Load public profile information in parallel
  const [customization, savedLayout, avatar] = await Promise.all([
    db.orm.public.ProfileCustomization.where({
      userId: user.id,
    })
      .select(
        'description',
        'moreInfo',
        'customCss',
        'background',
        'backgroundReferenceId',
      )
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

  const backgroundImageUrl = await resolvePublicBackgroundImageUrl(
    customization?.background,
    customization?.backgroundReferenceId,
    user.id,
  )

  res.json({
    data: {
      id: user.id,
      identityId: user.identityId,
      username: user.username,
      viewCount,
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
        moreInfo: customization?.moreInfo ?? {
          hobbies: [],
          interests: [],
          favoriteFoods: [],
          customFields: [],
        },
        customCss: customization?.customCss ?? '',
        background: customization?.background ?? { type: 'none' },
        backgroundImageUrl,
      },

      layout: {
        version: savedLayout?.version ?? 1,
        layout: await resolveProfileLinksMedia(
          renderPublicProfileLayout(
            savedLayout?.layout ?? DEFAULT_PROFILE_LAYOUT,
          ),
          user.id,
        ),
      },
    },
  })
})

router.use(publicProfileFolderRoutes)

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
        .select(
          'id',
          'publicId',
          'type',
          'title',
          'content',
          'createdAt',
          'authorId',
        )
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
    .select(
      'description',
      'moreInfo',
      'customCss',
      'background',
      'backgroundReferenceId',
    )
    .first()

  const background = customization?.background

  const backgroundImageUrl = await resolvePublicBackgroundImageUrl(
    background,
    customization?.backgroundReferenceId,
    user.id,
  )

  res.json({
    data: {
      descriptionHtml: renderContent(customization?.description ?? '', {
        context: 'profile',
      }),
      moreInfo: customization?.moreInfo ?? {
        hobbies: [],
        interests: [],
        favoriteFoods: [],
        customFields: [],
      },
      customCss: customization?.customCss ?? '',
      background: customization?.background ?? { type: 'none' },
      backgroundImageUrl,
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
      layout: await resolveProfileLinksMedia(
        renderPublicProfileLayout(
          savedLayout?.layout ?? DEFAULT_PROFILE_LAYOUT,
        ),
        user.id,
      ),
    },
  })
})

// Get public profile customization by user ID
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
    .select('description', 'moreInfo', 'background', 'backgroundReferenceId')
    .first()

  const background = customization?.background

  const backgroundImageUrl = await resolvePublicBackgroundImageUrl(
    background,
    customization?.backgroundReferenceId,
    id,
  )

  res.json({
    data: {
      descriptionHtml: renderContent(customization?.description ?? '', {
        context: 'profile',
      }),
      moreInfo: customization?.moreInfo ?? {
        hobbies: [],
        interests: [],
        favoriteFoods: [],
        customFields: [],
      },
      background: customization?.background ?? { type: 'none' },
      backgroundImageUrl,
    },
  })
})

export default router
