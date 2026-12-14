import { useState } from 'react'
import { createPortal } from 'react-dom'

import RichTextEditor from '../../../components/RichTextEditor'

interface WidgetEditorModalProps {
  widgetId: string
  initialContent: string
  saving: boolean
  error: string | null
  onSave: (widgetId: string, content: string) => Promise<void>
  onClose: () => void
}

export default function WidgetEditorModal({
  widgetId,
  initialContent,
  saving,
  error,
  onSave,
  onClose,
}: WidgetEditorModalProps) {
  const [content, setContent] = useState(initialContent)

  async function handleSave() {
    await onSave(widgetId, content)
    onClose()
  }

  return createPortal(
    <div className="fixed inset-0 z-9999 flex items-center justify-center bg-black/60 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="widget-editor-title"
        className="bg-bg flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-y-auto rounded-xl border border-current/20 p-5 shadow-2xl"
      >
        <div className="mb-4 flex shrink-0 items-center justify-between border-b border-current/20 pb-3">
          <h2 id="widget-editor-title" className="text-lg font-bold">
            Custom Widget Editor
          </h2>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close editor"
          >
            ✕
          </button>
        </div>

        <RichTextEditor
          value={content}
          onChange={setContent}
          maxLength={20000}
          minRows={12}
          placeholder="Write your custom text..."
          disabled={saving}
        />

        {error && <p className="error-feedback mt-3">{error}</p>}

        <div className="mt-4 flex shrink-0 justify-end gap-3 border-t border-current/20 pt-3">
          <button type="button" onClick={onClose} disabled={saving}>
            Cancel
          </button>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="submit"
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    </div>,

    document.body,
  )
}
