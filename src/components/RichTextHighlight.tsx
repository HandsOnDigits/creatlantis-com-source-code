interface RichTextHighlightProps {
  value: string
}

interface Token {
  text: string
  className?: string
}

function tokenizeCss(value: string): Token[] {
  const tokens: Token[] = []
  const pattern = /(\s*)([-\w]+)(\s*:\s*)([^;]*)(;?)/g

  let lastIndex = 0

  for (const match of value.matchAll(pattern)) {
    const index = match.index ?? 0

    if (index > lastIndex) {
      tokens.push({ text: value.slice(lastIndex, index) })
    }

    tokens.push({ text: match[1] })
    tokens.push({ text: match[2], className: 'text-purple-300' })
    tokens.push({ text: match[3] })
    tokens.push({ text: match[4], className: 'text-orange-300' })
    tokens.push({ text: match[5] })

    lastIndex = index + match[0].length
  }

  if (lastIndex < value.length) {
    tokens.push({ text: value.slice(lastIndex) })
  }

  return tokens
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
    /(<!--[\s\S]*?-->|<\/?[a-zA-Z][^>]*>|\[[/?*]?[a-zA-Z][\w-]*(?:=[^\]]*)?\]|^#{1,6}\s.*$|!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\)|`[^`]+`|\*\*[^*]+\*\*|__[^_]+__)/gm

  const tokens: Token[] = []
  let lastIndex = 0

  for (const match of source.matchAll(pattern)) {
    const index = match.index ?? 0

    if (index > lastIndex) {
      tokens.push({ text: source.slice(lastIndex, index) })
    }

    const text = match[0]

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

function RichTextHighlight({ value }: RichTextHighlightProps) {
  const tokens = tokenize(value)

  return (
    <pre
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
