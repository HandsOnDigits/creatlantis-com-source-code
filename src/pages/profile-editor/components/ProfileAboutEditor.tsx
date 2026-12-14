import { useEffect, useState } from 'react'

import { profilesApi } from '../../../api/index'
import { HorizontalHR, VerticalHR } from '../../../components/HRLines'
import RichTextEditor from '../../../components/RichTextEditor'
import { getErrorMessage } from '../profileEditor.utils'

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
          Write a description that visitors can read on your profile. BBCode,
          Markdown, and HTML formatting are supported.
        </p>
      </div>

      {loading ? (
        <p className="text-sm opacity-60">Loading About me...</p>
      ) : (
        <>
          <div className="self-center">
            <RichTextEditor
              value={description}
              onChange={(value) => {
                setDescription(value)
                setSuccess(false)
              }}
              maxLength={20_000}
              minRows={10}
              placeholder="Tell visitors about yourself..."
              disabled={saving}
            />
          </div>
          <div className="light-to-dark-gradient flex justify-center gap-3">
            <VerticalHR />

            <button
              type="button"
              onClick={saveDescription}
              disabled={saving}
              className="save"
            >
              {saving ? 'Saving...' : 'Save'}
            </button>

            <VerticalHR />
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
