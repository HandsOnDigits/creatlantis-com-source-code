import sanitizeHtml from 'sanitize-html'
import { parseDocument } from 'htmlparser2'
import { render } from 'dom-serializer'
import { Text, type ChildNode, type ParentNode } from 'domhandler'

import { sanitizeCSS, sanitizeInlineCSS } from './css-sanitizer'

const sanitizeOptions: sanitizeHtml.IOptions = {
  allowedTags: [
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
  ],

  allowedAttributes: {
    a: ['href', 'target', 'rel', 'title'],
    img: ['src', 'alt', 'title', 'width', 'height'],
    '*': ['class', 'id', 'style'],
  },

  allowedSchemes: ['http', 'https', 'mailto'],

  allowedSchemesByTag: {
    img: ['https'],
  },

  allowProtocolRelative: false,

  transformTags: {
    '*': (tagName, attribs) => {
      if (typeof attribs.style === 'string') {
        const sanitizedStyle = sanitizeInlineCSS(attribs.style)

        if (sanitizedStyle) {
          attribs.style = sanitizedStyle
        } else {
          delete attribs.style
        }
      }

      return {
        tagName,
        attribs,
      }
    },

    a: sanitizeHtml.simpleTransform(
      'a',
      {
        target: '_blank',
        rel: 'noopener noreferrer nofollow',
      },
      true,
    ),
  },
}

/**
 * Replaces style elements with harmless text placeholders.
 *
 * Their sanitized CSS is restored only after sanitize-html has processed
 * the rest of the document. This avoids allowing style as an HTML tag.
 */
function extractStyleElements(
  nodes: ChildNode[],
  parent: ParentNode,
  styles: Map<string, string>,
  prefix: string,
): ChildNode[] {
  return nodes.map((node) => {
    if (node.type === 'style') {
      const css = node.children
        .filter((child) => child.type === 'text')
        .map((child) => child.data)
        .join('')

      const sanitizedCSS = sanitizeCSS(css)

      // Never restore CSS that could terminate its HTML style element.
      if (/<\/style/i.test(sanitizedCSS)) {
        return new Text('')
      }

      const token = `${prefix}${styles.size}END`
      styles.set(token, sanitizedCSS)

      const placeholder = new Text(token)
      placeholder.parent = parent

      return placeholder
    }

    if ('children' in node) {
      node.children = extractStyleElements(node.children, node, styles, prefix)
    }

    node.parent = parent
    return node
  })
}

/**
 * Sanitizes HTML using the shared CreAtlantis HTML policy.
 *
 * Always call this function on the server.
 */
export function sanitizeHTML(input: string): string {
  if (typeof input !== 'string') {
    throw new TypeError('HTML input must be a string.')
  }

  const document = parseDocument(input, {
    decodeEntities: true,
  })

  let prefix = `CREATLANTISSTYLEPLACEHOLDER${crypto.randomUUID()}`

  while (input.includes(prefix)) {
    prefix = `CREATLANTISSTYLEPLACEHOLDER${crypto.randomUUID()}`
  }

  const styles = new Map<string, string>()

  document.children = extractStyleElements(
    document.children,
    document,
    styles,
    prefix,
  )

  const preprocessedHTML = render(document)
  let sanitizedHTML = sanitizeHtml(preprocessedHTML, sanitizeOptions)

  for (const [token, css] of styles) {
    if (css) {
      sanitizedHTML = sanitizedHTML.replace(token, `<style>${css}</style>`)
    } else {
      sanitizedHTML = sanitizedHTML.replace(token, '')
    }
  }

  return sanitizedHTML
}
