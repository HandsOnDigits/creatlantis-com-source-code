export {
  getAccessToken,
  getApiUrl,
  setAccessToken,
  clearAccessToken,
  ApiError,
  apiRequest,
  chatApiRequest,
  api,
} from './client'

export type { MediaContentType } from './shared'

export { usersApi } from './users'
export type { User, UserDirectoryEntry, UpdateUserInput } from './users'

export {
  profilesApi,
  TRIGGER_WARNING_CATEGORIES,
  TRIGGER_WARNING_CATEGORY_LABELS,
} from './profiles'
export type { TriggerWarningCategory, ContentPreferences } from './profiles'

export type {
  ProfileWidget,
  ProfileColumn,
  ProfileLayout,
  ProfileLayoutResponse,
  ProfileBackgroundConfig,
  ProfileCustomization,
  PublicProfileCustomization,
  UpdateProfileCustomizationInput,
  PublicProfile,
  ProfileMoreInfo,
} from './profiles'

export { categoriesApi } from './categories'
export type { Category } from './categories'

export { postsApi } from './posts'
export type {
  PostType,
  PostImageVariant,
  PostImage,
  PostAuthor,
  PostListResponse,
  Post,
  PostFeedback,
  CreatePostInput,
  UpdatePostInput,
  EditablePost,
} from './posts'

export { mediaApi } from './media'
export type {
  MediaStatus,
  MediaUploadStage,
  CreateMediaUploadInput,
  CreateMediaUploadResponse,
  CompleteMediaUploadResponse,
  MediaVariant,
  MediaStatusResponse,
  OriginalDownloadResponse,
} from './media'

export { avatarsApi } from './avatars'
export type { CreateAvatarUploadInput, AvatarUploadResponse } from './avatars'

export { commentsApi } from './comments'
export type {
  CommentAuthor,
  Comment,
  CommentPagination,
  CommentListResponse,
} from './comments'

export { reportsApi } from './reports'
export type { ReportReason } from './reports'

export { authApi } from './auth'
export type { AuthUser, LoginInput, RegisterInput } from './auth'

export * from './legal'

export { notesApi } from './notes'
export type {
  NotesConversationMembership,
  NotesConversationsResponse,
  NotesMessage,
  NotesMessagesResponse,
} from './notes'

export { notificationsApi } from './notifications'
export type {
  NotificationType,
  NotificationActor,
  Notification,
  NotificationsListResponse,
  NotificationPreferencesResponse,
  NotificationPreferenceInput,
} from './notifications'

export { referencesApi } from './references'
export type { CreateMediaReferenceResponse } from './references'

export { foldersApi } from './folders'
export type {
  FolderVisibility,
  Folder,
  CreateFolderInput,
  UpdateFolderInput,
  FolderPost,
  FolderMedia,
  FolderContents,
  FolderContentsPagination,
} from './folders'

export { invitesApi } from './invites'
export type { CreateInviteKeyResponse } from './invites'
