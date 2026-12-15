import { useState } from 'react'

import { reportsApi } from '../../api/index'

import { reportReasons } from './reportReasons'
import type { ReportDialogProps } from './report.types'

import { HorizontalHR, VerticalHR } from '../HRLines'

function ReportDialog({
  targetType,
  targetId,
  onClose,
  onSubmitted,
}: ReportDialogProps) {
  const [reason, setReason] = useState('')
  const [description, setDescription] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)

  async function submitReport() {
    if (!reason || loading) return

    setLoading(true)
    setError(null)

    try {
      await reportsApi.create({
        targetType,
        targetId,
        reason: reason as (typeof reportReasons)[number]['value'],
        description: description.trim() || null,
      })

      onSubmitted()
      setSubmitted(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit report.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !loading) {
          onClose()
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-dialog-title"
        className="bg-background bg-drop-down border-style flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden"
      >
        <header className="flex items-center justify-between gap-4 p-5">
          <h2 id="report-dialog-title" className="extra-big-text">
            {submitted ? 'Report submitted' : 'Report content'}
          </h2>

          {!submitted && (
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="cancel"
            >
              Close
            </button>
          )}
        </header>

        <HorizontalHR />

        {submitted ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
            <div
              className="flex size-16 items-center justify-center rounded-full bg-green-500/10 text-green-500"
              aria-hidden="true"
            >
              <span className="text-4xl">✓</span>
            </div>

            <h3 className="extra-big-text">Thank you for your report!</h3>

            <p className="max-w-md opacity-70">
              Your report has been successfully submitted. Thank you for helping
              keep CreAtlantis a safe and welcoming community.
            </p>
          </div>
        ) : (
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
            <fieldset className="space-y-3">
              <legend className="mb-3 font-semibold">
                Why are you reporting this?
              </legend>

              {reportReasons.map((option) => (
                <label
                  key={option.value}
                  className={`border-style bg-background-blend flex cursor-pointer gap-3 p-3 transition-colors ${
                    reason === option.value
                      ? 'border-current bg-current/5'
                      : 'border-current/20'
                  }`}
                >
                  <input
                    type="radio"
                    name="report-reason"
                    value={option.value}
                    checked={reason === option.value}
                    onChange={() => setReason(option.value)}
                    disabled={loading}
                    className="mt-1 shrink-0"
                  />

                  <span className="min-w-0">
                    <span className="block font-medium">{option.label}</span>
                    <span className="mt-1 block text-sm opacity-70">
                      {option.description}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>

            <div className="space-y-2">
              <label htmlFor="report-description" className="font-semibold">
                Additional details (optional)
              </label>

              <p className="text-sm opacity-70">
                Provide any context that could help our moderation team review
                this report.
              </p>

              <textarea
                id="report-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={2000}
                rows={4}
                disabled={loading}
                placeholder="Explain what concerns you about this content..."
                className="bg-background-blend w-full resize-y p-3"
              />

              <p className="text-right text-xs opacity-60">
                {description.length}/2000
              </p>
            </div>

            {error && <p className="error-feedback">{error}</p>}
          </div>
        )}

        {submitted ? (
          <footer className="bg-drop-down light-to-dark-gradient flex justify-center gap-4 p-4">
            <VerticalHR />

            <button type="button" onClick={onClose} className="submit">
              Close
            </button>

            <VerticalHR />
          </footer>
        ) : (
          <footer className="bg-drop-down light-to-dark-gradient flex justify-center gap-3 p-4">
            <VerticalHR />

            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="cancel"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={() => void submitReport()}
              disabled={!reason || loading}
              className="submit"
            >
              {loading ? 'Submitting...' : 'Report'}
            </button>

            <VerticalHR />
          </footer>
        )}
      </section>
    </div>
  )
}

export default ReportDialog
