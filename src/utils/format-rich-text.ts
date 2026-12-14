import * as prettier from 'prettier/standalone'
import markdownPlugin from 'prettier/plugins/markdown'
import htmlPlugin from 'prettier/plugins/html'

import cssPlugin from 'prettier/plugins/postcss'

function formatBbCode(value: string): string {
  return value
    .replace(/\[quote\]\s*/gi, '[quote]\n')
    .replace(/\s*\[\/quote\]/gi, '\n[/quote]')
    .replace(/\[list(?:=1)?\]\s*/gi, (tag) => `${tag}\n`)
    .replace(/\s*\[\/list\]/gi, '\n[/list]')
    .replace(/\s*\[\*\]\s*/g, '\n[*] ')
    .replace(/\[\*]\s*/g, '\n[*] ')
    .replace(/\n{2,}(?=\[\*])/g, '\n')
}

export async function formatCssBlock(value: string): Promise<string> {
  return prettier.format(value, {
    parser: 'css',
    plugins: [cssPlugin],
    tabWidth: 2,
    useTabs: false,
    printWidth: 80,
    endOfLine: 'lf',
  })
}

function isStandaloneCss(value: string): boolean {
  return (
    !/[<>\[\]`]/.test(value) && /(?:^|\n)\s*[^{}\n]+\s*\{[\s\S]*?\}/.test(value)
  )
}

function normalizeMarkdownHeadings(value: string): string {
  return value
    .split(/(```[\s\S]*?```)/g)
    .map((part) => {
      if (part.startsWith('```')) return part

      return (
        part
          .replace(
            /(<\/(?:div|p|section|blockquote)>)\s*(#{1,6})(?=\S)/gi,
            '$1\n\n$2 ',
          )
          // Add a space after Markdown heading markers.
          .replace(/^(#{1,6})(?=\S)(?!#)/gm, '$1 ')
          .replace(/^(#{1,6}\s[^\n]+)\n(?!\n)(?=\S)/gm, '$1\n\n')
          // Add a blank line before Markdown headings.
          .replace(/([^\n])\n(#{1,6}(?:\s|$))/g, '$1\n\n$2')
          .replace(/([^\n])\n(<(?:div|p|section|blockquote)\b)/gi, '$1\n\n$2')
      )
    })
    .join('')
}

function isHtmlDocument(value: string): boolean {
  return /^\s*<(?:!doctype|html|head|body|div|section|article|header|footer|nav|main|aside|table|form|ul|ol|blockquote|p)\b/i.test(
    value,
  )
}

export async function formatRichText(value: string): Promise<string> {
  if (!value.trim()) return value

  if (isHtmlDocument(value)) {
    return prettier.format(value, {
      parser: 'html',
      plugins: [htmlPlugin],
      tabWidth: 2,
      useTabs: false,
      printWidth: 100,
      htmlWhitespaceSensitivity: 'ignore',
      endOfLine: 'lf',
    })
  }

  if (isStandaloneCss(value)) {
    return formatCssBlock(value)
  }

  const protectedBlocks: string[] = []

  const protectedValue = value.replace(
    /\[code\]([\s\S]*?)\[\/code\]/gi,
    (match) => {
      const placeholder = `RICH_TEXT_CODE_BLOCK_${protectedBlocks.length}_END`
      protectedBlocks.push(match)
      return placeholder
    },
  )

  const protectedBbCodeValue = protectedValue.replace(
    /\[(quote|list)(?:=1)?\]([\s\S]*?)\[\/\1\]/gi,
    (match) => {
      const placeholder = `RICH_TEXT_BBCODE_BLOCK_${protectedBlocks.length}_END`
      protectedBlocks.push(match)
      return `\n\n${placeholder}\n\n`
    },
  )

  const normalizedValue = normalizeMarkdownHeadings(protectedBbCodeValue)

  let formatted = await prettier.format(normalizedValue, {
    parser: 'markdown',
    plugins: [markdownPlugin, htmlPlugin],
    tabWidth: 2,
    useTabs: false,
    proseWrap: 'preserve',
    endOfLine: 'lf',
  })

  for (let index = 0; index < protectedBlocks.length; index++) {
    const restoredBlock = protectedBlocks[index]

    const placeholder = new RegExp(
      `RICH_TEXT_(?:CODE|BBCODE)_BLOCK_${index}_END`,
      'g',
    )

    formatted = formatted.replace(placeholder, () => restoredBlock)
  }

  formatted = formatBbCode(formatted)

  return formatted
}
