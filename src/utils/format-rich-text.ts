import * as prettier from 'prettier/standalone'
import markdownPlugin from 'prettier/plugins/markdown'
import htmlPlugin from 'prettier/plugins/html'

function formatBbCode(value: string): string {
  return value
    .replace(/\[quote\]\s*/gi, '[quote]\n')
    .replace(/\s*\[\/quote\]/gi, '\n[/quote]')
    .replace(/\[list(?:=1)?\]\s*/gi, (tag) => `${tag}\n`)
    .replace(/\s*\[\/list\]/gi, '\n[/list]')
    .replace(/\s*\[\*\]\s*/g, '\n[*] ')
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
          // Add a blank line before Markdown headings.
          .replace(/([^\n])\n(#{1,6}(?:\s|$))/g, '$1\n\n$2')
          .replace(/([^\n])\n(<(?:div|p|section|blockquote)\b)/gi, '$1\n\n$2')
      )
    })
    .join('')
}

export async function formatRichText(value: string): Promise<string> {
  if (!value.trim()) return value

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
    /\[quote\]([\s\S]*?)\[\/quote\]/gi,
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

  formatted = formatBbCode(formatted)

  formatted = formatted.replace(
    /RICH_TEXT_(?:CODE|BBCODE)_BLOCK_(\d+)_END/g,
    (_, index: string) => protectedBlocks[Number(index)],
  )

  return formatted
}
