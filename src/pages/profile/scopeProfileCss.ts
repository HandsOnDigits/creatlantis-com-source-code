import postcss, { type AtRule, type Rule } from 'postcss'

const DEFAULT_SCOPE_SELECTOR = '.ca-public-profile'

const BLOCKED_AT_RULES = new Set([
  'import',
  'charset',
  'namespace',
  'page',
  'property',
])

function scopeRule(rule: Rule, scopeSelector: string): void {
  const selectors: string[] = []

  // PostCSS parses selector lists without splitting commas inside functions.
  // We use its selector parser through the rule's selector text below.
  const parts = rule.selectors

  for (const selector of parts) {
    const trimmed = selector.trim()

    if (
      !trimmed ||
      /(^|[\s>+~])(?:html|body|:root|:host)\b/i.test(trimmed) ||
      trimmed.includes(':global')
    ) {
      throw new Error('Unsupported global CSS selector')
    }

    selectors.push(
      trimmed.startsWith(scopeSelector)
        ? trimmed
        : `${scopeSelector} ${trimmed}`,
    )
  }

  rule.selector = selectors.join(', ')
}

function processContainer(
  container: postcss.Container,
  scopeSelector: string,
): void {
  for (const node of [...(container.nodes ?? [])]) {
    if (node.type === 'atrule') {
      const atRule = node as AtRule

      if (BLOCKED_AT_RULES.has(atRule.name.toLowerCase())) {
        throw new Error('Unsupported CSS at-rule')
      }

      const atRuleName = atRule.name.toLowerCase()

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
        // These rules must not have their contents profile-scoped.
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
    processContainer(root, scopeSelector)
    return root.toString()
  } catch {
    // Invalid or unsupported CSS is not applied.
    return ''
  }
}
