export const PROFILE_WIDGET_TYPES = [
  'bio',
  'gallery',
  'journal',
  'statistics',
  'featured',
  'customText',
  'links',
  'friends',
  'favorites',
] as const

export type ProfileWidgetType = (typeof PROFILE_WIDGET_TYPES)[number]
