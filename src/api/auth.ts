import {
  api,
  clearAccessToken,
  setAccessToken,
} from './client'

export interface AuthUser {
  id: number
  email: string
  username: string
  name: string | null
}

interface AuthResponse {
  data: {
    accessToken: string
    tokenType: 'Bearer'
    expiresIn: string
    user: AuthUser
  }
}

export interface LoginInput {
  email: string
  password: string
}

export interface RegisterInput {
  email: string
  password: string
  username: string
  name?: string
}

export const authApi = {
  async register(input: RegisterInput) {
    return api.post('/api/auth/register', input, {
      authenticated: false,
    })
  },

  async login(credentials: LoginInput) {
    const response = await api.post<AuthResponse>(
      '/api/auth/login',
      credentials,
      { authenticated: false },
    )

    setAccessToken(response.data.accessToken)

    return response.data
  },

  async refresh() {
    const response = await api.post<AuthResponse>(
      '/api/auth/refresh',
      undefined,
      { authenticated: false },
    )

    setAccessToken(response.data.accessToken)

    return response.data
  },

  logout() {
    clearAccessToken()

    return api.post<void>('/api/auth/logout', undefined, {
      authenticated: false,
    })
  },

  // POST /api/auth/change-password
  changePassword(data: { currentPassword: string; newPassword: string }) {
    return api.post<{ message: string }>('/api/auth/change-password', data)
  },
}
