import sharp from 'sharp'
import { createHash } from 'node:crypto'

import { db } from '../../src/prisma/db'
import {
  downloadOriginalBuffer,
  getOriginalObjectMetadata,
  uploadMediaVariant,
} from '../storage/b2.client'
import { withMediaPublicationLock } from '../storage/media-publication-lock'

const MAX_IMAGE_BYTES = 10 * 1024 * 1024
const MAX_IMAGE_PIXELS = 40_000_000
const THUMBNAIL_WIDTH = 320

export async function ensureReferenceThumbnail(
  mediaId: string,
  userId: number,
): Promise<string> {
  return withMediaPublicationLock(userId, async () => {
    const media = await db.orm.public.Media.where({ id: mediaId }).first()

    if (
      !media ||
      media.userId !== userId ||
      media.status !== 'READY' ||
      !media.originalKey
    ) {
      throw new Error('Media is not available for reference sharing.')
    }

    const existing = await db.orm.public.MediaVariant.where({
      mediaId,
      format: 'WEBP',
      width: THUMBNAIL_WIDTH,
    }).first()

    if (existing) {
      return existing.id
    }

    const original = await downloadOriginalBuffer(
      media.originalKey,
      MAX_IMAGE_BYTES,
    )

    const output = await sharp(original, {
      limitInputPixels: MAX_IMAGE_PIXELS,
      animated: false,
    })
      .rotate()
      .resize({
        width: THUMBNAIL_WIDTH,
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true })

    const existingThumbnail = await db.orm.public.MediaVariant.where({
      mediaId,
      format: 'WEBP',
      width: output.info.width,
    }).first()

    if (existingThumbnail) {
      return existingThumbnail.id
    }

    const objectKey = `media/${mediaId}/references/${THUMBNAIL_WIDTH}.webp`

    const uploaded = await uploadMediaVariant(
      objectKey,
      output.data,
      'image/webp',
    )

    const stored = await getOriginalObjectMetadata(objectKey)
    const expectedSha1 = createHash('sha1').update(output.data).digest('hex')

    if (
      stored.fileName !== objectKey ||
      stored.contentType !== 'image/webp' ||
      Number(stored.contentLength) !== output.data.byteLength ||
      stored.fileId !== uploaded.fileId ||
      stored.contentSha1 !== expectedSha1
    ) {
      throw new Error('Reference thumbnail failed B2 verification.')
    }

    const variant = {
      mediaId,
      objectKey,
      fileId: stored.fileId,
      format: 'WEBP' as const,
      width: output.info.width,
      height: output.info.height,
      size: BigInt(output.data.byteLength),
    }

    await db.transaction(async (tx) => {
      await tx.orm.public.MediaVariant.createAll([variant])
    })

    const saved = await db.orm.public.MediaVariant.where({
      mediaId,
      format: 'WEBP',
      width: output.info.width,
    }).first()

    if (!saved) {
      throw new Error('Reference thumbnail record was not created.')
    }

    return saved.id
  })
}
