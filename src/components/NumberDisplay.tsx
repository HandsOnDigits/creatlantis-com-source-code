import { useState } from 'react'

interface NumberDisplayProps {
  value: number
  locale?: string
  maximumFractionDigits?: number
  className?: string
}

function NumberDisplay({
  value,
  locale = 'en',
  maximumFractionDigits = 1,
  className = '',
}: NumberDisplayProps) {
  const [hovered, setHovered] = useState(false)
  const [expanded, setExpanded] = useState(false)

  const compact = new Intl.NumberFormat(locale, {
    notation: 'compact',
    compactDisplay: 'short',
    maximumFractionDigits,
  }).format(value)

  const full = new Intl.NumberFormat(locale).format(value)

  const showFull = hovered || expanded

  return (
    <button
      type="button"
      className={`h-5 w-fit cursor-pointer ${className}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      onClick={() => setExpanded((current) => !current)}
      title={full}
      aria-label={full}
      aria-pressed={expanded}
    >
      <var className="mr-1">{showFull ? full : compact}</var>
    </button>
  )
}

export default NumberDisplay
