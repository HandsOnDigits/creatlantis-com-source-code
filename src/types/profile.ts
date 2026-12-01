export const PROFILE_WIDGET_TYPES = [
  'bio',
  'statistics',
  'featured',
  'customText',
  'links',
  'friends',
  'favorites',
  'comments',
] as const

export type ProfileWidgetType = (typeof PROFILE_WIDGET_TYPES)[number]
