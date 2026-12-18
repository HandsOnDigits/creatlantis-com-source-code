import { Router } from 'express'
import { z } from 'zod'
import { db } from '../../../../src/prisma/db'
import { mainQueryPool } from '../../../db/main-query.pool'
import { optionalAuth } from '../../../auth/auth.middleware'

import {
  getMediaVariantUrl,
  getPublicObjectUrl,
} from '../../../storage/b2.client'

import { renderContent } from '../../../utils/rendering'

const router = Router()

router.get('/user/:username', optionalAuth, async (req, res) => {
  const username = req.params.username

  if (typeof username !== 'string' || !/^[a-zA-Z0-9_]+$/.test(username)) {
    return res.status(400).json({
      error: 'Invalid username',
    })
  }

  const user = await db.orm.public.User.where({ username })
    .select('id', 'username', 'name', 'nameIsPublic')
    .first()

  if (!user) {
    return res.status(404).json({
      error: 'User not found',
    })
  }

  const page = z.coerce
    .number()
    .int()
    .min(1)
    .safeParse(req.query.page ?? 1)

  const limit = z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .safeParse(req.query.limit ?? 12)

  if (!page.success || !limit.success) {
    return res.status(400).json({
      error: 'Invalid pagination parameters',
    })
  }

  const postType = z
    .enum(['IMAGE', 'JOURNAL', 'MODEL'])
    .optional()
    .safeParse(req.query.type)

  if (!postType.success) {
    return res.status(400).json({
      error: 'Invalid post type',
    })
  }

  const search = z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional()
    .safeParse(req.query.search)

  if (!search.success) {
    return res.status(400).json({
      error: 'Invalid search parameter',
    })
  }

  const pageSize = limit.data
  const offset = (page.data - 1) * pageSize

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
        p."authorId" = $1
        AND p."publicationStatus" = 'APPROVED'

        AND (
          p."folderId" IS NULL
          OR COALESCE(pfv.is_public, false)
        )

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
          $2::text IS NULL
          OR p."type" = $2
        )
        AND (
          $3::text IS NULL
          OR strpos(lower(p."title"), lower($3)) > 0
          OR strpos(lower(COALESCE(p."content", '')), lower($3)) > 0
        )
      ORDER BY p."createdAt" DESC, p."id" DESC
      LIMIT $4
      OFFSET $5
    `,
    [user.id, postType.data ?? null, search.data ?? null, pageSize + 1, offset],
  )

  const hasMore = result.rows.length > pageSize

  const pagePosts = (
    await Promise.all(
      result.rows.slice(0, pageSize).map((row) =>
        db.orm.public.Post.where({
          id: row.id,
          authorId: user.id,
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
        author: {
          id: user.id,
          username: user.username,
          name: user.nameIsPublic ? user.name : null,
        },
        images: images.filter((image) => image !== null),
        thumbnail,
      }
    }),
  )

  return res.json({
    data,
    pagination: {
      page: page.data,
      limit: pageSize,
      hasMore,
    },
  })
})

export default router
