import { useState } from 'react'
import { notesApi } from '../../api/index'

// Images
import wirteNoteIcon from '../../assets/images/icons/wirteNoteIcon.webp'

interface NoteComposerProps {
  username: string
  identityId: string
  contactUnavailable: boolean
}

export default function NoteComposer({
  username,
  identityId,
  contactUnavailable,
}: NoteComposerProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [content, setContent] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function sendNote() {
    if (!content.trim() || sending || contactUnavailable) return

    setSending(true)
    setError(null)

    try {
      const conversation = await notesApi.createConversation(identityId)

      await notesApi.sendMessage(conversation.conversationId, content.trim())

      setIsOpen(false)
      setContent('')

      window.location.href = `/notes?conversationId=${encodeURIComponent(conversation.conversationId)}`
    } catch (err) {
      console.error('Failed to send note:', err)
      setError(err instanceof Error ? err.message : 'Failed to send note.')
    } finally {
      setSending(false)
    }
  }

  if (contactUnavailable) return null

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label="Write a note"
        className="bg-background-blend w-fit"
      >
        <img src={wirteNoteIcon} className="navigation-icon" />
        <p className="mr-2 text-nowrap">Write a note</p>
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="note-composer-title"
            className="bg-drop-down flex size-full max-h-3/4 max-w-3/4 flex-col p-6 max-sm:h-2/3"
          >
            <h2 id="note-composer-title" className="big-text mb-2">
              Write a note to <b>{username}</b>:
            </h2>

            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              maxLength={10000}
              rows={6}
              placeholder="Write your note..."
              className="h-full max-h-[75%] w-full p-3"
              autoFocus
            />

            {error && <p className="error-feedback">{error}</p>}

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false)
                  setError(null)
                }}
                disabled={sending}
                className="cancel"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={sendNote}
                disabled={!content.trim() || sending}
                className="submit"
              >
                {sending ? 'Sending...' : 'Send'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
