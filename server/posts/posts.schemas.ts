import { z } from 'zod'

export const postListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  sort: z.enum(['newest', 'oldest', 'alphabetical']).default('newest'),
  search: z.string().trim().min(1).max(100).optional(),
  tags: z.string().optional(),
})

const triggerWarningCategorySchema = z.enum([
  'VIOLENCE',
  'GORE',
  'NUDITY',
  'SEXUAL_CONTENT',
  'SELF_HARM',
  'SUICIDE',
  'DRUGS',
  'ALCOHOL',
  'FLASHING_LIGHTS',
  'PHOBIAS',
])

const triggerWarningCategoriesSchema = z
  .array(triggerWarningCategorySchema)
  .max(10)
  .refine(
    (categories) => new Set(categories).size === categories.length,
    'Duplicate trigger warning categories are not allowed',
  )

export const createPostSchema = z
  .object({
    type: z.enum(['IMAGE', 'JOURNAL', 'MODEL']).default('IMAGE'),
    title: z.string().trim().min(1).max(200),
    content: z.string().max(50000).nullable().optional(),
    contentWarningEnabled: z.boolean().default(false),
    contentWarningText: z.string().trim().max(500).nullable().optional(),
    contentBlurEnabled: z.boolean().default(false),
    triggerWarningCategories: triggerWarningCategoriesSchema.default([]),
    mediaIds: z.array(z.string().uuid()).max(20).default([]),
    thumbnailMediaId: z.string().uuid().nullable().optional(),
    showTitleOnThumbnail: z.boolean().optional(),
    thumbnailReferenceId: z.string().uuid().nullable().optional(),
    categoryIds: z.array(z.number().int().positive()).max(50).default([]),
    folderId: z.string().uuid().nullable().optional(),
    tags: z
      .array(
        z
          .string()
          .trim()
          .transform((value) => value.replace(/^#/, '').toLowerCase())
          .pipe(
            z
              .string()
              .min(1)
              .max(30)
              .regex(/^[a-z0-9_-]+$/),
          ),
      )
      .max(20)
      .default([]),
  })
  .refine((data) => data.type !== 'MODEL', {
    message: 'Model posts are not available yet',
    path: ['type'],
  })
  .refine((data) => data.type !== 'IMAGE' || data.mediaIds.length > 0, {
    message: 'Image posts require at least one image',
    path: ['mediaIds'],
  })
  .refine((data) => data.type !== 'JOURNAL' || data.mediaIds.length === 0, {
    message: 'Journal posts cannot contain media',
    path: ['mediaIds'],
  })
  .refine((data) => data.type !== 'JOURNAL' || Boolean(data.content?.trim()), {
    message: 'Journal posts require content',
    path: ['content'],
  })
  .refine((data) => new Set(data.mediaIds).size === data.mediaIds.length, {
    message: 'Duplicate media IDs are not allowed',
    path: ['mediaIds'],
  })
  .refine(
    (data) => data.type === 'JOURNAL' || data.showTitleOnThumbnail !== true,
    {
      message: 'Only journal posts can show a title on the thumbnail',
      path: ['showTitleOnThumbnail'],
    },
  )
  .refine(
    (data) =>
      data.type === 'JOURNAL' ||
      (data.thumbnailMediaId == null && data.thumbnailReferenceId == null),
    {
      message: 'Only journal posts can have a thumbnail',
      path: ['thumbnailReferenceId'],
    },
  )
  .refine(
    (data) =>
      data.thumbnailMediaId == null || data.thumbnailReferenceId == null,
    {
      message: 'Only one thumbnail source can be selected',
      path: ['thumbnailReferenceId'],
    },
  )
  .refine(
    (data) =>
      data.showTitleOnThumbnail !== true ||
      (data.type === 'JOURNAL' &&
        (data.thumbnailMediaId != null || data.thumbnailReferenceId != null)),
    {
      message: 'A thumbnail is required to show the title on it',
      path: ['showTitleOnThumbnail'],
    },
  )
  .refine(
    (data) =>
      !data.contentWarningEnabled || Boolean(data.contentWarningText?.trim()),
    {
      message:
        'A warning text is required when the content warning is enabled.',
      path: ['contentWarningText'],
    },
  )

export type CreatePostInput = z.infer<typeof createPostSchema>

export const updatePostSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),

    content: z.string().max(50000).nullable().optional(),

    contentWarningEnabled: z.boolean().optional(),
    contentWarningText: z.string().trim().max(500).nullable().optional(),
    contentBlurEnabled: z.boolean().optional(),
    triggerWarningCategories: triggerWarningCategoriesSchema.optional(),

    thumbnailMediaId: z.string().uuid().nullable().optional(),
    thumbnailReferenceId: z.string().uuid().nullable().optional(),
    showTitleOnThumbnail: z.boolean().optional(),

    tags: z
      .array(
        z
          .string()
          .trim()
          .transform((value) => value.replace(/^#/, '').toLowerCase())
          .pipe(
            z
              .string()
              .min(1)
              .max(30)
              .regex(/^[a-z0-9_-]+$/),
          ),
      )
      .max(20)
      .optional(),

    folderId: z.string().uuid().nullable().optional(),

    categoryIds: z.array(z.number().int().positive()).max(50).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided.',
  })

export type UpdatePostInput = z.infer<typeof updatePostSchema>

export class InvalidPostCategoryError extends Error {
  constructor(public readonly categoryId: number) {
    super(`Invalid category ID: ${categoryId}`)
    this.name = 'InvalidPostCategoryError'
  }
}

export class InvalidPostFolderError extends Error {
  constructor() {
    super('Invalid folder ID.')
    this.name = 'InvalidPostFolderError'
  }
}

export class PostAlreadyInFolderError extends Error {
  constructor() {
    super('This post is already in that folder.')
    this.name = 'PostAlreadyInFolderError'
  }
}

export class InvalidPostThumbnailError extends Error {
  constructor() {
    super('Invalid thumbnail media or reference.')
    this.name = 'InvalidPostThumbnailError'
  }
}
