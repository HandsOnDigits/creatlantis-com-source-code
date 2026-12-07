export interface ApiResponse<T> {
  data: T
}

export type MediaContentType =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/gif'
