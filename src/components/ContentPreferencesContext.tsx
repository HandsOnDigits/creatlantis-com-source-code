import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'

import { profilesApi } from '../api/index'
import type { TriggerWarningCategory } from '../api/index'
import { AuthStatus, useAuth } from './AuthContext'

interface ContentPreferencesContextValue {
  disabledTriggerWarningCategories: TriggerWarningCategory[]
  loading: boolean
  updateDisabledTriggerWarningCategories: (
    categories: TriggerWarningCategory[],
  ) => Promise<void>
}

const ContentPreferencesContext =
  createContext<ContentPreferencesContextValue | null>(null)

export function ContentPreferencesProvider({
  children,
}: {
  children: ReactNode
}) {
  const { user, status } = useAuth()

  const [disabledTriggerWarningCategories, setDisabledCategories] = useState<
    TriggerWarningCategory[]
  >([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    if (status === AuthStatus.Loading) {
      setLoading(true)
      return
    }

    if (status !== AuthStatus.Authenticated || !user) {
      setDisabledCategories([])
      setLoading(false)
      return
    }

    setLoading(true)

    profilesApi
      .getMyContentPreferences()
      .then(({ data }) => {
        if (!cancelled) {
          setDisabledCategories(data.disabledTriggerWarningCategories)
        }
      })
      .catch(() => {
        if (!cancelled) {
          // An empty list means all categories remain enabled.
          setDisabledCategories([])
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [status, user?.id])

  async function updateDisabledTriggerWarningCategories(
    categories: TriggerWarningCategory[],
  ) {
    const previousCategories = disabledTriggerWarningCategories

    setDisabledCategories(categories)

    try {
      const { data } = await profilesApi.updateMyContentPreferences(categories)

      setDisabledCategories(data.disabledTriggerWarningCategories)
    } catch (error) {
      setDisabledCategories(previousCategories)
      throw error
    }
  }

  return (
    <ContentPreferencesContext.Provider
      value={{
        disabledTriggerWarningCategories,
        loading,
        updateDisabledTriggerWarningCategories,
      }}
    >
      {children}
    </ContentPreferencesContext.Provider>
  )
}

export function useContentPreferences() {
  const context = useContext(ContentPreferencesContext)

  if (!context) {
    throw new Error(
      'useContentPreferences must be used inside a ContentPreferencesProvider',
    )
  }

  return context
}
