import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth, AuthStatus } from '../components/AuthContext'

import {
  TRIGGER_WARNING_CATEGORIES,
  TRIGGER_WARNING_CATEGORY_LABELS,
  type TriggerWarningCategory,
} from '../api/index'

import { HorizontalHR, VerticalHR } from '../components/HRLines'

function Register() {
  const { register, status } = useAuth()
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [inviteKey, setInviteKey] = useState('')
  const [
    disabledTriggerWarningCategories,
    setDisabledTriggerWarningCategories,
  ] = useState<TriggerWarningCategory[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  if (status === AuthStatus.Loading) {
    return <p>Checking session...</p>
  }

  if (status === AuthStatus.Authenticated) {
    return <Navigate to="/" replace />
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setLoading(true)

    try {
      const result = await register({
        email,
        username,
        password,
        inviteKey,
        disabledTriggerWarningCategories,
      })

      navigate('/login', {
        replace: true,
        state: {
          registrationComplete: true,
          email: result.user.email,
        },
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="mt-12 flex justify-center">
      <form onSubmit={handleSubmit} id="register" className="w-2/3">
        <h1 className="extra-big-text">Create account</h1>

        <br />

        <div className="submit-input">
          <label htmlFor="inviteKey">Invite key</label>
          <input
            id="inviteKey"
            type="text"
            autoComplete="off"
            value={inviteKey}
            onChange={(event) => setInviteKey(event.target.value)}
            minLength={43}
            maxLength={43}
            pattern="[A-Za-z0-9_-]{43}"
            required
          />
        </div>

        <div className="submit-input">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            maxLength={254}
            required
          />
        </div>

        <div className="submit-input">
          <label htmlFor="username">Username</label>
          <input
            id="username"
            type="text"
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            minLength={3}
            maxLength={50}
            pattern="[A-Za-z0-9_]+"
            required
          />
        </div>

        <div className="submit-input">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength={12}
            maxLength={128}
            required
          />
        </div>

        <HorizontalHR />

        <div className="flex flex-col gap-3 px-8">
          <div>
            <h2 className="font-semibold">Content preferences</h2>
            <p className="text-sm opacity-70">
              Choose which trigger warning categories you want to disable.
              Disabled categories won't trigger content warnings or blur
              protection. You can change these preferences later in Settings.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {TRIGGER_WARNING_CATEGORIES.map((category) => (
              <label
                key={category}
                className="flex cursor-pointer items-center gap-2"
              >
                <input
                  type="checkbox"
                  checked={disabledTriggerWarningCategories.includes(category)}
                  onChange={(event) => {
                    setDisabledTriggerWarningCategories((current) =>
                      event.target.checked
                        ? [...current, category]
                        : current.filter((item) => item !== category),
                    )
                  }}
                  className="h-4 w-4 accent-current"
                />
                <span>{TRIGGER_WARNING_CATEGORY_LABELS[category]}</span>
              </label>
            ))}
          </div>
        </div>

        {error && (
          <p role="alert" id="error-feedback">
            {error}
          </p>
        )}

        <br />

        <div className="light-to-dark-gradient flex justify-around">
          <div className="flex items-center gap-4">
            <VerticalHR />

            <button type="submit" disabled={loading} className="login">
              {loading ? 'Creating account...' : 'Sign up'}
            </button>

            <VerticalHR />
          </div>
        </div>

        <p className="mt-4 text-center">
          Already have an account?{' '}
          <Link to="/login" className="underline">
            Log in
          </Link>
        </p>
      </form>
    </main>
  )
}

export default Register
