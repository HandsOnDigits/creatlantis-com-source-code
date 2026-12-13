import { useEffect, useState } from 'react'

import { profilesApi } from '../../api/index'
import { HorizontalHR } from '../../components/HRLines'
import { getErrorMessage } from './profileEditor.utils'

function ProfileCssEditor() {
  const [customCss, setCustomCss] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function loadCss() {
      try {
        setLoading(true)
        setError(null)

        const response = await profilesApi.getMyCustomization()

        if (!cancelled) {
          setCustomCss(response.data.customCss ?? '')
        }
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Failed to load custom CSS.'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadCss()

    return () => {
      cancelled = true
    }
  }, [])

  async function saveCss() {
    try {
      setSaving(true)
      setError(null)
      setSuccess(false)

      const response = await profilesApi.updateMyCustomization({
        customCss,
      })

      setCustomCss(response.data.customCss ?? '')
      setSuccess(true)
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save custom CSS.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-bold">Custom CSS</h2>

        <HorizontalHR />

        <p className="mt-1">
          Customize the appearance of your public profile using CSS.
        </p>
      </div>

      {loading ? (
        <p className="text-sm opacity-60">Loading CSS editor...</p>
      ) : (
        <>
          <textarea
            value={customCss}
            onChange={(event) => {
              setCustomCss(event.target.value)
              setSuccess(false)
            }}
            maxLength={50_000}
            rows={20}
            spellCheck={false}
            className="bg-background-blend w-full resize-y rounded border border-current/30 p-4 font-mono text-sm"
            placeholder="/* Your profile styles */"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>{customCss.length.toLocaleString()} / 50,000 characters</p>

            <button
              type="button"
              onClick={saveCss}
              disabled={saving}
              className="save"
            >
              {saving ? 'Saving...' : 'Save CSS'}
            </button>
          </div>
        </>
      )}

      {error && (
        <p role="alert" className="error-feedback">
          {error}
        </p>
      )}

      {success && (
        <p role="status" className="text-green-500">
          Custom CSS saved.
        </p>
      )}
    </section>
  )
}

export default ProfileCssEditor
