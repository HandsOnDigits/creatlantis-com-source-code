interface RichTextHighlightProps {
  value: string
  language?: 'html' | 'css'
  highlightRef?: React.RefObject<HTMLPreElement | null>
}

interface Token {
  text: string
  className?: string
}

function tokenizeCss(value: string): Token[] {
  const tokens: Token[] = []
  const pattern =
    /(\/\*[\s\S]*?\*\/|@[a-z-]+|#[\w-]+|\.[\w-]+|[a-zA-Z][\w-]*(?=\s*\{)|[-\w]+(?=\s*:)|#[0-9a-fA-F]{3,8}\b|\b\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|s|ms)?\b|[{}:;,])/gi

  let lastIndex = 0

  for (const match of value.matchAll(pattern)) {
    const index = match.index ?? 0
    const text = match[0]

    if (index > lastIndex) {
      tokens.push({ text: value.slice(lastIndex, index) })
    }

    let className = 'text-orange-300'

    if (text.startsWith('/*')) {
      className = 'text-slate-500'
    } else if (text.startsWith('@')) {
      className = 'text-pink-300'
    } else if (/^#[0-9a-fA-F]{3,8}$/.test(text)) {
      className = 'text-amber-300'
    } else if (/^\d/.test(text)) {
      className = 'text-emerald-300'
    } else if (text.startsWith('.') || text.startsWith('#')) {
      className = 'text-sky-300'
    } else if (/^[{}:;,]$/.test(text)) {
      className = 'text-slate-400'
    } else if (/^[-\w]+$/.test(text)) {
      className = 'text-purple-300'
    }

    tokens.push({ text, className })
    lastIndex = index + text.length
  }

  if (lastIndex < value.length) {
    tokens.push({ text: value.slice(lastIndex) })
  }

  return tokens
}

function tokenizeStyleBlock(value: string): Token[] {
  const opening = value.match(/^<style\b[^>]*>/i)

  if (!opening) return tokenizeCss(value)

  const closingIndex = value.toLowerCase().lastIndexOf('</style>')

  if (closingIndex === -1) return tokenizeCss(value)

  const openingTag = opening[0]
  const css = value.slice(openingTag.length, closingIndex)
  const closingTag = value.slice(closingIndex)

  return [
    { text: openingTag, className: 'text-sky-300' },
    ...tokenizeCss(css),
    { text: closingTag, className: 'text-sky-300' },
  ]
}

function tokenizeHtmlTag(tag: string): Token[] {
  const tokens: Token[] = []
  const opening = tag.match(/^(<\/?)([a-zA-Z][\w:-]*)/)

  if (!opening) {
    return [{ text: tag, className: 'text-sky-400' }]
  }

  tokens.push({ text: opening[1], className: 'text-sky-300' })
  tokens.push({ text: opening[2], className: 'text-sky-300' })

  const remainder = tag.slice(opening[0].length)
  const attributePattern = /(\s+)([-\w:]+)(\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+)/g

  let lastIndex = 0

  for (const match of remainder.matchAll(attributePattern)) {
    const index = match.index ?? 0

    if (index > lastIndex) {
      tokens.push({ text: remainder.slice(lastIndex, index) })
    }

    tokens.push({ text: match[1] })
    tokens.push({ text: match[2], className: 'text-violet-300' })
    tokens.push({ text: match[3] })

    if (match[2].toLowerCase() === 'style') {
      const quote = match[4][0]
      const css = match[4].slice(1, -1)

      tokens.push({ text: quote })
      tokens.push(...tokenizeCss(css))
      tokens.push({ text: quote })
    } else {
      tokens.push({ text: match[4], className: 'text-emerald-300' })
    }

    lastIndex = index + match[0].length
  }

  if (lastIndex < remainder.length) {
    tokens.push({ text: remainder.slice(lastIndex) })
  }

  return tokens
}

function tokenize(source: string): Token[] {
  const pattern =
    /(<!--[\s\S]*?-->|<style\b[^>]*>[\s\S]*?<\/style>|<\/?[a-zA-Z][^>]*>|\[[/?*]?[a-zA-Z][\w-]*(?:=[^\]]*)?\]|^#{1,6}\s.*$|!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\)|`[^`]+`|\*\*[^*]+\*\*|__[^_]+__)/gm

  const tokens: Token[] = []
  let lastIndex = 0

  for (const match of source.matchAll(pattern)) {
    const index = match.index ?? 0

    if (index > lastIndex) {
      tokens.push({ text: source.slice(lastIndex, index) })
    }

    const text = match[0]

    if (/^<style\b/i.test(text)) {
      tokens.push(...tokenizeStyleBlock(text))
      lastIndex = index + text.length
      continue
    }

    if (text.startsWith('<!--')) {
      tokens.push({ text, className: 'text-slate-500' })
    } else if (text.startsWith('<')) {
      tokens.push(...tokenizeHtmlTag(text))
    } else if (text.startsWith('#')) {
      tokens.push({
        text,
        className: 'font-bold text-amber-300 underline decoration-amber-300/40',
      })
    } else if (text.startsWith('[') && text.includes('](')) {
      tokens.push({ text, className: 'text-cyan-300' })
    } else if (text.startsWith('[')) {
      tokens.push({ text, className: 'text-rose-300' })
    } else if (text.startsWith('![')) {
      tokens.push({ text, className: 'text-cyan-300' })
    } else if (text.startsWith('`')) {
      tokens.push({ text, className: 'text-green-300' })
    } else {
      tokens.push({ text, className: 'font-bold text-foreground' })
    }

    lastIndex = index + text.length
  }

  if (lastIndex < source.length) {
    tokens.push({ text: source.slice(lastIndex) })
  }

  return tokens
}

function RichTextHighlight({
  value,
  language = 'html',
  highlightRef,
}: RichTextHighlightProps) {
  const tokens = language === 'css' ? tokenizeCss(value) : tokenize(value)

  return (
    <pre
      ref={highlightRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 m-0 overflow-hidden bg-slate-950 p-4 font-mono text-sm leading-6 wrap-break-word whitespace-pre-wrap text-slate-300"
    >
      {tokens.map((token, index) => (
        <span key={index} className={token.className}>
          {token.text}
        </span>
      ))}
      {'\n'}
    </pre>
  )
}

export default RichTextHighlight
