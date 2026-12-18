import { Router } from 'express'

import { db } from '../../../../src/prisma/db'
import { mainQueryPool } from '../../../db/main-query.pool'
import { optionalAuth } from '../../../auth/auth.middleware'

import {
  getMediaVariantUrl,
  getPublicObjectUrl,
} from '../../../storage/b2.client'
import { renderContent } from '../../../utils/rendering'
import { parseCategoryId } from '../../posts.helpers'
import { postListQuerySchema } from '../../posts.schemas'

const router = Router()

router.get('/', optionalAuth, async (req, res) => {
  const parsed = postListQuerySchema.safeParse(req.query)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid post list query',
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    })
  }

  const { page, limit, sort, search } = parsed.data

  const tags = parsed.data.tags
    ? [
        ...new Set(
          parsed.data.tags
            .split(',')
            .map((tag) => tag.trim().replace(/^#/, '').toLowerCase()),
        ),
      ]
    : []

  if (
    tags.length > 20 ||
    tags.some(
      (tag) => tag.length < 1 || tag.length > 30 || !/^[a-z0-9_-]+$/.test(tag),
    )
  ) {
    return res.status(400).json({
      error: 'Invalid tags parameter',
    })
  }

  const pageSize = limit
  const offset = (page - 1) * pageSize

  const categoryId =
    req.query.categoryId === undefined
      ? null
      : parseCategoryId(req.query.categoryId)

  if (req.query.categoryId !== undefined && categoryId === null) {
    return res.status(400).json({
      error: 'Invalid category ID',
    })
  }

  if (categoryId !== null) {
    const category = await db.orm.public.Category.where({ id: categoryId })
      .select('id')
      .first()

    if (!category) {
      return res.status(404).json({
        error: 'Category not found',
      })
    }
  }

  const orderBy =
    sort === 'alphabetical'
      ? 'p."title" ASC, p."id" ASC'
      : sort === 'oldest'
        ? 'p."createdAt" ASC, p."id" ASC'
        : 'p."createdAt" DESC, p."id" DESC'

  const result = await mainQueryPool.query<{ id: number }>(
    `
      WITH RECURSIVE folder_ancestors (
        "startId",
        "parentId",
        "visibility"
      ) AS (
        SELECT
          f."id",
          f."parentId",
          f."visibility"
        FROM public."Folder" f

        UNION ALL

        SELECT
          fa."startId",
          parent."parentId",
          parent."visibility"
        FROM folder_ancestors fa
        JOIN public."Folder" parent
          ON parent."id" = fa."parentId"
      ),
      folder_visibility AS (
        SELECT
          "startId",
          bool_and("visibility" = 'PUBLIC') AS is_public
        FROM folder_ancestors
        GROUP BY "startId"
      )
      SELECT p."id"
      FROM public."Post" p
      LEFT JOIN folder_visibility pfv
        ON pfv."startId" = p."folderId"
      WHERE
        p."publicationStatus" = 'APPROVED'

        -- The post folder and all its ancestors must be public.
        AND (
          p."folderId" IS NULL
          OR COALESCE(pfv.is_public, false)
        )

        -- Every attached image must be READY and publicly eligible.
        AND NOT EXISTS (
          SELECT 1
          FROM public."PostMedia" pm
          LEFT JOIN public."Media" m
            ON m."id" = pm."mediaId"
          LEFT JOIN folder_visibility mfv
            ON mfv."startId" = m."folderId"
          WHERE pm."postId" = p."id"
            AND (
              m."id" IS NULL
              OR m."status" <> 'READY'
              OR (
                m."folderId" IS NOT NULL
                AND NOT COALESCE(mfv.is_public, false)
              )
            )
        )

        -- A thumbnail must also be READY and publicly eligible.
        AND (
          p."thumbnailMediaId" IS NULL
          OR EXISTS (
            SELECT 1
            FROM public."Media" tm
            LEFT JOIN folder_visibility tfv
              ON tfv."startId" = tm."folderId"
            WHERE tm."id" = p."thumbnailMediaId"
              AND tm."status" = 'READY'
              AND (
                tm."folderId" IS NULL
                OR COALESCE(tfv.is_public, false)
              )
          )
        )

        AND (
          $1::integer IS NULL
          OR EXISTS (
            SELECT 1
            FROM public."CategoryPost" cp
            WHERE cp."postId" = p."id"
              AND cp."categoryId" = $1
          )
        )
        AND (
          $2::text IS NULL
          OR strpos(lower(p."title"), lower($2)) > 0
          OR strpos(lower(COALESCE(p."content", '')), lower($2)) > 0
        )
        AND NOT EXISTS (
          SELECT 1
          FROM unnest($3::text[]) AS selected_tag(name)
          WHERE NOT EXISTS (
            SELECT 1
            FROM public."PostTag" pt
            JOIN public."Tag" t ON t."id" = pt."tagId"
            WHERE pt."postId" = p."id"
              AND t."normalizedName" = selected_tag.name
          )
        )
        ORDER BY ${orderBy}
        LIMIT $4
        OFFSET $5
    `,
    [categoryId, search ?? null, tags, pageSize + 1, offset],
  )

  const hasMore = result.rows.length > pageSize

  const pagePosts = (
    await Promise.all(
      result.rows.slice(0, pageSize).map((row) =>
        db.orm.public.Post.where({
          id: row.id,
          publicationStatus: 'APPROVED',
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
            'authorId',
            'thumbnailMediaId',
            'showTitleOnThumbnail',
          )
          .first(),
      ),
    )
  ).filter((post) => post !== null)

  const data = await Promise.all(
    pagePosts.map(async (post) => {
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

      const postMedia = await db.orm.public.PostMedia.where({ postId: post.id })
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

      const thumbnailMedia = post.thumbnailMediaId
        ? await db.orm.public.Media.where({
            id: post.thumbnailMediaId,
            status: 'READY',
          })
            .select('id', 'width', 'height', 'publicOriginalKey')
            .first()
        : null

      let thumbnail = null

      if (thumbnailMedia) {
        const variants = await db.orm.public.MediaVariant.where({
          mediaId: thumbnailMedia.id,
        })
          .orderBy((variant) => variant.width.asc())
          .select('width', 'height', 'format', 'publicObjectKey')
          .all()

        thumbnail = {
          id: thumbnailMedia.id,
          width: thumbnailMedia.width,
          height: thumbnailMedia.height,
          originalUrl: thumbnailMedia.publicOriginalKey
            ? getPublicObjectUrl(thumbnailMedia.publicOriginalKey)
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
        thumbnail,
      }
    }),
  )

  return res.json({
    data,
    pagination: {
      page,
      limit: pageSize,
      hasMore,
    },
  })
})

// Get the authenticated user's posts awaiting approval.

export default router
