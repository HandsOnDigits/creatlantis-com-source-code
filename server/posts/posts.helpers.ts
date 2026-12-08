import { randomBytes } from 'node:crypto'

// The words here are ONLY to filter them out
const BLOCKED_POST_ID_TERMS = [
  'fuck',
  'shit',
  'cunt',
  'cock',
  'dick',
  'bitch',
  'whore',
  'slut',
  'bastard',
  'nigger',
  'faggot',
]

export async function generatePostPublicId(
  isTaken: (publicId: string) => Promise<boolean>,
): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    // Six bytes produce exactly eight Base64URL characters.
    const publicId = randomBytes(6).toString('base64url')
    const normalized = publicId.toLowerCase()

    if (BLOCKED_POST_ID_TERMS.some((term) => normalized.includes(term))) {
      continue
    }

    if (!(await isTaken(publicId))) {
      return publicId
    }
  }

  throw new Error('Failed to generate an available post public ID')
}

export function parseCategoryId(value: unknown): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    return null
  }

  const id = Number(value)
  return Number.isSafeInteger(id) ? id : null
}

export function parsePostId(
  value: string | string[] | undefined,
): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    return null
  }

  const id = Number(value)
  return Number.isSafeInteger(id) ? id : null
}

export function parsePostPublicId(
  value: string | string[] | undefined,
): string | null {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{8}$/.test(value)) {
    return null
  }

  return value
}

export function normalizeTags(tags: string[]): string[] {
  return [...new Set(tags)]
}
