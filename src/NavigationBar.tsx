import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth, AuthStatus } from './AuthContext'

import { profilesApi, type PublicProfile } from './api'

import { VerticalHR, HorizontalHR } from './components/HRLines'

import { useNotifications } from './NotificationContext'

import SearchAndFilter, {
  type CollectionType,
  type CollectionSort,
} from './SearchAndFilter'

import Inbox from './Inbox'

// Images
import test_icon from './assets/images/test_icon.webp'
import default_pp from './assets/images/default_pp.webp'
import more_icon from './assets/images/icons/moreIcon.webp'

interface NavigationBarProps {
  collectionType: CollectionType
  search: string
  sort: CollectionSort
  onCollectionTypeChange: (value: CollectionType) => void
  onSearchChange: (value: string) => void
  onSortChange: (value: CollectionSort) => void
}

function NavigationBar({
  collectionType,
  search,
  sort,
  onCollectionTypeChange,
  onSearchChange,
  onSortChange,
}: NavigationBarProps) {
  const { status, logout, user } = useAuth()

  const { unreadCount } = useNotifications()

  const [publicProfile, setPublicProfile] = useState<PublicProfile | null>(null)
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false)

  useEffect(() => {
    let cancelled = false

    setPublicProfile(null)

    if (!user?.username) {
      return
    }

    profilesApi
      .getByUsername(user.username)
      .then((response) => {
        if (!cancelled) {
          setPublicProfile(response.data)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPublicProfile(null)
        }
      })

    return () => {
      cancelled = true
    }
  }, [user?.username])

  const handleLogout = async () => {
    try {
      await logout()
    } finally {
      navigate('/login', { replace: true })
    }
  }

  const navigate = useNavigate()
  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const path = e.target.value
    if (path) {
      navigate(path)
    }
  }

  // Read initial theme from document class or default to dark
  const [currentTheme, setCurrentTheme] = useState(() => {
    const htmlClass = document.documentElement.className
    if (htmlClass.includes('light-theme')) return 'light'
    if (htmlClass.includes('green-theme')) return 'green'
    return 'dark'
  })

  useEffect(() => {
    // Clean up existing theme classes and apply the active one
    document.documentElement.classList.remove(
      'dark-theme',
      'light-theme',
      'green-theme',
    )
    document.documentElement.classList.add(`${currentTheme}-theme`)
    localStorage.setItem('theme', currentTheme)
  }, [currentTheme])

  return (
    <nav className="sticky top-0 z-20 flex items-center justify-between gap-4 p-4 shadow-2xs transition-colors duration-200">
      <div className="flex items-center gap-4">
        {/* Mobile search and filters */}
        <div className="lg:hidden">
          <button
            type="button"
            onClick={() => setIsMobileSearchOpen(!isMobileSearchOpen)}
            aria-expanded={isMobileSearchOpen}
            className="navigation-icon cursor-pointer"
          >
            <img src={more_icon} alt="Open search and filters" />
          </button>

          {isMobileSearchOpen && (
            <div
              className="absolute left-0 z-50 w-full p-4 shadow-md"
              id="mobile-search"
            >
              <SearchAndFilter
                collectionType={collectionType}
                search={search}
                sort={sort}
                onCollectionTypeChange={onCollectionTypeChange}
                onSearchChange={onSearchChange}
                onSortChange={onSortChange}
              />
            </div>
          )}
        </div>

        {/* Home Icon */}
        <Link to="/">
          <img
            className="max-2xl:max-w-40 2xl:max-w-60"
            src={test_icon}
            alt="Statisk logo"
          />
        </Link>
      </div>

      {/* Desktop search and filters */}
      <div className="hidden lg:block">
        <SearchAndFilter
          collectionType={collectionType}
          search={search}
          sort={sort}
          onCollectionTypeChange={onCollectionTypeChange}
          onSearchChange={onSearchChange}
          onSortChange={onSortChange}
        />
      </div>

      <div className="flex h-10 gap-4">
        {/* Drop-down menu for uploads */}
        <select
          defaultValue=""
          onChange={handleSelectChange}
          className="submit w-30"
        >
          <option value="" disabled>
            Submit
          </option>
          <option value="/upload/image">Upload Image</option>
          <option value="/upload/journal">Upload Journal</option>
        </select>
      </div>

      <div className="flex items-center gap-4">
        <VerticalHR />

        {/* Profile Dropdown Container */}
        <div className="drop-down">
          {/* User short info */}
          <div className="flex items-center gap-2" id="main-user">
            <img
              src={publicProfile?.avatarUrl ?? default_pp}
              className="navigation-icon"
            />
            <p> {user?.username ?? 'Guest'} </p>
          </div>

          {/* Drop-down container */}
          <div className="drop-down-content">
            {status === AuthStatus.Authenticated ? (
              <button id="logout" onClick={handleLogout}>
                Logout
              </button>
            ) : (
              <>
                <button className="login" onClick={() => navigate('/login')}>
                  Login
                </button>
                <button
                  className="register"
                  onClick={() => navigate('/register')}
                >
                  Sign up
                </button>
              </>
            )}

            {user && (
              <>
                <button
                  id="main-profile"
                  onClick={() =>
                    navigate(`/profile/${encodeURIComponent(user.username)}`)
                  }
                >
                  My Profile
                </button>

                <button
                  onClick={() => navigate('/posts/pending')}
                  className="edit"
                >
                  Pending Posts
                </button>
              </>
            )}

            {/* Inbox */}
            <div className="hidden max-lg:block">
              <HorizontalHR />

              <Inbox unreadCount={unreadCount} status={status} />
            </div>

            <HorizontalHR />

            <div>
              <p>Switch theme</p>

              {/* Theme Switcher Controls */}
              <div>
                <button
                  id="dark-theme-option"
                  className="theme-option"
                  onClick={() => setCurrentTheme('dark')}
                ></button>
                <button
                  id="light-theme-option"
                  className="theme-option"
                  onClick={() => setCurrentTheme('light')}
                ></button>
                <button
                  id="green-theme-option"
                  className="theme-option"
                  onClick={() => setCurrentTheme('green')}
                ></button>
              </div>
            </div>

            {status === AuthStatus.Authenticated && (
              <>
                <HorizontalHR />

                <button id="edit" onClick={() => navigate('/settings')}>
                  Settings
                </button>
              </>
            )}
          </div>
        </div>

        <div className="max-lg:hidden">
          <Inbox unreadCount={unreadCount} status={status} />
        </div>
      </div>
    </nav>
  )
}

export default NavigationBar
