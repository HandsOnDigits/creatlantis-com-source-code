import { Router } from 'express'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { db } from '../../src/prisma/db'
import { mainQueryPool } from '../db/main-query.pool'
import {
  getMediaVariantUrl,
  createOriginalDownloadUrl,
  getPublicObjectUrl,
} from '../storage/b2.client'
import { isMediaPubliclyEligible } from '../storage/content-visibility.service'
import { PRIVATE_REFERENCES_FOLDER } from './private-references.service'

import { renderContent } from '../utils/rendering'

const router = Router()
router.get('/', async (req, res) => {
  const userId = req.auth!.userId

  await mainQueryPool.query(
    `
    INSERT INTO public."Folder" (
      "id", "ownerId", "parentId", "name", "description",
      "visibility", "systemType", "sortOrder", "createdAt", "updatedAt"
    )
    VALUES ($1, $2, NULL, $3, $4, $5, $6, 0, NOW(), NOW())
    ON CONFLICT ("ownerId", "systemType") DO NOTHING
    `,
    [
      randomUUID(),
      userId,
      PRIVATE_REFERENCES_FOLDER.name,
      PRIVATE_REFERENCES_FOLDER.description,
      PRIVATE_REFERENCES_FOLDER.visibility,
      PRIVATE_REFERENCES_FOLDER.systemType,
    ],
  )

  const folders = await db.orm.public.Folder.where({
    ownerId: userId,
  })
    .select(
      'id',
      'parentId',
      'name',
      'description',
      'visibility',
      'systemType',
      'sortOrder',
      'createdAt',
      'updatedAt',
      'thumbnailMediaId',
      'thumbnailReferenceId',
      'thumbnailPostId',
    )
    .orderBy((folder) => folder.sortOrder.asc())
    .all()

  const foldersWithThumbnails = await Promise.all(
    folders.map(async (folder) => {
      let thumbnailWarningSettings = {
        thumbnailContentWarningEnabled: false,
        thumbnailContentWarningText: null as string | null,
        thumbnailContentBlurEnabled: false,
        thumbnailTriggerWarningCategories: [] as readonly string[],
      }

      // A selected journal takes precedence over an image thumbnail.
      // A selected post takes precedence over an image thumbnail.
      if (folder.thumbnailPostId !== null) {
        const post = await db.orm.public.Post.where({
          id: folder.thumbnailPostId,
          authorId: userId,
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

        if (post) {
          thumbnailWarningSettings = {
            thumbnailContentWarningEnabled: post.contentWarningEnabled,
            thumbnailContentWarningText: post.contentWarningText,
            thumbnailContentBlurEnabled: post.contentBlurEnabled,
            thumbnailTriggerWarningCategories: post.triggerWarningCategories,
          }

          if (post.type === 'JOURNAL') {
            return {
              ...folder,
              thumbnail: null,
              thumbnailJournalHtml: post.content
                ? renderContent(post.content, { context: 'post' })
                : '',
              ...thumbnailWarningSettings,
            }
          }

          if (post.type === 'IMAGE') {
            const postMedia = await db.orm.public.PostMedia.where({
              postId: post.id,
            })
              .orderBy((media) => media.position.asc())
              .first()

            if (!postMedia) {
              return {
                ...folder,
                ...thumbnailWarningSettings,
                thumbnail: null,
                thumbnailJournalHtml: null,
              }
            }

            folder = {
              ...folder,
              thumbnailMediaId: postMedia.mediaId,
            }
          }
        }
      }

      const thumbnailMediaId = folder.thumbnailMediaId

      if (!thumbnailMediaId) {
        return {
          ...folder,
          ...thumbnailWarningSettings,
          thumbnail: null,
          thumbnailJournalHtml: null,
        }
      }

      const image = await db.orm.public.Media.where({
        id: thumbnailMediaId,
        userId,
        status: 'READY',
      })
        .select('id', 'width', 'height', 'originalKey', 'publicOriginalKey')
        .first()

      if (!image) {
        return {
          ...folder,
          ...thumbnailWarningSettings,
          thumbnail: null,
          thumbnailJournalHtml: null,
        }
      }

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
        ...folder,
        ...thumbnailWarningSettings,
        thumbnail: {
          id: image.id,
          width: image.width,
          height: image.height,
          originalUrl,
          variants: variantData.filter((variant) => variant !== null),
        },
        thumbnailJournalHtml: null,
      }
    }),
  )

  res.json({ data: foldersWithThumbnails })
})

const createFolderSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).nullable().optional(),
  parentId: z.string().uuid().nullable().optional(),
  visibility: z.enum(['PRIVATE', 'PUBLIC']).default('PRIVATE'),
})

router.post('/', async (req, res) => {
  const parsed = createFolderSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid folder data.',
      details: parsed.error.flatten(),
    })
  }

  const userId = req.auth!.userId
  const { name, description, parentId, visibility } = parsed.data

  const client = await mainQueryPool.connect()
  let transactionStarted = false
  let advisoryLockAcquired = false
  let destroyClient = false

  try {
    await client.query('SELECT pg_advisory_lock($1, $2)', [124657902, userId])
    advisoryLockAcquired = true

    await client.query('BEGIN')
    transactionStarted = true

    const parentResult = await client.query<{
      parentExists: boolean
      parentDepth: number
    }>(
      `
      WITH RECURSIVE parent_chain AS (
        SELECT
          "id",
          "parentId",
          1 AS depth
        FROM public."Folder"
        WHERE "id" = $1::text
          AND "ownerId" = $2
          AND $1::text IS NOT NULL

        UNION ALL

        SELECT
          parent."id",
          parent."parentId",
          parent_chain.depth + 1
        FROM public."Folder" parent
        INNER JOIN parent_chain
          ON parent."id" = parent_chain."parentId"
        WHERE parent."ownerId" = $2
      )
      SELECT
        CASE
          WHEN $1::text IS NULL THEN TRUE
          ELSE EXISTS (SELECT 1 FROM parent_chain)
        END AS "parentExists",
        COALESCE(
          (SELECT MAX(depth) FROM parent_chain),
          0
        )::int AS "parentDepth"
      `,
      [parentId ?? null, userId],
    )

    const parent = parentResult.rows[0]

    if (!parent.parentExists) {
      await client.query('ROLLBACK')
      transactionStarted = false
      return res.status(404).json({
        error: 'Parent folder not found.',
      })
    }

    if (parent.parentDepth + 1 > 12) {
      await client.query('ROLLBACK')
      transactionStarted = false
      return res.status(400).json({
        error: 'Creating this folder would exceed the maximum depth of 12.',
      })
    }

    const result = await client.query(
      `
      INSERT INTO public."Folder" (
        "id",
        "ownerId",
        "parentId",
        "name",
        "description",
        "visibility",
        "sortOrder",
        "createdAt",
        "updatedAt"
      )
      VALUES ($1, $2, $3, $4, $5, $6, 0, NOW(), NOW())
      RETURNING
        "id",
        "parentId",
        "name",
        "description",
        "visibility",
        "sortOrder",
        "createdAt",
        "updatedAt"
      `,
      [
        randomUUID(),
        userId,
        parentId ?? null,
        name,
        description || null,
        visibility,
      ],
    )

    await client.query('COMMIT')
    transactionStarted = false

    return res.status(201).json({ data: result.rows[0] })
  } catch (error) {
    console.error('Failed to create folder:', error)
    return res.status(500).json({ error: 'Failed to create folder.' })
  } finally {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK')
      } catch {
        destroyClient = true
      }
    }

    if (advisoryLockAcquired) {
      try {
        const result = await client.query<{ unlocked: boolean }>(
          'SELECT pg_advisory_unlock($1, $2) AS unlocked',
          [124657902, userId],
        )

        if (!result.rows[0]?.unlocked) {
          destroyClient = true
        }
      } catch (error) {
        console.error('Failed to release folder creation lock:', error)
        destroyClient = true
      }
    }

    client.release(destroyClient)
  }
})

export default router
