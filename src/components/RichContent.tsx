import {
  createElement,
  useId,
  type CSSProperties,
  type ReactNode,
  type MouseEvent as ReactMouseEvent,
} from 'react'

import { parseDocument } from 'htmlparser2'
import type { ChildNode, Element as HtmlElement } from 'domhandler'
import postcss, { type Declaration } from 'postcss'

import { scopeProfileCss } from '../pages/profile/scopeProfileCss'

const ALLOWED_TAGS = new Set([
  'a',
  'b',
  'blockquote',
  'br',
  'code',
  'div',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'hr',
  'i',
  'img',
  'li',
  'ol',
  'p',
  'pre',
  's',
  'span',
  'strong',
  'table',
  'tbody',
  'td',
  'th',
  'thead',
  'tr',
  'u',
  'ul',
])

const ALLOWED_ATTRIBUTES = new Set([
  'class',
  'id',
  'title',
  'width',
  'height',
  'alt',
  'href',
  'target',
  'rel',
  'src',
  'style',
])

function parseInlineStyle(value: string): CSSProperties {
  const result: CSSProperties = {}

  try {
    const root = postcss.parse(`.inline-style { ${value} }`)

    root.walkDecls((declaration: Declaration) => {
      const property = declaration.prop.trim()

      if (!property) return

      const cssProperty = property.startsWith('--')
        ? property
        : property.replace(/-([a-z])/g, (_, letter: string) =>
            letter.toUpperCase(),
          )

      const cssValue = declaration.value
        .replace(/\s*!important\s*$/i, '')
        .trim()

      if (cssValue) {
        ;(result as Record<string, string>)[cssProperty] = cssValue
      }
    })
  } catch {
    // Invalid inline CSS is ignored.
  }

  return result
}

function isSafeUrl(value: string, image = false): boolean {
  try {
    const url = new URL(value, 'https://creatlantis.invalid')

    if (image) return url.protocol === 'https:'

    return ['http:', 'https:', 'mailto:'].includes(url.protocol)
  } catch {
    return false
  }
}

function renderNode(
  node: ChildNode,
  scopeSelector: string,
  key: string,
): ReactNode {
  if (node.type === 'text') {
    return node.data
  }

  if (node.type !== 'tag' && node.type !== 'style') {
    return null
  }

  const element = node as HtmlElement
  const tag = element.name.toLowerCase()

  // Embedded CSS is rendered as a React style element.
  if (tag === 'style') {
    const css = element.children
      .filter((child) => child.type === 'text')
      .map((child) => child.data)
      .join('')

    const scopedCss = scopeProfileCss(css, scopeSelector)

    return scopedCss ? createElement('style', { key }, scopedCss) : null
  }

  if (!ALLOWED_TAGS.has(tag)) {
    return element.children.map((child, index) =>
      renderNode(child, scopeSelector, `${key}-${index}`),
    )
  }

  const props: Record<string, unknown> = { key }

  for (const [attribute, value] of Object.entries(element.attribs)) {
    if (!ALLOWED_ATTRIBUTES.has(attribute)) continue

    if (attribute === 'href') {
      if (!isSafeUrl(value)) continue
      props.href = value
      continue
    }

    if (attribute === 'src') {
      if (tag !== 'img' || !isSafeUrl(value, true)) continue
      props.src = value
      continue
    }

    if (attribute === 'style') {
      props.style = parseInlineStyle(value)
      continue
    }

    if (attribute === 'class') {
      props.className = value
      continue
    }

    props[attribute] = value
  }

  if (tag === 'a' && props.target === '_blank') {
    props.rel = 'noopener noreferrer nofollow'
  }

  if (tag === 'img') {
    props.style = {
      maxWidth: '100%',
      height: 'auto',
      ...(props.style as CSSProperties | undefined),
    }
  }

  const children = element.children.map((child, index) =>
    renderNode(child, scopeSelector, `${key}-${index}`),
  )

  return createElement(tag, props, ...children)
}

function RichContent({
  html,
  customCss = '',
  externalLinkBehavior = 'warning',
}: {
  html: string
  customCss?: string
  externalLinkBehavior?: 'warning' | 'new-tab'
}) {
  const id = useId().replace(/:/g, '')
  const className = `rich-content-${id}`
  const scopeSelector = `.${className}`

  const document = parseDocument(html, {
    decodeEntities: true,
  })

  const content = document.children.map((node, index) =>
    renderNode(node, scopeSelector, `${id}-${index}`),
  )

  const scopedCustomCss = scopeProfileCss(customCss, scopeSelector)

  const handleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const target = event.target

    if (!(target instanceof window.Element)) return

    const anchor = target.closest('a')
    if (!anchor || !event.currentTarget.contains(anchor)) return

    const rawHref = anchor.getAttribute('href')
    if (!rawHref || !isSafeUrl(rawHref)) return

    const destination = new URL(rawHref, window.location.href)

    if (destination.protocol !== 'http:' && destination.protocol !== 'https:') {
      return
    }

    if (destination.origin === window.location.origin) return

    event.preventDefault()
    event.stopPropagation()

    if (externalLinkBehavior === 'new-tab') {
      window.open(destination.href, '_blank', 'noopener,noreferrer')
      return
    }

    const warningUrl = new URL('/external-link', window.location.origin)
    warningUrl.searchParams.set('url', destination.href)

    window.location.assign(warningUrl.href)
  }

  return (
    <div
      className={`rich-content w-full ${className}`}
      onClick={handleClick}
      style={{
        display: 'block',
        color: 'inherit',
        fontFamily: 'inherit',
        lineHeight: 1.7,
        overflowWrap: 'anywhere',
      }}
    >
      {scopedCustomCss && <style>{scopedCustomCss}</style>}

      {content}
    </div>
  )
}

export default RichContent
