import { createHash, randomBytes } from 'node:crypto'

export function isReferenceToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token)
}

export function hashReferenceToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function createReferenceToken(): {
  token: string
  tokenHash: string
} {
  const token = randomBytes(32).toString('base64url')

  return {
    token,
    tokenHash: hashReferenceToken(token),
  }
}
