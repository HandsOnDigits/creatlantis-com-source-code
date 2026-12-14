import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

import { profilesApi } from '../api/index'
import RichContent from './RichContent'
import RichTextHighlight from './RichTextHighlight'
import { formatRichText } from '../utils/format-rich-text'

interface RichTextEditorProps {
  value: string
  onChange: (value: string) => void
  maxLength?: number
  minRows?: number
  placeholder?: string
  disabled?: boolean
}

interface ToolbarAction {
  label: string
  before: string
  after: string
  fallback?: string
}

interface EditorHistoryEntry {
  value: string
  selectionStart: number
  selectionEnd: number
}

const toolbarActions: ToolbarAction[] = [
  { label: 'B', before: '[b]', after: '[/b]' },
  { label: 'I', before: '[i]', after: '[/i]' },
  { label: 'U', before: '[u]', after: '[/u]' },
  { label: 'S', before: '[s]', after: '[/s]' },
  { label: 'H1', before: '# ', after: '', fallback: 'Heading' },
  { label: 'H2', before: '## ', after: '', fallback: 'Heading' },
  {
    label: 'Quote',
    before: '[quote]\n',
    after: '\n[/quote]',
    fallback: 'Quoted text',
  },
  {
    label: 'Code',
    before: '[code]\n',
    after: '\n[/code]',
    fallback: 'Code',
  },
  {
    label: 'Bullet list',
    before: '[list]\n[*] ',
    after: '\n[/list]',
    fallback: 'List item',
  },
  {
    label: 'Numbered list',
    before: '[list=1]\n[*] ',
    after: '\n[/list]',
    fallback: 'List item',
  },
]

function RichTextEditor({
  value,
  onChange,
  maxLength,
  minRows = 10,
  placeholder = 'Write something...',
  disabled = false,
}: RichTextEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const savedSelectionRef = useRef<{ start: number; end: number } | null>(null)
  const sourceRef = useRef(value)

  const undoStackRef = useRef<EditorHistoryEntry[]>([])
  const redoStackRef = useRef<EditorHistoryEntry[]>([])

  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)

  const activeColorSpanRef = useRef<{
    start: number
    end: number
    selectionStart: number
    selectionEnd: number
  } | null>(null)

  sourceRef.current = value

  const [previewHtml, setPreviewHtml] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)

  const [isFormatting, setIsFormatting] = useState(false)

  useEffect(() => {
    let cancelled = false

    if (!value.trim()) {
      setPreviewHtml('')
      setPreviewError(null)
      setPreviewLoading(false)
      return
    }

    const timeout = window.setTimeout(async () => {
      try {
        setPreviewLoading(true)
        setPreviewError(null)

        const response = await profilesApi.previewMyDescription(value)

        if (!cancelled) {
          setPreviewHtml(response.data.descriptionHtml)
        }
      } catch {
        if (!cancelled) {
          setPreviewError('Failed to generate preview.')
        }
      } finally {
        if (!cancelled) {
          setPreviewLoading(false)
        }
      }
    }, 400)

    return () => {
      cancelled = true
      window.clearTimeout(timeout)
    }
  }, [value])

  function recordHistory() {
    const textarea = textareaRef.current

    const selection = {
      start: textarea?.selectionStart ?? 0,
      end: textarea?.selectionEnd ?? 0,
    }

    undoStackRef.current.push({
      value: sourceRef.current,
      selectionStart: selection.start,
      selectionEnd: selection.end,
    })

    if (undoStackRef.current.length > 100) {
      undoStackRef.current.shift()
    }

    redoStackRef.current = []

    setCanUndo(true)
    setCanRedo(false)
  }

  function undo() {
    const textarea = textareaRef.current
    const previous = undoStackRef.current.pop()

    if (!textarea || !previous) return

    redoStackRef.current.push({
      value: sourceRef.current,
      selectionStart: textarea.selectionStart,
      selectionEnd: textarea.selectionEnd,
    })

    sourceRef.current = previous.value
    activeColorSpanRef.current = null
    savedSelectionRef.current = {
      start: previous.selectionStart,
      end: previous.selectionEnd,
    }

    onChange(previous.value)

    setCanUndo(undoStackRef.current.length > 0)
    setCanRedo(true)

    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(previous.selectionStart, previous.selectionEnd)
    })
  }

  function redo() {
    const textarea = textareaRef.current
    const next = redoStackRef.current.pop()

    if (!textarea || !next) return

    undoStackRef.current.push({
      value: sourceRef.current,
      selectionStart: textarea.selectionStart,
      selectionEnd: textarea.selectionEnd,
    })

    sourceRef.current = next.value
    activeColorSpanRef.current = null
    savedSelectionRef.current = {
      start: next.selectionStart,
      end: next.selectionEnd,
    }

    onChange(next.value)

    setCanUndo(true)
    setCanRedo(redoStackRef.current.length > 0)

    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(next.selectionStart, next.selectionEnd)
    })
  }

  function handleEditorKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (disabled) return

    const modifier = event.ctrlKey || event.metaKey
    if (!modifier) return

    const key = event.key.toLowerCase()

    if (key === 'z' && event.shiftKey) {
      event.preventDefault()
      redo()
    } else if (key === 'z') {
      event.preventDefault()
      undo()
    } else if (key === 'y') {
      event.preventDefault()
      redo()
    }
  }

  function handleTextChange(nextValue: string) {
    if (nextValue === sourceRef.current) return

    recordHistory()

    sourceRef.current = nextValue
    activeColorSpanRef.current = null

    onChange(nextValue)

    const textarea = textareaRef.current

    if (textarea) {
      savedSelectionRef.current = {
        start: textarea.selectionStart,
        end: textarea.selectionEnd,
      }
    }
  }

  async function handleFormat() {
    if (disabled || isFormatting) return

    setIsFormatting(true)

    try {
      const formatted = await formatRichText(sourceRef.current)

      if (formatted === sourceRef.current) return

      if (maxLength !== undefined && formatted.length > maxLength) {
        window.alert('Formatted text exceeds the maximum length.')
        return
      }

      recordHistory()
      sourceRef.current = formatted
      activeColorSpanRef.current = null
      onChange(formatted)

      const textarea = textareaRef.current

      if (textarea) {
        requestAnimationFrame(() => {
          textarea.focus()
          textarea.setSelectionRange(formatted.length, formatted.length)
        })
      }
    } catch (error) {
      console.error('Rich text formatting failed:', error)

      window.alert(
        error instanceof Error
          ? `Formatting failed: ${error.message}`
          : 'Failed to format text. Check the browser console.',
      )
    } finally {
      setIsFormatting(false)
    }
  }

  function insertFormatting(action: ToolbarAction) {
    const textarea = textareaRef.current
    if (!textarea || disabled) return

    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const selected = value.slice(start, end)
    const content = selected || action.fallback || 'Text'

    const insertion = `${action.before}${content}${action.after}`
    const nextValue = value.slice(0, start) + insertion + value.slice(end)

    if (maxLength !== undefined && nextValue.length > maxLength) {
      return
    }

    recordHistory()
    sourceRef.current = nextValue
    activeColorSpanRef.current = null
    onChange(nextValue)

    requestAnimationFrame(() => {
      textarea.focus()

      const selectionStart = start + action.before.length
      const selectionEnd = selectionStart + content.length

      textarea.setSelectionRange(selectionStart, selectionEnd)
    })
  }

  function insertImage() {
    const textarea = textareaRef.current
    if (!textarea || disabled) return

    const url = window.prompt('Enter an HTTPS image URL:')
    if (!url) return

    let parsedUrl: URL

    try {
      parsedUrl = new URL(url.trim())
    } catch {
      window.alert('Please enter a valid image URL.')
      return
    }

    if (parsedUrl.protocol !== 'https:') {
      window.alert('Image URLs must use HTTPS.')
      return
    }

    const alt = window.prompt('Enter image description (optional):') ?? ''

    const escapeAttribute = (input: string) =>
      input.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

    const insertion = `<img src="${escapeAttribute(parsedUrl.href)}" alt="${escapeAttribute(alt)}"/>`

    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const nextValue = value.slice(0, start) + insertion + value.slice(end)

    if (maxLength !== undefined && nextValue.length > maxLength) {
      return
    }

    recordHistory()
    sourceRef.current = nextValue
    activeColorSpanRef.current = null
    onChange(nextValue)

    requestAnimationFrame(() => {
      textarea.focus()
      const cursor = start + insertion.length
      textarea.setSelectionRange(cursor, cursor)
    })
  }

  function insertTextColor(color: string) {
    const textarea = textareaRef.current
    if (!textarea || disabled) return

    const currentSource = sourceRef.current
    const activeSpan = activeColorSpanRef.current

    let nextValue: string
    let selectionStart: number
    let selectionEnd: number
    let spanStart: number
    let spanEnd: number

    // Update the previously created span if the selection is unchanged.
    if (activeSpan) {
      const wrapper = currentSource.slice(activeSpan.start, activeSpan.end)
      const openingTag = wrapper.match(/^<span\b[^>]*>/i)

      if (openingTag && wrapper.endsWith('</span>')) {
        const updatedOpeningTag = openingTag[0].replace(
          /color:\s*[^;"]+;?/i,
          `color: ${color};`,
        )

        const updatedWrapper =
          updatedOpeningTag + wrapper.slice(openingTag[0].length)

        nextValue =
          currentSource.slice(0, activeSpan.start) +
          updatedWrapper +
          currentSource.slice(activeSpan.end)

        const offsetDifference = updatedOpeningTag.length - openingTag[0].length

        selectionStart = activeSpan.selectionStart + offsetDifference
        selectionEnd = activeSpan.selectionEnd + offsetDifference

        spanStart = activeSpan.start
        spanEnd = spanStart + updatedWrapper.length
      } else {
        activeColorSpanRef.current = null
        return
      }
    } else {
      const selection = savedSelectionRef.current

      if (!selection || selection.start === selection.end) return

      const { start, end } = selection
      const selected = currentSource.slice(start, end)

      if (!selected) return

      const openingTag = `<span style="color: ${color};">`
      const closingTag = '</span>'
      const insertion = `${openingTag}${selected}${closingTag}`

      nextValue =
        currentSource.slice(0, start) + insertion + currentSource.slice(end)

      selectionStart = start + openingTag.length
      selectionEnd = selectionStart + selected.length

      spanStart = start
      spanEnd = start + insertion.length
    }

    if (maxLength !== undefined && nextValue.length > maxLength) {
      return
    }

    if (!activeSpan) {
      recordHistory()
    }

    sourceRef.current = nextValue
    onChange(nextValue)

    savedSelectionRef.current = {
      start: selectionStart,
      end: selectionEnd,
    }

    activeColorSpanRef.current = {
      start: spanStart,
      end: spanEnd,
      selectionStart,
      selectionEnd,
    }

    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(selectionStart, selectionEnd)
    })
  }

  function saveTextSelection() {
    const textarea = textareaRef.current
    if (!textarea) return

    const { selectionStart, selectionEnd } = textarea

    const activeSpan = activeColorSpanRef.current

    if (
      activeSpan &&
      (selectionStart !== activeSpan.selectionStart ||
        selectionEnd !== activeSpan.selectionEnd)
    ) {
      activeColorSpanRef.current = null
    }

    savedSelectionRef.current = {
      start: selectionStart,
      end: selectionEnd,
    }
  }

  return (
    <div className="flex items-center gap-4 max-lg:flex-col">
      <div className="flex flex-col gap-2">
        <div
          role="toolbar"
          aria-label="Text formatting"
          className="flex flex-wrap gap-1"
        >
          <div className="bg-background-blend">
            <button
              type="button"
              disabled={disabled || !canUndo}
              onClick={undo}
              className="hover:bg-background-blend rounded border border-current/30 px-3 py-1 text-sm disabled:opacity-50"
              title="Undo (Ctrl+Z)"
            >
              Undo
            </button>
          </div>

          <div className="bg-background-blend">
            <button
              type="button"
              disabled={disabled || !canRedo}
              onClick={redo}
              className="hover:bg-background-blend rounded border border-current/30 px-3 py-1 text-sm disabled:opacity-50"
              title="Redo (Ctrl+Y)"
            >
              Redo
            </button>
          </div>

          <div className="bg-background-blend">
            <button
              type="button"
              disabled={disabled || isFormatting || !value.trim()}
              onClick={handleFormat}
              className="hover:bg-background-blend rounded border border-current/30 px-3 py-1 text-sm disabled:opacity-50"
              title="Format text"
            >
              {isFormatting ? 'Formatting...' : 'Format'}
            </button>
          </div>

          {toolbarActions.map((action) => (
            <div key={action.label} className="bg-background-blend">
              <button
                type="button"
                disabled={disabled}
                onClick={() => insertFormatting(action)}
                className="hover:bg-background-blend rounded border border-current/30 px-3 py-1 text-sm disabled:opacity-50"
                title={action.label}
              >
                {action.label}
              </button>
            </div>
          ))}

          <div className="bg-background-blend">
            <button
              type="button"
              disabled={disabled}
              onClick={insertImage}
              className="hover:bg-background-blend rounded border border-current/30 px-3 py-1 text-sm disabled:opacity-50"
              title="Insert image"
            >
              Image
            </button>
          </div>

          <div className="bg-background-blend">
            <label className="flex items-center gap-2 rounded border border-current/30 px-3 py-2 text-sm">
              Text color
              <input
                type="color"
                defaultValue="#ff0000"
                disabled={disabled}
                title="Choose text color"
                onPointerDown={saveTextSelection}
                onChange={(event) => insertTextColor(event.target.value)}
                className="h-8 w-7 cursor-pointer border-0 bg-transparent p-0"
              />
            </label>
          </div>
        </div>

        <div className="relative min-h-200 w-full">
          <RichTextHighlight value={value} />

          <textarea
            ref={textareaRef}
            value={value}
            onChange={(event) => handleTextChange(event.target.value)}
            onSelect={saveTextSelection}
            onKeyUp={saveTextSelection}
            onMouseUp={saveTextSelection}
            onKeyDown={handleEditorKeyDown}
            maxLength={maxLength}
            rows={minRows}
            disabled={disabled}
            spellCheck={false}
            placeholder={placeholder}
            className="border-style relative z-10 min-h-200 w-full resize-y bg-transparent p-4 font-mono text-sm leading-6 text-transparent caret-amber-300 selection:bg-indigo-500/30"
            style={{
              WebkitTextFillColor: 'transparent',
            }}
          />
        </div>

        <div className="flex justify-end">
          <span className="text-xs opacity-60">
            {value.length.toLocaleString()}
            {maxLength !== undefined ? ` / ${maxLength.toLocaleString()}` : ''}
          </span>
        </div>
      </div>

      <aside className="flex w-1/2 flex-col gap-2">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Preview</h3>
          {previewLoading && (
            <span className="text-xs opacity-60">Updating preview...</span>
          )}
        </div>

        {previewError ? (
          <p role="alert" className="error-feedback">
            {previewError}
          </p>
        ) : previewHtml ? (
          <div className="bg-background-blend border-style min-h-200 p-4">
            <RichContent html={previewHtml} />
          </div>
        ) : (
          <p className="border-style bg-background-blend p-4 text-sm opacity-60">
            Your formatted text preview will appear here.
          </p>
        )}
      </aside>
    </div>
  )
}

export default RichTextEditor
