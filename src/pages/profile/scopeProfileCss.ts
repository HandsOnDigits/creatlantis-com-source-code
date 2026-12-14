import postcss, { type AtRule, type Rule } from 'postcss'
import postcssNested from 'postcss-nested'

const DEFAULT_SCOPE_SELECTOR = '.ca-public-profile'

const BLOCKED_AT_RULES = new Set([
  'import',
  'charset',
  'namespace',
  'page',
  'property',
])

function scopeRule(rule: Rule, scopeSelector: string): void {
  rule.selectors = rule.selectors.map((selector) => {
    const trimmed = selector.trim()

    if (
      !trimmed ||
      /(^|[\s>+~])(?:html|body|:root|:host)\b/i.test(trimmed) ||
      trimmed.includes(':global')
    ) {
      throw new Error('Unsupported global CSS selector')
    }

    return trimmed.startsWith(scopeSelector)
      ? trimmed
      : `${scopeSelector} ${trimmed}`
  })
}

function processContainer(
  container: postcss.Container,
  scopeSelector: string,
): void {
  for (const node of [...(container.nodes ?? [])]) {
    if (node.type === 'atrule') {
      const atRule = node as AtRule
      const atRuleName = atRule.name.toLowerCase()

      if (BLOCKED_AT_RULES.has(atRuleName)) {
        throw new Error('Unsupported CSS at-rule')
      }

      if (
        atRuleName === 'media' ||
        atRuleName === 'supports' ||
        atRuleName === 'container' ||
        atRuleName === 'layer'
      ) {
        if (atRule.nodes) processContainer(atRule, scopeSelector)
        continue
      }

      if (
        atRuleName === 'keyframes' ||
        atRuleName === '-webkit-keyframes' ||
        atRuleName === 'font-face'
      ) {
        continue
      }

      throw new Error('Unsupported CSS at-rule')
    }

    if (node.type === 'rule') {
      const rule = node as Rule
      scopeRule(rule, scopeSelector)
      processContainer(rule, scopeSelector)
    }
  }
}

export function scopeProfileCss(
  css: string,
  scopeSelector = DEFAULT_SCOPE_SELECTOR,
): string {
  if (!css.trim()) return ''

  try {
    const root = postcss.parse(css)

    postcss([postcssNested()]).process(root, { from: undefined }).sync()

    processContainer(root, scopeSelector)

    return root.toString()
  } catch {
    // Invalid or unsupported CSS is not applied.
    return ''
  }
}
