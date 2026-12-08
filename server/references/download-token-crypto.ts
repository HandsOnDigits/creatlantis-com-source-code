import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

function getEncryptionKey(): Buffer {
  const value = process.env['MEDIA_DOWNLOAD_TOKEN_ENCRYPTION_KEY']

  if (!value || !/^[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error(
      'MEDIA_DOWNLOAD_TOKEN_ENCRYPTION_KEY must be a 32-byte hexadecimal key',
    )
  }

  return Buffer.from(value, 'hex')
}

export function encryptDownloadToken(token: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', getEncryptionKey(), iv)

  const encrypted = Buffer.concat([
    cipher.update(token, 'utf8'),
    cipher.final(),
  ])

  return [
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.')
}

export function decryptDownloadToken(value: string): string {
  const parts = value.split('.')

  if (parts.length !== 3) {
    throw new Error('Invalid encrypted download token')
  }

  const [ivValue, authTagValue, encryptedValue] = parts

  const iv = Buffer.from(ivValue, 'base64url')
  const authTag = Buffer.from(authTagValue, 'base64url')
  const encrypted = Buffer.from(encryptedValue, 'base64url')

  if (iv.length !== 12 || authTag.length !== 16 || encrypted.length === 0) {
    throw new Error('Invalid encrypted download token')
  }

  const decipher = createDecipheriv('aes-256-gcm', getEncryptionKey(), iv)
  decipher.setAuthTag(authTag)

  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString(
    'utf8',
  )
}
