import { Link } from 'react-router-dom'
import { AuthStatus } from './AuthContext'

// Images
import inbox_icon from '../assets/images/icons/inboxIcon.webp'
import bell_icon from '../assets/images/icons/bellIcon.webp'

interface InboxProps {
  status: AuthStatus
  unreadCount: number
}

function Inbox({ status, unreadCount }: InboxProps) {
  return (
    <>
      {status === AuthStatus.Authenticated && (
        <>
          {/* Fejl 1: Manglende wrapper omkring de to søskende-divs */}
          <div className="flex items-center gap-4">
            {/* Notifications */}
            <Link
              id="notifications"
              to="/notifications"
              className="relative flex items-center"
              aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
            >
              <img
                src={bell_icon}
                alt="" // Tilføjet alt-tekst for tilgængelighed
                title={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
                className="navigation-icon"
              />
              {unreadCount > 0 && (
                <span className="flex h-5.5 min-w-5.5 items-center justify-center rounded-full bg-red-600 text-white">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>

            {/* Inbox */}
            <Link id="notes" to="/notes" aria-label="Notes">
              <img
                src={inbox_icon}
                alt=""
                title="Notes"
                className="navigation-icon"
              />
            </Link>
          </div>
          <div className="max-lg:hidden"></div>
        </>
      )}
    </>
  )
}

export default Inbox // Fejl 2: Rækkefølgen var "default export" i stedet for "export default"
