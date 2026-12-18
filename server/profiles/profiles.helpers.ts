import { z } from 'zod'

import { PROFILE_WIDGET_TYPES } from '../../src/types/profile'
import { renderContent } from '../utils/rendering'

export const MAX_DESCRIPTION_LENGTH = 20_000
export const MAX_CSS_LENGTH = 50_000

// Validation

const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a 6-digit HEX value')

const externalImageUrlSchema = z
  .string()
  .trim()
  .url('Enter a valid image URL')
  .refine((value) => {
    try {
      const url = new URL(value)
      return (
        ['http:', 'https:'].includes(url.protocol) &&
        !url.username &&
        !url.password
      )
    } catch {
      return false
    }
  }, 'Image URL must use HTTP or HTTPS and cannot contain credentials')

const backgroundStopSchema = z.object({
  color: hexColorSchema,
  position: z.number().min(0).max(100).optional(),
})

const transparencyBackgroundSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('color'),
    color: hexColorSchema,
  }),

  z.object({
    type: z.literal('gradient'),
    kind: z.enum(['linear', 'radial']),
    angle: z.number().min(0).max(360),
    stops: z.array(backgroundStopSchema).min(2).max(8),
  }),
])

export const profileBackgroundSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('none'),
  }),

  z.object({
    type: z.literal('color'),
    color: hexColorSchema,
  }),

  z.object({
    type: z.literal('gradient'),
    kind: z.enum(['linear', 'radial']),
    angle: z.number().min(0).max(360),
    stops: z.array(backgroundStopSchema).min(2).max(8),
  }),

  z.object({
    type: z.literal('image'),
    imageUrl: externalImageUrlSchema.optional(),
    size: z.enum(['cover', 'contain', 'auto']),
    position: z.union([
      z.enum(['center', 'top', 'bottom', 'left', 'right']),
      z.object({
        x: z.number().min(0).max(100),
        y: z.number().min(0).max(100),
      }),
    ]),
    repeat: z.enum(['no-repeat', 'repeat', 'repeat-x', 'repeat-y']),
    attachment: z.enum(['scroll', 'fixed']),
    transparencyBackground: transparencyBackgroundSchema.optional(),
    overlayColor: hexColorSchema.optional(),
    overlayOpacity: z.number().min(0).max(1).optional(),
  }),
])

export type ProfileBackgroundConfig = z.infer<typeof profileBackgroundSchema>

const profileMoreInfoSchema = z.object({
  hobbies: z.array(z.string().trim().min(1).max(100)).max(30),
  interests: z.array(z.string().trim().min(1).max(100)).max(30),
  favoriteFoods: z.array(z.string().trim().min(1).max(100)).max(30),
  customFields: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(50),
        value: z.string().trim().min(1).max(500),
      }),
    )
    .max(30),
})

export const updateCustomizationSchema = z
  .object({
    description: z.string().max(MAX_DESCRIPTION_LENGTH).optional(),
    moreInfo: profileMoreInfoSchema.optional(),
    customCss: z.string().max(MAX_CSS_LENGTH).optional(),
    background: profileBackgroundSchema.optional(),
    backgroundMediaId: z.string().min(1).nullable().optional(),
    backgroundReferenceId: z.string().min(1).nullable().optional(),
  })
  .refine(
    (data) => {
      if (data.background === undefined) return true

      if (data.background.type !== 'image') {
        return (
          data.backgroundMediaId == null && data.backgroundReferenceId == null
        )
      }

      if (data.background.imageUrl) {
        return (
          data.backgroundMediaId == null && data.backgroundReferenceId == null
        )
      }

      return (
        typeof data.backgroundMediaId === 'string' &&
        typeof data.backgroundReferenceId === 'string'
      )
    },
    {
      message:
        'Image backgrounds require either an external URL or media and reference IDs',
      path: ['backgroundReferenceId'],
    },
  )
  .refine(
    (data) => {
      if (data.background === undefined) return true

      if (data.background.type !== 'image') {
        return (
          data.backgroundMediaId == null && data.backgroundReferenceId == null
        )
      }

      if (data.background.imageUrl) {
        return (
          data.backgroundMediaId == null && data.backgroundReferenceId == null
        )
      }

      return (
        typeof data.backgroundMediaId === 'string' &&
        typeof data.backgroundReferenceId === 'string'
      )
    },
    {
      message:
        'Image backgrounds require either an external URL or media and reference IDs',
      path: ['backgroundReferenceId'],
    },
  )
  .refine(
    (data) =>
      data.backgroundMediaId == null || data.background?.type === 'image',
    {
      message: 'A media ID can only be provided for an image background',
      path: ['backgroundMediaId'],
    },
  )
  .refine(
    (data) =>
      data.backgroundReferenceId == null || data.background?.type === 'image',
    {
      message: 'A reference ID can only be provided for an image background',
      path: ['backgroundReferenceId'],
    },
  )

export const updateTaglineSchema = z.object({
  tagline: z
    .string()
    .trim()
    .max(160)
    .transform((value) => (value === '' ? null : value))
    .nullable(),
})

export const profileWidgetSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  type: z.enum(PROFILE_WIDGET_TYPES),
  config: z
    .object({
      title: z.string().optional(),
      content: z.string().optional(),
      postIds: z.array(z.number().int().positive()).max(20).optional(),
      buttonWidth: z.number().int().min(40).max(600).optional(),
      buttonHeight: z.number().int().min(24).max(200).optional(),
      links: z
        .array(
          z
            .object({
              id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
              type: z.enum(['image', 'icon']),
              label: z.string().trim().min(1).max(100),
              url: z
                .string()
                .url()
                .refine(
                  (value) =>
                    ['http:', 'https:'].includes(new URL(value).protocol),
                  'Link URL must use HTTP or HTTPS',
                ),
              imageSource: z.enum(['media', 'external']).optional(),
              mediaId: z.string().min(1).optional(),
              referenceId: z.string().min(1).optional(),
              imageUrl: z.string().url().optional(),
              icon: z.string().trim().min(1).max(64).optional(),
              color: hexColorSchema.optional(),
            })
            .superRefine((link, ctx) => {
              if (link.type === 'image') {
                if (link.imageSource === 'media') {
                  if (!link.mediaId) {
                    ctx.addIssue({
                      code: 'custom',
                      message: 'Media images require a media ID',
                    })
                  }

                  if (link.imageUrl) {
                    ctx.addIssue({
                      code: 'custom',
                      message: 'Media images cannot have an external image URL',
                    })
                  }
                } else if (link.imageSource === 'external') {
                  if (
                    !link.imageUrl ||
                    !['http:', 'https:'].includes(
                      new URL(link.imageUrl).protocol,
                    )
                  ) {
                    ctx.addIssue({
                      code: 'custom',
                      message:
                        'External images require an HTTP or HTTPS image URL',
                    })
                  }

                  if (link.mediaId || link.referenceId) {
                    ctx.addIssue({
                      code: 'custom',
                      message:
                        'External images cannot have media or reference IDs',
                    })
                  }
                } else {
                  ctx.addIssue({
                    code: 'custom',
                    message: 'Image links require an image source',
                  })
                }
              }

              if (link.type === 'icon' && !link.icon) {
                ctx.addIssue({
                  code: 'custom',
                  message: 'Icon links require an icon',
                })
              }
            }),
        )
        .max(20)
        .optional(),
    })
    .optional(),
})

export const profileColumnSchema = z.object({
  id: z.enum(['main', 'sidebar']),
  widgets: z.array(profileWidgetSchema).max(20),
})

export const profileLayoutSchema = z
  .object({
    columns: z.array(profileColumnSchema).length(2),
  })
  .refine(
    (layout) =>
      layout.columns.some((column) => column.id === 'main') &&
      layout.columns.some((column) => column.id === 'sidebar'),
    { message: 'Layout must contain main and sidebar columns' },
  )
  .refine(
    (layout) => {
      const ids = layout.columns.flatMap((column) =>
        column.widgets.map((widget) => widget.id),
      )

      return new Set(ids).size === ids.length
    },
    { message: 'Widget IDs must be unique' },
  )
  .refine(
    (layout) =>
      layout.columns.reduce(
        (count, column) =>
          count +
          column.widgets.filter((widget) => widget.type === 'comments').length,
        0,
      ) <= 1,
    { message: 'Only one Comments widget is allowed' },
  )

export const updateProfileLayoutSchema = z.object({
  layout: profileLayoutSchema,
})

export const DEFAULT_PROFILE_LAYOUT: z.infer<typeof profileLayoutSchema> = {
  columns: [
    {
      id: 'main',
      widgets: [
        { id: 'bio', type: 'bio' },
        { id: 'spotlight', type: 'featured' },
        { id: 'links', type: 'links' },
      ],
    },
    {
      id: 'sidebar',
      widgets: [
        { id: 'comments', type: 'comments' },
        { id: 'statistics', type: 'statistics' },
      ],
    },
  ],
}

export function normalizeProfileLayout(value: unknown) {
  const parsed = profileLayoutSchema.safeParse(value)

  if (parsed.success) {
    return parsed.data
  }

  if (
    typeof value !== 'object' ||
    value === null ||
    !('columns' in value) ||
    !Array.isArray(value.columns)
  ) {
    return DEFAULT_PROFILE_LAYOUT
  }

  const normalized = {
    columns: value.columns
      .map((column) => {
        if (
          typeof column !== 'object' ||
          column === null ||
          !('id' in column) ||
          !('widgets' in column) ||
          !Array.isArray(column.widgets)
        ) {
          return null
        }

        return {
          id: column.id,
          widgets: column.widgets.flatMap((widget: unknown) => {
            if (
              typeof widget !== 'object' ||
              widget === null ||
              !('id' in widget) ||
              !('type' in widget) ||
              typeof widget.id !== 'string' ||
              typeof widget.type !== 'string'
            ) {
              return []
            }

            const type = widget.type === 'about' ? 'bio' : widget.type

            if (
              !PROFILE_WIDGET_TYPES.includes(
                type as (typeof PROFILE_WIDGET_TYPES)[number],
              )
            ) {
              return []
            }

            const parsedWidget = profileWidgetSchema.safeParse({
              id: widget.id,
              type,
              ...('config' in widget ? { config: widget.config } : {}),
            })

            return parsedWidget.success
              ? [parsedWidget.data]
              : [{ id: widget.id, type }]
          }),
        }
      })
      .filter((column) => column !== null),
  }

  const result = profileLayoutSchema.safeParse(normalized)
  return result.success ? result.data : DEFAULT_PROFILE_LAYOUT
}

export function renderPublicProfileLayout(value: unknown) {
  const layout = normalizeProfileLayout(value)

  return {
    ...layout,
    columns: layout.columns.map((column) => ({
      ...column,
      widgets: column.widgets.map((widget) => {
        if (widget.type !== 'customText' || !widget.config?.content) {
          return widget
        }

        return {
          ...widget,
          config: {
            ...widget.config,
            content: renderContent(widget.config.content, {
              context: 'profile',
            }),
          },
        }
      }),
    })),
  }
}

export function parseUserId(
  value: string | string[] | undefined,
): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    return null
  }

  const id = Number(value)

  return Number.isSafeInteger(id) ? id : null
}

export const updateContentPreferencesSchema = z.object({
  disabledTriggerWarningCategories: z
    .array(
      z.enum([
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
      ]),
    )
    .max(10)
    .refine(
      (categories) => new Set(categories).size === categories.length,
      'Duplicate trigger warning categories are not allowed',
    ),
})
