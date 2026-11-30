import { useState } from 'react'

import NumberDisplay from './NumberDisplay'

// Images
import fiveStarsIcon from '../assets/images/5-stars.webp'

interface StarStatisticsProps {
  averageRating: number | null
  ratingCount: number
  userRating?: number | null
  interactive?: boolean
  disabled?: boolean
  onRate?: (rating: number) => void
}

function StarStatistics({
  averageRating,
  ratingCount,
  userRating = null,
  interactive = false,
  disabled = false,
  onRate,
}: StarStatisticsProps) {
  const [hoverRating, setHoverRating] = useState<number | null>(null)

  const displayedRating = hoverRating ?? userRating ?? averageRating ?? 0

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        className="bg-background-blend relative h-12 w-60"
        onMouseLeave={() => setHoverRating(null)}
      >
        {/* Base stars */}
        <img
          src={fiveStarsIcon}
          alt="Five stars"
          className="feedback-icon absolute inset-0 h-full w-full object-contain"
        />

        {/* Rating overlay */}
        <div
          className="absolute inset-y-0 left-0 overflow-hidden"
          style={{ width: `${(displayedRating / 5) * 100}%` }}
        >
          <img
            src={fiveStarsIcon}
            alt=""
            className="feedback-icon h-12 w-60 max-w-none object-contain"
            style={{
              filter:
                'brightness(0) saturate(100%) invert(75%) sepia(75%) saturate(600%) hue-rotate(0deg)',
            }}
          />
        </div>

        {/* Clickable stars */}
        {interactive && (
          <div className="absolute inset-0 flex">
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                onMouseEnter={() => setHoverRating(value)}
                onFocus={() => setHoverRating(value)}
                onBlur={() => setHoverRating(null)}
                onClick={() => onRate?.(value)}
                disabled={disabled}
                aria-label={`Rate ${value} out of 5 stars`}
                aria-pressed={userRating === value}
                className="h-full flex-1 disabled:cursor-not-allowed"
              />
            ))}
          </div>
        )}
      </div>

      {/* Star statistics */}
      <span>
        <var>
          {averageRating === null ? (
            '—'
          ) : (
            <NumberDisplay value={averageRating} maximumFractionDigits={1} />
          )}{' '}
          / 5
        </var>{' '}
        of{' '}
        <var>
          <NumberDisplay value={ratingCount} />
        </var>{' '}
        {ratingCount === 1 ? 'rating' : 'ratings'}
      </span>
    </div>
  )
}

export default StarStatistics
