import { useMemo } from 'react'
import { Link, useSearchParams, useNavigate } from 'react-router-dom'
import { HorizontalHR, VerticalHR } from '../components/HRLines'

function ExternalLinkWarning() {
  const [searchParams] = useSearchParams()

  const navigate = useNavigate()

  const destination = useMemo(() => {
    const value = searchParams.get('url')
    if (!value) return null

    try {
      const url = new URL(value)

      if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        return null
      }

      // This page is only intended for external destinations.
      if (url.origin === window.location.origin) {
        return null
      }

      return url
    } catch {
      return null
    }
  }, [searchParams])

  if (!destination) {
    return (
      <main className="mx-auto max-w-xl p-6">
        <h1 className="text-xl font-semibold">Invalid destination</h1>
        <p className="mt-2 text-sm text-gray-500">
          This link is invalid or cannot be opened.
        </p>
        <Link to="/" className="mt-4 inline-block underline">
          Return to CreAtlantis
        </Link>
      </main>
    )
  }

  const handleGoBack = () => {
    if (window.history.length > 1) {
      navigate(-1)
    } else {
      navigate('/')
    }
  }

  return (
    <main className="mx-auto max-w-xl p-6">
      <div className="bg-drop-down border-style w-fit">
        <div className="p-4">
          <div className="flex w-full items-center gap-3">
            <span className="text-3xl" aria-hidden="true">
              ⚠️
            </span>

            <h1 className="extra-big-text text-nowrap">
              You're leaving CreAtlantis
            </h1>
          </div>

          <HorizontalHR />

          <p className="mt-4">
            You are about to visit an external website. External websites are
            not controlled or verified by CreAtlantis.
          </p>

          <div className="bg-background-blend border-style my-4 space-y-1 p-4">
            <p className="font-semibold">Destination:</p>
            <p>{destination.href}</p>
          </div>

          <strong>
            Be careful when sharing personal information or downloading files
            from external websites.
          </strong>
        </div>

        <div className="light-to-dark-gradient flex justify-center gap-3">
          <VerticalHR />

          <button
            type="button"
            onClick={() => window.location.assign(destination.href)}
            id="leave"
          >
            Continue
          </button>

          <button type="button" onClick={handleGoBack} className="cancel">
            Go back
          </button>

          <VerticalHR />
        </div>
      </div>
    </main>
  )
}

export default ExternalLinkWarning
