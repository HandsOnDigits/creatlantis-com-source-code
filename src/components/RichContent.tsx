import { useEffect, useRef } from 'react'

import { scopeProfileCss } from '../pages/profile/scopeProfileCss'

/*
 * !IMPORTANT DETAIL!
 * content.innerHTML = html assumes the HTML has already been sanitized.
 * Keep that sanitization responsibility in the existing content pipeline.
 */
function RichContent({
  html,
  customCss = '',
}: {
  html: string
  customCss?: string
}) {
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' })

    const style = document.createElement('style')
    style.textContent = `
      :host {
        display: block;
        color: inherit;
        font-family: inherit;
        line-height: 1.7;
        overflow-wrap: anywhere;
      }

      img {
        max-width: 100%;
        height: auto;
      }

      a {
        color: inherit;
        text-decoration: underline;
      }

      table {
        max-width: 100%;
        border-collapse: collapse;
      }

      ${scopeProfileCss(customCss, ':host')}
    `

    const content = document.createElement('div')
    content.innerHTML = html

    const handleClick = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return

      const anchor = target.closest('a')
      if (!anchor || !content.contains(anchor)) return

      const rawHref = anchor.getAttribute('href')
      if (!rawHref) return

      let destination: URL

      try {
        destination = new URL(rawHref, window.location.href)
      } catch {
        return
      }

      if (
        destination.protocol !== 'http:' &&
        destination.protocol !== 'https:'
      ) {
        return
      }

      if (destination.origin === window.location.origin) {
        return
      }

      event.preventDefault()
      event.stopPropagation()

      const warningUrl = new URL('/external-link', window.location.origin)
      warningUrl.searchParams.set('url', destination.href)

      window.location.assign(warningUrl.href)
    }

    content.addEventListener('click', handleClick)

    shadow.replaceChildren(style, content)

    return () => {
      content.removeEventListener('click', handleClick)
      shadow.replaceChildren()
    }
  }, [html, customCss])

  return <div ref={hostRef} className="w-full" />
}

export default RichContent
