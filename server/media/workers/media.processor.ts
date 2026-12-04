import sharp from 'sharp'
import { createHash } from 'node:crypto'

import { db } from '../../../src/prisma/db'
import { mainQueryPool } from '../../db/main-query.pool'
import {
  downloadOriginalBuffer,
  getOriginalObjectMetadata,
  uploadMediaVariant,
} from '../../storage/b2.client'

import type { MediaJob } from './media.worker'
import { ALLOWED_TYPES } from '../media.constants'

const MAX_IMAGE_BYTES = 10 * 1024 * 1024
const MAX_IMAGE_PIXELS = 40_000_000

const VARIANT_WIDTHS = [320, 960, 1600] as const

export async function withMediaPublicationLock<T>(
  userId: number,
  operation: () => Promise<T>,
): Promise<T> {
  const lockClient = await mainQueryPool.connect()
  let advisoryLockAcquired = false
  let destroyLockClient = false

  try {
    await lockClient.query('SELECT pg_advisory_lock($1, $2)', [
      124657902,
      userId,
    ])
    advisoryLockAcquired = true

    return await operation()
  } finally {
    if (advisoryLockAcquired) {
      try {
        const result = await lockClient.query<{ unlocked: boolean }>(
          'SELECT pg_advisory_unlock($1, $2) AS unlocked',
          [124657902, userId],
        )

        if (!result.rows[0]?.unlocked) {
          destroyLockClient = true
        }
      } catch (error) {
        console.error('Failed to release media publication lock:', error)
        destroyLockClient = true
      }
    }

    lockClient.release(destroyLockClient)
  }
}

export async function processMediaJob(job: MediaJob): Promise<void> {
  const original = await downloadOriginalBuffer(
    job.originalKey,
    MAX_IMAGE_BYTES,
  )

  const image = sharp(original, {
    limitInputPixels: MAX_IMAGE_PIXELS,
    animated: false,
  })

  const metadata = await image.metadata()

  if (
    !metadata.width ||
    !metadata.height ||
    !metadata.format ||
    !(ALLOWED_TYPES as readonly string[]).includes(metadata.format)
  ) {
    throw new Error('Unsupported or invalid image')
  }

  if (metadata.pages && metadata.pages > 1) {
    throw new Error('Animated images are not supported')
  }

  const swapsDimensions = [5, 6, 7, 8].includes(metadata.orientation ?? 0)

  const width = swapsDimensions ? metadata.height : metadata.width
  const height = swapsDimensions ? metadata.width : metadata.height

  if (metadata.format === 'webp' || width < 1024 || height < 1024) {
    await withMediaPublicationLock(job.userId, async () => {
      await db.orm.public.Media.where({ id: job.id }).update({
        width,
        height,
        status: 'READY',
        processedAt: new Date().toISOString(),
        processingError: null,
        nextAttemptAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      })

    })

    return
  }

  const variantWidths: number[] = VARIANT_WIDTHS.filter(
    (targetWidth) => targetWidth <= width,
  )

  if (variantWidths.length === 0) {
    variantWidths.push(width)
  }

  const variants: {
    mediaId: string
    objectKey: string
    fileId: string
    format: 'WEBP'
    width: number
    height: number
    size: bigint
  }[] = []

  for (const targetWidth of variantWidths) {
    const output = await sharp(original, {
      limitInputPixels: MAX_IMAGE_PIXELS,
    })
      .rotate()
      .resize({
        width: targetWidth,
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true })

    const objectKey = `media/${job.id}/v1/${targetWidth}.webp`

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
      throw new Error(
        `Uploaded variant ${objectKey} failed B2 metadata verification.`,
      )
    }

    variants.push({
      mediaId: job.id,
      objectKey,
      fileId: stored.fileId,
      format: 'WEBP',
      width: output.info.width,
      height: output.info.height,
      size: BigInt(output.data.byteLength),
    })
  }

  if (variants.length === 0) {
    throw new Error('No image variants were generated')
  }

  await withMediaPublicationLock(job.userId, async () => {
    await db.transaction(async (tx) => {
      const media = tx.orm.public.Media
      const mediaVariants = tx.orm.public.MediaVariant

      await mediaVariants.createAll(variants)

      await media.where({ id: job.id }).update({
        width,
        height,
        status: 'READY',
        processedAt: new Date().toISOString(),
        processingError: null,
        nextAttemptAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      })
    })

  })
}
