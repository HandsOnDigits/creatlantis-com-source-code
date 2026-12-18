import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth, AuthStatus } from '../components/AuthContext'

import { VerticalHR } from '../components/HRLines'

function Login() {
  const { login, resendVerification, status } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const from = location.state?.from?.pathname ?? '/'
  const registrationComplete = location.state?.registrationComplete === true
  const registeredEmail =
    typeof location.state?.email === 'string' ? location.state.email : ''

  const [email, setEmail] = useState(registeredEmail)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const [resendLoading, setResendLoading] = useState(false)
  const [resendMessage, setResendMessage] = useState('')
  const [resendError, setResendError] = useState('')

  if (status === 'loading') {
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
      await login({ email, password })
      navigate(from, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.')
    } finally {
      setLoading(false)
    }
  }

  async function handleResendVerification() {
    setResendMessage('')
    setResendError('')
    setResendLoading(true)

    try {
      await resendVerification(email)
      setResendMessage(
        'If an unverified account exists for that email, a verification message will be sent.',
      )
    } catch (err) {
      setResendError(
        err instanceof Error
          ? err.message
          : 'Could not request a verification email.',
      )
    } finally {
      setResendLoading(false)
    }
  }

  return (
    <main className="mt-12 flex justify-center">
      <form onSubmit={handleSubmit} id="login">
        <h1 className="extra-big-text">Log in</h1>

        {registrationComplete && (
          <p role="status" className="text-center">
            Your account has been created. Please check your email for a
            verification link before logging in.
          </p>
        )}

        <br />

        <div className="submit-input">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>

        <div className="submit-input">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </div>

        {error && (
          <p role="alert" id="error-feedback" className="text-center">
            {error}
          </p>
        )}

        <br />

        {email.trim() && (
          <div className="edit flex flex-col items-center self-center">
            <p>Can't find it or did it not work? Resend verification email:</p>

            <button
              type="button"
              disabled={resendLoading}
              onClick={handleResendVerification}
              className="edit"
            >
              {resendLoading ? 'Sending...' : 'Resend'}
            </button>
          </div>
        )}

        {resendMessage && (
          <p role="status" className="text-center">
            {resendMessage}
          </p>
        )}

        {resendError && (
          <p role="alert" className="text-center">
            {resendError}
          </p>
        )}

        <div className="light-to-dark-gradient flex justify-around">
          <div className="flex items-center gap-4">
            <VerticalHR />

            <button type="submit" disabled={loading} className="login">
              {loading ? 'Logging in...' : 'Log in'}
            </button>

            <VerticalHR />
          </div>
        </div>

        <p className="mt-4 text-center">
          Don't have an account?{' '}
          <Link to="/register" className="underline">
            Create one
          </Link>
        </p>
      </form>
    </main>
  )
}

export default Login
