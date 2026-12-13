import { useEffect, useState } from 'react'

import { profilesApi } from '../../api/index'
import { HorizontalHR } from '../../components/HRLines'
import { getErrorMessage } from './profileEditor.utils'

function ProfileAboutEditor() {
  const [description, setDescription] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function loadDescription() {
      try {
        setLoading(true)
        setError(null)

        const response = await profilesApi.getMyCustomization()

        if (!cancelled) {
          setDescription(response.data.description ?? '')
        }
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Failed to load About me.'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadDescription()

    return () => {
      cancelled = true
    }
  }, [])

  async function saveDescription() {
    try {
      setSaving(true)
      setError(null)
      setSuccess(false)

      const response = await profilesApi.updateMyCustomization({
        description,
      })

      setDescription(response.data.description ?? '')
      setSuccess(true)
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save About me.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-bold">About me</h2>
        <HorizontalHR />
        <p>
          Write a description that visitors can read on your profile. Basic HTML
          formatting is supported.
        </p>
      </div>

      {loading ? (
        <p className="text-sm opacity-60">Loading About me...</p>
      ) : (
        <>
          <textarea
            value={description}
            onChange={(event) => {
              setDescription(event.target.value)
              setSuccess(false)
            }}
            maxLength={20_000}
            rows={10}
            spellCheck={false}
            className="bg-background-blend w-full resize-y rounded border border-current/30 p-4 font-mono text-sm"
            placeholder="<p>Tell visitors about yourself...</p>"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>{description.length.toLocaleString()} / 20,000 characters</p>

            <button
              type="button"
              onClick={saveDescription}
              disabled={saving}
              className="save"
            >
              {saving ? 'Saving...' : 'Save About me'}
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
          About me saved.
        </p>
      )}
    </section>
  )
}

export default ProfileAboutEditor
