import { api } from './client'
import type { ApiResponse } from './shared'

export interface Category {
  id: number
  name: string
  slug: string
  description: string | null
  createdAt: string
}

export const categoriesApi = {
  // GET /api/categories
  list() {
    return api.get<ApiResponse<Category[]>>('/api/categories', {
      authenticated: false,
    })
  },

  // GET /api/categories/:id
  get(id: number) {
    return api.get<ApiResponse<Category>>(`/api/categories/${id}`, {
      authenticated: false,
    })
  },
}
