import sharp from 'sharp'

import { db } from '../../src/prisma/db'
import {
  downloadPublicObjectBuffer,
  uploadPublicObject,
  verifyPublicObject,
} from '../storage/b2.public'

const MAX_IMAGE_BYTES = 10 * 1024 * 1024
const MAX_IMAGE_PIXELS = 40_000_000
const THUMBNAIL_WIDTH = 320

export async function getOrCreateReferenceThumbnail(
  mediaId: string,
  ownerId: number,
) {
  const media = await db.orm.public.Media.where({
    id: mediaId,
    userId: ownerId,
    status: 'READY',
  })
    .select('id', 'publicOriginalKey', 'originalSize', 'originalMimeType')
    .first()

  if (
    !media ||
    !media.publicOriginalKey ||
    !media.originalSize ||
    media.originalSize <= 0n ||
    media.originalSize > BigInt(MAX_IMAGE_BYTES)
  ) {
    throw new Error('Ready media with a valid public original not found.')
  }

  const existingVariants = await db.orm.public.MediaVariant.where({
    mediaId,
    format: 'WEBP',
  }).all()

  // Reuse an existing publicly accessible thumbnail.
  const existingPublic = existingVariants
    .filter(
      (variant) => variant.width <= THUMBNAIL_WIDTH && variant.publicObjectKey,
    )
    .sort((a, b) => b.width - a.width)[0]

  if (existingPublic) {
    return existingPublic
  }

  const original = await downloadPublicObjectBuffer(
    media.publicOriginalKey,
    Number(media.originalSize),
    media.originalMimeType,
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

  const publicObjectKey = `media/${mediaId}/references/320.webp`

  await uploadPublicObject(publicObjectKey, output.data, 'image/webp')

  const verified = await verifyPublicObject(
    publicObjectKey,
    output.data.byteLength,
    'image/webp',
  )

  if (!verified) {
    throw new Error('Reference thumbnail failed public B2 verification.')
  }

  const existingRow = existingVariants.find(
    (variant) => variant.width === output.info.width,
  )

  if (existingRow) {
    // Repair an existing staging-only variant in place.
    await db.orm.public.MediaVariant.where({
      id: existingRow.id,
      mediaId,
    }).update({
      objectKey: publicObjectKey,
      publicObjectKey,
      fileId: null,
      height: output.info.height,
      size: BigInt(output.data.byteLength),
    })

    const updated = await db.orm.public.MediaVariant.where({
      id: existingRow.id,
    }).first()

    if (!updated?.publicObjectKey) {
      throw new Error('Reference thumbnail was not updated.')
    }

    return updated
  }

  // No matching variant exists, so create one.
  await db.orm.public.MediaVariant.createAll([
    {
      mediaId,
      objectKey: publicObjectKey,
      publicObjectKey,
      fileId: null,
      format: 'WEBP' as const,
      width: output.info.width,
      height: output.info.height,
      size: BigInt(output.data.byteLength),
    },
  ])

  const created = await db.orm.public.MediaVariant.where({
    mediaId,
    format: 'WEBP',
    width: output.info.width,
  }).first()

  if (!created?.publicObjectKey) {
    throw new Error('Reference thumbnail was not registered.')
  }

  return created
}
