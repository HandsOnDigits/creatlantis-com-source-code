import faveIcon from '../assets/images/icons/faveIcon.webp'

import NumberDisplay from './NumberDisplay'

interface FavoriteProps {
  isFavorited: boolean
  favoriteCount: number
  isAuthenticated: boolean
  disabled?: boolean
  onToggle: () => void

  countLabel?: {
    singular: string
    plural: string
  }

  loginMessage?: string

  className?: string
  buttonClassName?: string
  iconClassName?: string
}

function Favorite({
  isFavorited,
  favoriteCount,
  isAuthenticated,
  disabled = false,
  onToggle,
  countLabel = {
    singular: 'favorite',
    plural: 'favorites',
  },
  loginMessage = 'Log in to add this to your favorites.',
  className = 'flex flex-col items-center gap-2',
  buttonClassName = 'transition-opacity hover:opacity-70 disabled:opacity-40',
  iconClassName = 'feedback-icon h-12 w-12 object-contain',
}: FavoriteProps) {
  return (
    <div className={className}>
      {isAuthenticated ? (
        <button
          type="button"
          onClick={onToggle}
          disabled={disabled}
          aria-label={
            isFavorited ? 'Remove from favorites' : 'Add to favorites'
          }
          aria-pressed={isFavorited}
          className={buttonClassName}
        >
          <img
            src={faveIcon}
            alt=""
            className={`${iconClassName} ${isFavorited ? '' : 'opacity-50'}`}
          />
        </button>
      ) : (
        <span className="text-sm opacity-60">{loginMessage}</span>
      )}

      <div className="flex items-center">
        <NumberDisplay value={favoriteCount} />
        <p>{favoriteCount === 1 ? countLabel.singular : countLabel.plural}</p>
      </div>
    </div>
  )
}

export default Favorite
