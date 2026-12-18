import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { HorizontalHR } from '../components/HRLines'

type VerificationState = 'loading' | 'success' | 'error'

const verificationRequests = new Map<string, Promise<string>>()

function verifyToken(token: string): Promise<string> {
  const existing = verificationRequests.get(token)

  if (existing) {
    return existing
  }

  const request = api
    .post<{ message: string }>(
      '/api/auth/verify-email',
      { token },
      { authenticated: false },
    )
    .then((response) => response.message)

  verificationRequests.set(token, request)

  void request.catch(() => {
    verificationRequests.delete(token)
  })

  return request
}

function VerifyEmail() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')

  const [state, setState] = useState<VerificationState>('loading')
  const [message, setMessage] = useState('Verifying your email address...')

  useEffect(() => {
    let cancelled = false

    async function verify() {
      if (!token) {
        setState('error')
        setMessage('The verification link is missing its token.')
        return
      }

      try {
        const verificationMessage = await verifyToken(token)

        if (cancelled) return

        setState('success')
        setMessage(verificationMessage)
      } catch {
        if (cancelled) return

        setState('error')
        setMessage(
          'This verification link is invalid, expired, or has already been used.',
        )
      }
    }

    void verify()

    return () => {
      cancelled = true
    }
  }, [token])

  return (
    <main className="mt-12 flex justify-center pb-4">
      <section className="bg-drop-down border-style h-60 w-160 space-y-4 p-4">
        <h1 className="extra-big-text">Email verification</h1>

        <HorizontalHR />

        <p role={state === 'error' ? 'alert' : 'status'}>{message}</p>

        {state === 'success' && (
          <p className="mt-4">
            <Link to="/login" className="underline">
              Continue to login
            </Link>
          </p>
        )}

        {state === 'error' && (
          <p className="mt-4">
            <Link to="/login" className="underline">
              Return to login
            </Link>
          </p>
        )}
      </section>
    </main>
  )
}

export default VerifyEmail
