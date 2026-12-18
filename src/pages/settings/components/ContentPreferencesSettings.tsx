import { useState } from 'react'

import {
  TRIGGER_WARNING_CATEGORIES,
  TRIGGER_WARNING_CATEGORY_LABELS,
  type TriggerWarningCategory,
} from '../../../api/index'

import { HorizontalHR } from '../../../components/HRLines'
import { useContentPreferences } from '../../../components/ContentPreferencesContext'

function ContentPreferencesSettings() {
  const {
    disabledTriggerWarningCategories,
    loading,
    updateDisabledTriggerWarningCategories,
  } = useContentPreferences()

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const updateCategory = async (
    category: TriggerWarningCategory,
    disabled: boolean,
  ) => {
    const nextCategories = disabled
      ? [...disabledTriggerWarningCategories, category]
      : disabledTriggerWarningCategories.filter((item) => item !== category)

    setSaving(true)
    setError('')
    setMessage('')

    try {
      await updateDisabledTriggerWarningCategories(nextCategories)
      setMessage('Content preferences saved.')
    } catch {
      setError('Failed to save content preferences. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="bg-background-blend space-y-6 p-4">
      <div>
        <h2 className="big-text font-semibold">Content preferences</h2>
        <p className="mt-2 text-sm opacity-70">
          Choose which trigger warning categories you want to see. Disabled
          categories will no longer trigger content warnings or blur protection
          for you.
        </p>
      </div>

      <HorizontalHR />

      {loading ? (
        <p>Loading content preferences...</p>
      ) : (
        <>
          <div className="divide-y divide-current/10">
            {TRIGGER_WARNING_CATEGORIES.map((category) => (
              <label
                key={category}
                className="flex cursor-pointer items-center justify-between gap-4 py-4"
              >
                <span className="font-medium">
                  {TRIGGER_WARNING_CATEGORY_LABELS[category]}
                </span>

                <input
                  type="checkbox"
                  checked={disabledTriggerWarningCategories.includes(category)}
                  disabled={saving}
                  onChange={(event) =>
                    void updateCategory(category, event.target.checked)
                  }
                  className="h-5 w-5 shrink-0 cursor-pointer accent-current"
                />
              </label>
            ))}
          </div>

          <p className="text-sm opacity-70">
            All categories are enabled by default. Check a category to disable
            its warnings and blur protection.
          </p>

          {error && (
            <p className="error-feedback" role="alert">
              {error}
            </p>
          )}

          {message && (
            <p className="text-sm" role="status">
              {message}
            </p>
          )}
        </>
      )}
    </section>
  )
}

export default ContentPreferencesSettings
