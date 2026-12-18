import type { ProfileWidgetType } from '../types/profile'
import { api } from './client'
import type { ApiResponse } from './shared'
import type {
  Folder,
  FolderContents,
  FolderContentsPagination,
} from './folders'
import type { Post } from './posts'

export const TRIGGER_WARNING_CATEGORIES = [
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
] as const

export const TRIGGER_WARNING_CATEGORY_LABELS: Record<
  TriggerWarningCategory,
  string
> = {
  VIOLENCE: 'Violence',
  GORE: 'Gore',
  NUDITY: 'Nudity',
  SEXUAL_CONTENT: 'Sexual content',
  SELF_HARM: 'Self-harm',
  SUICIDE: 'Suicide',
  DRUGS: 'Drugs',
  ALCOHOL: 'Alcohol',
  FLASHING_LIGHTS: 'Flashing lights',
  PHOBIAS: 'Phobias',
}

export type TriggerWarningCategory = (typeof TRIGGER_WARNING_CATEGORIES)[number]

export interface ContentPreferences {
  disabledTriggerWarningCategories: TriggerWarningCategory[]
}

export interface ProfileLink {
  id: string
  type: 'image' | 'icon'
  label: string
  url: string
  imageSource?: 'media' | 'external'
  mediaId?: string
  referenceId?: string
  imageUrl?: string
  resolvedImageUrl?: string | null
  icon?: string
  color?: string
}

export interface ProfileWidget {
  id: string
  type: ProfileWidgetType
  config?: {
    title?: string
    content?: string
    postIds?: number[]
    links?: ProfileLink[]
    buttonWidth?: number
    buttonHeight?: number
  }
}

export interface ProfileColumn {
  id: 'main' | 'sidebar'
  widgets: ProfileWidget[]
}

export interface ProfileLayout {
  columns: ProfileColumn[]
}

export interface ProfileLayoutResponse {
  version: number
  layout: ProfileLayout
}

export interface PublicProfile {
  id: number
  identityId: string
  username: string
  favoritesArePublic: boolean
  name?: string
  birthDate?: string
  gender?: string
  tagline: string | null
  viewCount: number
  createdAt: string
  avatarUrl: string | null
  customization: PublicProfileCustomization
  layout: ProfileLayoutResponse
}

export type ProfileBackgroundConfig =
  | {
      type: 'none'
    }
  | {
      type: 'color'
      color: string
    }
  | {
      type: 'gradient'
      kind: 'linear' | 'radial'
      angle: number
      stops: {
        color: string
        position?: number
      }[]
    }
  | {
      type: 'image'
      imageUrl?: string
      size: 'cover' | 'contain' | 'auto'
      position:
        | 'center'
        | 'top'
        | 'bottom'
        | 'left'
        | 'right'
        | {
            x: number
            y: number
          }
      repeat: 'no-repeat' | 'repeat' | 'repeat-x' | 'repeat-y'
      attachment: 'scroll' | 'fixed'
      overlayColor?: string
      overlayOpacity?: number
      transparencyBackground?: ImageTransparencyBackground
    }

export type ImageTransparencyBackground =
  | {
      type: 'color'
      color: string
    }
  | {
      type: 'gradient'
      kind: 'linear' | 'radial'
      angle: number
      stops: { color: string; position?: number }[]
    }

export interface ProfileMoreInfo {
  hobbies: string[]
  interests: string[]
  favoriteFoods: string[]
  customFields: {
    label: string
    value: string
  }[]
}

export interface ProfileCustomization {
  id?: string
  userId?: number
  description: string
  moreInfo: ProfileMoreInfo
  customCss: string
  background: ProfileBackgroundConfig
  backgroundMediaId: string | null
  backgroundReferenceId: string | null
  backgroundImageUrl: string | null
  createdAt?: string
  updatedAt?: string
}

export interface PublicProfileCustomization {
  descriptionHtml: string
  moreInfo: ProfileMoreInfo
  customCss: string
  background: ProfileBackgroundConfig
  backgroundImageUrl: string | null
}

export interface ProfileDescriptionPreview {
  descriptionHtml: string
}

export interface UpdateProfileCustomizationInput {
  description?: string
  moreInfo?: ProfileMoreInfo
  customCss?: string
  background?: ProfileBackgroundConfig
  backgroundMediaId?: string | null
  backgroundReferenceId?: string | null
}

export const profilesApi = {
  // GET /api/profiles/:id
  get(id: number) {
    return api.get<ApiResponse<PublicProfile>>(`/api/profiles/${id}`, {
      authenticated: false,
    })
  },

  getMyCustomization() {
    return api.get<ApiResponse<ProfileCustomization>>(
      '/api/profiles/me/customization',
    )
  },

  previewMyDescription(description: string) {
    return api.post<ApiResponse<ProfileDescriptionPreview>>(
      '/api/profiles/me/customization/preview',
      { description },
    )
  },

  updateMyCustomization(data: UpdateProfileCustomizationInput) {
    return api.put<ApiResponse<ProfileCustomization>>(
      '/api/profiles/me/customization',
      data,
    )
  },

  getCustomization(id: number) {
    return api.get<ApiResponse<PublicProfileCustomization>>(
      `/api/profiles/${id}/customization`,
      { authenticated: false },
    )
  },

  // GET /api/profiles/username/:username
  getByUsername(username: string) {
    return api.get<ApiResponse<PublicProfile>>(
      `/api/profiles/username/${encodeURIComponent(username)}`,
      { authenticated: true },
    )
  },

  getPublicFolders(username: string) {
    return api.get<ApiResponse<Folder[]>>(
      `/api/profiles/username/${encodeURIComponent(username)}/folders`,
      { authenticated: false },
    )
  },

  getPublicFolderContents(
    username: string,
    folderId: string,
    params?: {
      postsPage?: number
      mediaPage?: number
      limit?: number
    },
  ) {
    const query = new URLSearchParams()

    if (params?.postsPage !== undefined) {
      query.set('postsPage', String(params.postsPage))
    }

    if (params?.mediaPage !== undefined) {
      query.set('mediaPage', String(params.mediaPage))
    }

    if (params?.limit !== undefined) {
      query.set('limit', String(params.limit))
    }

    const search = query.toString()

    return api.get<{
      data: FolderContents
      pagination: FolderContentsPagination
    }>(
      `/api/profiles/username/${encodeURIComponent(username)}/folders/${encodeURIComponent(folderId)}/contents${search ? `?${search}` : ''}`,
      { authenticated: false },
    )
  },

  getFavoritesByUsername(username: string) {
    return api.get<ApiResponse<Post[]>>(
      `/api/profiles/username/${encodeURIComponent(username)}/favorites`,
    )
  },

  // GET /api/profiles/username/:username/customization
  getCustomizationByUsername(username: string) {
    return api.get<ApiResponse<PublicProfileCustomization>>(
      `/api/profiles/username/${encodeURIComponent(username)}/customization`,
      { authenticated: false },
    )
  },

  getMyLayout() {
    return api.get<ApiResponse<ProfileLayoutResponse>>(
      '/api/profiles/me/layout',
    )
  },

  updateMyLayout(layout: ProfileLayout) {
    return api.put<ApiResponse<ProfileLayoutResponse>>(
      '/api/profiles/me/layout',
      { layout },
    )
  },

  getLayoutByUsername(username: string) {
    return api.get<ApiResponse<ProfileLayoutResponse>>(
      `/api/profiles/username/${encodeURIComponent(username)}/layout`,
      { authenticated: false },
    )
  },

  updateMyTagline: (tagline: string | null) =>
    api.put<ApiResponse<{ tagline: string | null }>>(
      '/api/profiles/me/tagline',
      { tagline },
    ),

  getMyContentPreferences() {
    return api.get<ApiResponse<ContentPreferences>>(
      '/api/profiles/me/content-preferences',
    )
  },

  updateMyContentPreferences(
    disabledTriggerWarningCategories: TriggerWarningCategory[],
  ) {
    return api.put<ApiResponse<ContentPreferences>>(
      '/api/profiles/me/content-preferences',
      { disabledTriggerWarningCategories },
    )
  },
}
