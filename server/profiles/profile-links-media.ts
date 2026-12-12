import {
  hashReferenceToken,
  isReferenceToken,
} from '../references/reference-token'

import { db } from '../../src/prisma/db'
import { decryptDownloadToken } from '../references/download-token-crypto'
import { getMediaVariantUrl } from '../storage/b2.public'
import { isMediaPubliclyEligible } from '../storage/content-visibility.service'

export async function getProfileLinkImageUrl(
  mediaId: string,
  referenceId: string | undefined,
  userId: number,
): Promise<string | null> {
  const media = await db.orm.public.Media.where({
    id: mediaId,
    userId,
    status: 'READY',
  }).first()

  if (!media) return null

  if (await isMediaPubliclyEligible(db, mediaId)) {
    const variants = await db.orm.public.MediaVariant.where({
      mediaId,
      format: 'WEBP',
    }).all()

    const variant = variants
      .filter((item) => item.publicObjectKey !== null)
      .sort((a, b) => a.width - b.width)[0]

    if (!variant?.publicObjectKey) return null

    return getMediaVariantUrl(variant.publicObjectKey)
  }

  if (!referenceId) return null

  const apiPublicUrl = process.env['API_PUBLIC_URL']?.replace(/\/+$/, '')

  if (!apiPublicUrl) return null

  const reference = await db.orm.public.MediaReference.where({
    id: referenceId,
    mediaId,
    ownerId: userId,
    revokedAt: null,
    expiresAt: null,
  }).first()

  if (!reference?.tokenCiphertext) return null

  try {
    const token = decryptDownloadToken(reference.tokenCiphertext)

    if (!isReferenceToken(token)) return null

    if (hashReferenceToken(token) !== reference.tokenHash) {
      return null
    }

    const variant = await db.orm.public.MediaVariant.where({
      id: reference.variantId,
      mediaId,
      format: 'WEBP',
    }).first()

    if (!variant) return null

    return `${apiPublicUrl}/api/references/public/${token}`
  } catch (error) {
    console.error('Failed to resolve profile link image reference:', error)
    return null
  }
}

export async function resolveProfileLinksMedia(
  layout: Awaited<
    ReturnType<typeof import('./profiles.helpers').renderPublicProfileLayout>
  >,
  userId: number,
) {
  return {
    ...layout,
    columns: await Promise.all(
      layout.columns.map(async (column) => ({
        ...column,
        widgets: await Promise.all(
          column.widgets.map(async (widget) => {
            if (widget.type !== 'links' || !widget.config?.links) {
              return widget
            }

            const links = await Promise.all(
              widget.config.links.map(async (link) => {
                if (
                  link.type !== 'image' ||
                  link.imageSource !== 'media' ||
                  !link.mediaId
                ) {
                  return link
                }

                const resolvedImageUrl = await getProfileLinkImageUrl(
                  link.mediaId,
                  link.referenceId,
                  userId,
                )

                return {
                  ...link,
                  resolvedImageUrl,
                }
              }),
            )

            return {
              ...widget,
              config: {
                ...widget.config,
                links,
              },
            }
          }),
        ),
      })),
    ),
  }
}
