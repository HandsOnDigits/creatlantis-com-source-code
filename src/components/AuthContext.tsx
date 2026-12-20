import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'

import {
  api,
  ApiError,
  clearAccessToken,
  setAccessToken,
  type TriggerWarningCategory,
} from '../api/index'

interface ApiResponse<T> {
  data: T
}

export interface AuthUser {
  id: number
  identityId: string
  email: string
  username: string
  name: string | null
  nameIsPublic: boolean
  avatarUrl: string | null
  createdAt: string
  canInviteUsers: boolean
}

export interface RegisterInput {
  email: string
  username: string
  password: string
  inviteKey: string
  name?: string
  disabledTriggerWarningCategories: TriggerWarningCategory[]
}

export interface LoginInput {
  email: string
  password: string
}

interface AuthTokenResponse {
  accessToken: string
  tokenType: 'Bearer'
  expiresIn: string
  user: Pick<AuthUser, 'id' | 'email' | 'username' | 'name'>
}

type RegisteredUser = Pick<
  AuthUser,
  'id' | 'email' | 'username' | 'name' | 'createdAt'
>

export interface RegistrationResult {
  user: RegisteredUser
  message: string
}

export enum AuthStatus {
  Loading = 'loading',
  Authenticated = 'authenticated',
  Unauthenticated = 'unauthenticated',
  Error = 'error',
}

interface AuthContextValue {
  user: AuthUser | null
  status: AuthStatus
  error: unknown | null
  login: (input: LoginInput) => Promise<AuthUser>
  register: (input: RegisterInput) => Promise<RegistrationResult>
  resendVerification: (email: string) => Promise<void>
  logout: () => Promise<void>
  updateUsername: (username: string) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

// Prevent simultaneous refresh-token rotations during startup.
let refreshPromise: Promise<AuthUser | null> | null = null

function restoreSession(): Promise<AuthUser | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await api.post<ApiResponse<AuthTokenResponse>>(
          '/api/auth/refresh',
          undefined,
          { authenticated: false },
        )

        setAccessToken(response.data.accessToken)

        const me = await api.get<ApiResponse<AuthUser>>('/api/auth/me')

        return me.data
      } catch (error) {
        clearAccessToken()

        if (error instanceof ApiError && error.status === 401) {
          return null
        }

        throw error
      }
    })().finally(() => {
      refreshPromise = null
    })
  }

  return refreshPromise
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [status, setStatus] = useState<AuthStatus>(AuthStatus.Loading)
  const [error, setError] = useState<unknown | null>(null)

  // Restore an existing session when the application starts.
  useEffect(() => {
    let active = true

    restoreSession()
      .then((restoredUser) => {
        if (!active) return

        setUser(restoredUser)
        setStatus(
          restoredUser ? AuthStatus.Authenticated : AuthStatus.Unauthenticated,
        )
      })
      .catch((error: unknown) => {
        if (!active) return

        setError(error)
        setStatus(AuthStatus.Error)
      })

    return () => {
      active = false
    }
  }, [])

  async function login(input: LoginInput): Promise<AuthUser> {
    setError(null)

    const response = await api.post<ApiResponse<AuthTokenResponse>>(
      '/api/auth/login',
      input,
      { authenticated: false },
    )

    setAccessToken(response.data.accessToken)

    try {
      const me = await api.get<ApiResponse<AuthUser>>('/api/auth/me')

      setUser(me.data)
      setStatus(AuthStatus.Authenticated)

      return me.data
    } catch (error) {
      clearAccessToken()
      setUser(null)
      setStatus(AuthStatus.Unauthenticated)
      throw error
    }
  }

  async function register(input: RegisterInput): Promise<RegistrationResult> {
    const response = await api.post<ApiResponse<RegistrationResult>>(
      '/api/auth/register',
      input,
      { authenticated: false },
    )

    return response.data
  }

  async function resendVerification(email: string): Promise<void> {
    await api.post<{ message: string }>(
      '/api/auth/resend-verification',
      { email },
      { authenticated: false },
    )
  }

  async function logout(): Promise<void> {
    try {
      await api.post<void>('/api/auth/logout', undefined, {
        authenticated: false,
      })
    } finally {
      clearAccessToken()
      setUser(null)
      setError(null)
      setStatus(AuthStatus.Unauthenticated)
    }
  }

  function updateUsername(username: string): void {
    setUser((currentUser) =>
      currentUser ? { ...currentUser, username } : currentUser,
    )
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        status,
        error,
        login,
        register,
        logout,
        updateUsername,
        resendVerification,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth must be used inside an AuthProvider')
  }

  return context
}
