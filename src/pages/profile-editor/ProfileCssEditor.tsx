import { useEffect, useRef, useState } from 'react'

import { profilesApi } from '../../api/index'
import { HorizontalHR } from '../../components/HRLines'
import { getErrorMessage } from './profileEditor.utils'

import RichTextHighlight from '../../components/RichTextHighlight'

function ProfileCssEditor() {
  const [customCss, setCustomCss] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const highlightRef = useRef<HTMLPreElement>(null)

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
          <div className="relative min-h-120 overflow-hidden rounded border border-current/30">
            <RichTextHighlight
              value={customCss}
              language="css"
              highlightRef={highlightRef}
            />

            <textarea
              value={customCss}
              ref={textareaRef}
              onScroll={(event) => {
                if (highlightRef.current) {
                  highlightRef.current.scrollTop = event.currentTarget.scrollTop
                  highlightRef.current.scrollLeft =
                    event.currentTarget.scrollLeft
                }
              }}
              onChange={(event) => {
                setCustomCss(event.target.value)
                setSuccess(false)
              }}
              maxLength={50_000}
              rows={20}
              spellCheck={false}
              className="relative z-10 block min-h-120 w-full resize-y overflow-auto bg-transparent p-4 font-mono text-sm leading-6 text-transparent caret-white selection:bg-sky-500/30"
              placeholder="/* Your profile styles */"
            />
          </div>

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
