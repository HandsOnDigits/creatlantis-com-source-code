import postcss, {
  type AtRule,
  type Container,
  type Declaration,
  type Node,
} from 'postcss'

const MAX_CSS_LENGTH = 50_000

const allowedAtRules = new Set([
  'media',
  'supports',
  'container',
  'layer',
  'keyframes',
  '-webkit-keyframes',
])

const forbiddenValuePatterns = [
  /url\s*\(/i,
  /image-set\s*\(/i,
  /-webkit-image-set\s*\(/i,
  /expression\s*\(/i,
  /javascript\s*:/i,
  /vbscript\s*:/i,
  /behavior\s*:/i,
  /-moz-binding/i,
  /src\s*\(/i,
  /paint\s*\(/i,
]

const forbiddenProperties = new Set(['behavior', '-moz-binding'])

function normalizeCssForChecks(value: string): string {
  return value
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(
      /\\([0-9a-fA-F]{1,6})\s?|\\([\s\S])/g,
      (_match, hex: string | undefined, escaped: string | undefined) => {
        if (hex) {
          const codePoint = Number.parseInt(hex, 16)

          return codePoint === 0 || codePoint > 0x10ffff
            ? '\uFFFD'
            : String.fromCodePoint(codePoint)
        }

        return escaped ?? ''
      },
    )
}

function isSafeValue(value: string): boolean {
  const normalized = normalizeCssForChecks(value)

  return !forbiddenValuePatterns.some((pattern) => pattern.test(normalized))
}

function isSafeSelector(selector: string): boolean {
  const normalized = normalizeCssForChecks(selector)

  return !/:host(?:-context)?\b|::slotted\b|:global\b|:deep\b/i.test(normalized)
}

function isSafeAtRule(atRule: AtRule): boolean {
  const name = atRule.name.toLowerCase()

  if (!allowedAtRules.has(name)) {
    return false
  }

  return isSafeValue(atRule.params)
}

function cleanContainer(container: Container): void {
  for (const node of [...(container.nodes ?? [])]) {
    if (node.type === 'comment') {
      node.remove()
      continue
    }

    if (node.type === 'decl') {
      cleanDeclaration(node)
      continue
    }

    if (node.type === 'rule') {
      if (!isSafeSelector(node.selector)) {
        node.remove()
        continue
      }

      cleanContainer(node)
      continue
    }

    if (node.type === 'atrule') {
      if (!isSafeAtRule(node)) {
        node.remove()
        continue
      }

      cleanContainer(node)
    }
  }
}

function cleanDeclaration(declaration: Declaration): void {
  const property = normalizeCssForChecks(declaration.prop).toLowerCase()

  if (forbiddenProperties.has(property) || !isSafeValue(declaration.value)) {
    declaration.remove()
    return
  }

  if (
    property === 'position' &&
    declaration.value.trim().toLowerCase() === 'fixed'
  ) {
    declaration.remove()
  }
}

/**
 * Sanitizes user-authored CSS for use inside an isolated Shadow DOM.
 *
 * Supports ordinary CSS, pseudo-classes, Grid, Flexbox, media queries,
 * custom properties and keyframe animations.
 */
export function sanitizeCSS(input: string): string {
  if (typeof input !== 'string' || input.length > MAX_CSS_LENGTH) {
    return ''
  }

  try {
    const root = postcss.parse(input, {
      from: undefined,
    })

    cleanContainer(root)

    return root.toString()
  } catch {
    // Invalid CSS is discarded instead of being passed to the browser.
    return ''
  }
}

/**
 * Sanitizes a CSS declaration list from an inline style attribute.
 */
export function sanitizeInlineCSS(input: string): string {
  if (typeof input !== 'string' || input.length > MAX_CSS_LENGTH) {
    return ''
  }

  try {
    const root = postcss.parse(`.content { ${input} }`, {
      from: undefined,
    })

    const rule = root.nodes[0]

    if (!rule || rule.type !== 'rule') {
      return ''
    }

    cleanContainer(rule)

    return rule.nodes
      .filter((node: Node) => node.type === 'decl')
      .map((node) => (node as Declaration).toString())
      .join('; ')
  } catch {
    return ''
  }
}
