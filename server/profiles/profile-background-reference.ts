import {
  hashReferenceToken,
  isReferenceToken,
} from '../references/reference-token'

import { db } from '../../src/prisma/db'
import { decryptDownloadToken } from '../references/download-token-crypto'

export async function getProfileBackgroundImageUrl(
  referenceId: string | null | undefined,
  userId: number,
): Promise<string | null> {
  if (!referenceId) return null

  const apiPublicUrl = process.env['API_PUBLIC_URL']?.replace(/\/+$/, '')

  if (!apiPublicUrl) return null

  const reference = await db.orm.public.MediaReference.where({
    id: referenceId,
    ownerId: userId,
    revokedAt: null,
    expiresAt: null,
  }).first()

  if (!reference?.tokenCiphertext) return null

  try {
    const token = decryptDownloadToken(reference.tokenCiphertext)

    if (!isReferenceToken(token)) return null

    const tokenHash = hashReferenceToken(token)

    if (tokenHash !== reference.tokenHash) return null

    const media = await db.orm.public.Media.where({
      id: reference.mediaId,
      userId,
      status: 'READY',
    }).first()

    if (!media) return null

    const variant = await db.orm.public.MediaVariant.where({
      id: reference.variantId,
      mediaId: reference.mediaId,
      format: 'WEBP',
    }).first()

    if (!variant) return null

    return `${apiPublicUrl}/api/references/public/${token}`
  } catch (error) {
    console.error('Failed to resolve profile background reference:', error)
    return null
  }
}
