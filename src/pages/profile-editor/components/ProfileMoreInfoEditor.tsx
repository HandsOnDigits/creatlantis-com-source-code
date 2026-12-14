import { useEffect, useState } from 'react'

import { profilesApi, type ProfileMoreInfo } from '../../../api/index'
import { HorizontalHR, VerticalHR } from '../../../components/HRLines'
import { getErrorMessage } from '../profileEditor.utils'

const EMPTY_MORE_INFO: ProfileMoreInfo = {
  hobbies: [],
  interests: [],
  favoriteFoods: [],
  customFields: [],
}

function ProfileMoreInfoEditor() {
  const [moreInfo, setMoreInfo] = useState<ProfileMoreInfo>(EMPTY_MORE_INFO)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function loadMoreInfo() {
      try {
        setLoading(true)
        setError(null)

        const response = await profilesApi.getMyCustomization()

        if (!cancelled) {
          setMoreInfo(response.data.moreInfo ?? EMPTY_MORE_INFO)
        }
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Failed to load More info.'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadMoreInfo()

    return () => {
      cancelled = true
    }
  }, [])

  async function saveMoreInfo() {
    try {
      setSaving(true)
      setError(null)
      setSuccess(false)

      const cleanedMoreInfo: ProfileMoreInfo = {
        hobbies: moreInfo.hobbies
          .map((value) => value.trim().slice(0, 100))
          .filter(Boolean)
          .slice(0, 30),
        interests: moreInfo.interests
          .map((value) => value.trim().slice(0, 100))
          .filter(Boolean)
          .slice(0, 30),
        favoriteFoods: moreInfo.favoriteFoods
          .map((value) => value.trim().slice(0, 100))
          .filter(Boolean)
          .slice(0, 30),
        customFields: moreInfo.customFields
          .map((field) => ({
            label: field.label.trim().slice(0, 50),
            value: field.value.trim().slice(0, 500),
          }))
          .filter((field) => field.label && field.value)
          .slice(0, 30),
      }

      const response = await profilesApi.updateMyCustomization({
        moreInfo: cleanedMoreInfo,
      })

      setMoreInfo(response.data.moreInfo)
      setSuccess(true)
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save More info.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-bold">More info</h2>
        <HorizontalHR />
        <p>
          Share more about yourself. Leave fields empty if you don't want them
          displayed on your public profile.
        </p>
      </div>

      {loading ? (
        <p className="text-sm opacity-60">Loading More info...</p>
      ) : (
        <>
          {(
            [
              ['hobbies', 'Hobbies'],
              ['interests', 'Interests'],
              ['favoriteFoods', 'Favorite foods'],
            ] as const
          ).map(([field, label]) => (
            <label key={field} className="flex flex-col gap-2">
              <span className="font-semibold">{label}</span>
              <textarea
                value={moreInfo[field].join('\n')}
                onChange={(event) => {
                  setMoreInfo((current) => ({
                    ...current,
                    [field]: event.target.value.split('\n').slice(0, 30),
                  }))
                  setSuccess(false)
                }}
                maxLength={3030}
                rows={3}
                className="w-full resize-y p-3"
                placeholder="Enter one item per line"
              />
            </label>
          ))}

          <div className="flex flex-col gap-3">
            <h3 className="font-semibold">Custom fields</h3>

            {moreInfo.customFields.map((field, index) => (
              <div
                key={index}
                className="bg-background-blend flex flex-col gap-2 rounded border border-current/20 p-3"
              >
                <input
                  value={field.label}
                  onChange={(event) => {
                    setMoreInfo((current) => ({
                      ...current,
                      customFields: current.customFields.map((item, i) =>
                        i === index
                          ? { ...item, label: event.target.value }
                          : item,
                      ),
                    }))
                    setSuccess(false)
                  }}
                  maxLength={50}
                  placeholder="Field name"
                  className="border-style bg-background-blend w-full p-2"
                />

                <textarea
                  value={field.value}
                  onChange={(event) => {
                    setMoreInfo((current) => ({
                      ...current,
                      customFields: current.customFields.map((item, i) =>
                        i === index
                          ? { ...item, value: event.target.value }
                          : item,
                      ),
                    }))
                    setSuccess(false)
                  }}
                  maxLength={500}
                  rows={2}
                  placeholder="Field value"
                  className="w-full resize-y p-3"
                />

                <button
                  type="button"
                  className="delete self-start"
                  onClick={() => {
                    setMoreInfo((current) => ({
                      ...current,
                      customFields: current.customFields.filter(
                        (_, i) => i !== index,
                      ),
                    }))
                    setSuccess(false)
                  }}
                >
                  Remove
                </button>
              </div>
            ))}

            <div className="light-to-dark-gradient flex justify-center gap-3">
              <VerticalHR />

              <button
                type="button"
                className="cancel self-start"
                disabled={moreInfo.customFields.length >= 30}
                onClick={() => {
                  setMoreInfo((current) => ({
                    ...current,
                    customFields: [
                      ...current.customFields,
                      { label: '', value: '' },
                    ],
                  }))
                  setSuccess(false)
                }}
              >
                Add custom field
              </button>

              <button
                type="button"
                onClick={saveMoreInfo}
                disabled={saving}
                className="save"
              >
                {saving ? 'Saving...' : 'Save'}
              </button>

              {success && (
                <p role="status" className="text-green-500">
                  More info saved.
                </p>
              )}

              <VerticalHR />
            </div>
          </div>
        </>
      )}

      {error && (
        <p role="alert" className="error-feedback">
          {error}
        </p>
      )}
    </section>
  )
}

export default ProfileMoreInfoEditor
