import { randomUUID } from 'node:crypto'
import type { db } from '../../src/prisma/db'

import {
  getFolderAffectedMediaIds,
  getPubliclyEligibleVariantIds,
  isMediaFullyPubliclyEligible,
} from './content-visibility.service'

import {
  deleteOriginalObject,
  deletePublicObject,
  downloadOriginalBuffer,
  downloadPublicObjectBuffer,
  uploadMediaVariant,
  uploadPublicObject,
  verifyPublicObject,
  verifyStagingObject,
} from './b2.client'

type Database = typeof db

export type MediaPublicationLock = <T>(
  userId: number,
  operation: () => Promise<T>,
) => Promise<T>

const MAX_ORIGINAL_SIZE = 12 * 1024 * 1024

async function resolveMediaPublicationLock(
  lock?: MediaPublicationLock,
): Promise<MediaPublicationLock> {
  if (lock) {
    return lock
  }

  const module = await import('./media-publication-lock')
  return module.withMediaPublicationLock
}

function createPublicObjectKey(
  mediaId: string,
  type: 'originals' | 'variants',
  filename: string,
): string {
  return `media/${mediaId}/approved/${type}/${randomUUID()}/${filename}`
}

export async function getMediaTransferRecord(
  database: Database,
  mediaId: string,
  requireReady = true,
) {
  const media = await database.orm.public.Media.where({
    id: mediaId,
  })
    .select(
      'id',
      'status',
      'originalKey',
      'originalMimeType',
      'originalSize',
      'publicOriginalKey',
    )
    .first()

  if (!media) {
    throw new Error('Media record not found.')
  }

  if (requireReady && media.status !== 'READY') {
    throw new Error('Media is not ready for publication.')
  }

  const variants = await database.orm.public.MediaVariant.where({
    mediaId,
  })
    .select(
      'id',
      'objectKey',
      'publicObjectKey',
      'format',
      'width',
      'height',
      'size',
    )
    .all()

  return { media, variants }
}

export async function transferMediaToPublic(
  database: Database,
  mediaId: string,
): Promise<void> {
  const { media, variants } = await getMediaTransferRecord(
    database,
    mediaId,
    false,
  )

  let originalPublicKey = media.publicOriginalKey

  if (!originalPublicKey) {
    const candidate = createPublicObjectKey(media.id, 'originals', 'original')

    await database.orm.public.Media.where({
      id: media.id,
      publicOriginalKey: null,
    }).update({ publicOriginalKey: candidate })

    const updated = await database.orm.public.Media.where({ id: media.id })
      .select('publicOriginalKey')
      .first()

    if (!updated?.publicOriginalKey) {
      throw new Error('Could not reserve the public original key.')
    }

    originalPublicKey = updated.publicOriginalKey
  }

  const originalContentLength = media.originalSize

  if (originalContentLength === null) {
    throw new Error('Original media size is missing.')
  }

  const originalExists = await verifyPublicObject(
    originalPublicKey,
    Number(originalContentLength),
    media.originalMimeType,
  )

  if (!originalExists) {
    const originalBuffer = await downloadOriginalBuffer(
      media.originalKey,
      MAX_ORIGINAL_SIZE,
    )

    if (BigInt(originalBuffer.byteLength) !== originalContentLength) {
      throw new Error('Original media size does not match its database record.')
    }

    await uploadPublicObject(
      originalPublicKey,
      originalBuffer,
      media.originalMimeType,
    )

    const verified = await verifyPublicObject(
      originalPublicKey,
      originalBuffer.byteLength,
      media.originalMimeType,
    )

    if (!verified) {
      throw new Error('Public original could not be verified after upload.')
    }
  }

  for (const variant of variants) {
    let publicKey = variant.publicObjectKey

    if (!publicKey) {
      const extension = variant.format === 'WEBP' ? 'webp' : 'avif'

      const candidate = createPublicObjectKey(
        media.id,
        'variants',
        `${variant.width}.${extension}`,
      )

      await database.orm.public.MediaVariant.where({
        id: variant.id,
        publicObjectKey: null,
      }).update({ publicObjectKey: candidate })

      const updated = await database.orm.public.MediaVariant.where({
        id: variant.id,
      })
        .select('publicObjectKey')
        .first()

      if (!updated?.publicObjectKey) {
        throw new Error(
          `Could not reserve the public key for variant ${variant.id}.`,
        )
      }

      publicKey = updated.publicObjectKey
    }

    const contentType = variant.format === 'WEBP' ? 'image/webp' : 'image/avif'

    const variantExists = await verifyPublicObject(
      publicKey,
      Number(variant.size),
      contentType,
    )

    if (variantExists) {
      continue
    }

    const variantBuffer = await downloadOriginalBuffer(
      variant.objectKey,
      MAX_ORIGINAL_SIZE,
    )

    if (BigInt(variantBuffer.byteLength) !== variant.size) {
      throw new Error(
        `Variant ${variant.id} size does not match its database record.`,
      )
    }

    await uploadPublicObject(publicKey, variantBuffer, contentType)

    const verified = await verifyPublicObject(
      publicKey,
      variantBuffer.byteLength,
      contentType,
    )

    if (!verified) {
      throw new Error(
        `Public variant ${variant.id} could not be verified after upload.`,
      )
    }
  }

  // All public objects are verified. Staging copies are no longer needed.
  await deleteOriginalObject(media.originalKey)

  for (const variant of variants) {
    await deleteOriginalObject(variant.objectKey)
  }

  // Mark staging as cleaned only after every deletion succeeds.
  await database.orm.public.Media.where({
    id: media.id,
  }).update({ stagingCleanedAt: new Date().toISOString() })
}

export async function transferSelectedVariantsToPublic(
  database: Database,
  mediaId: string,
  variantIds: string[],
): Promise<void> {
  const { media, variants } = await getMediaTransferRecord(
    database,
    mediaId,
    true,
  )

  const selectedIds = new Set(variantIds)

  for (const variant of variants) {
    if (!selectedIds.has(variant.id)) {
      continue
    }

    let publicKey = variant.publicObjectKey

    if (!publicKey) {
      const extension = variant.format === 'WEBP' ? 'webp' : 'avif'
      const candidate = createPublicObjectKey(
        media.id,
        'variants',
        `${variant.width}.${extension}`,
      )

      await database.orm.public.MediaVariant.where({
        id: variant.id,
        publicObjectKey: null,
      }).update({ publicObjectKey: candidate })

      const updated = await database.orm.public.MediaVariant.where({
        id: variant.id,
      })
        .select('publicObjectKey')
        .first()

      if (!updated?.publicObjectKey) {
        throw new Error(
          `Could not reserve the public key for variant ${variant.id}.`,
        )
      }

      publicKey = updated.publicObjectKey
    }

    const contentType = variant.format === 'WEBP' ? 'image/webp' : 'image/avif'

    const exists = await verifyPublicObject(
      publicKey,
      Number(variant.size),
      contentType,
    )

    if (exists) {
      continue
    }

    const buffer = await downloadOriginalBuffer(
      variant.objectKey,
      MAX_ORIGINAL_SIZE,
    )

    if (BigInt(buffer.byteLength) !== variant.size) {
      throw new Error(
        `Variant ${variant.id} size does not match its database record.`,
      )
    }

    await uploadPublicObject(publicKey, buffer, contentType)

    const verified = await verifyPublicObject(
      publicKey,
      buffer.byteLength,
      contentType,
    )

    if (!verified) {
      throw new Error(
        `Public variant ${variant.id} could not be verified after upload.`,
      )
    }
  }
}

export async function revokeMediaFromPublic(
  database: Database,
  mediaId: string,
  preserveVariantIds: string[] = [],
): Promise<void> {
  const { media, variants } = await getMediaTransferRecord(
    database,
    mediaId,
    false,
  )

  // Revocation requires staging copies to be present.
  // Clear the marker before attempting to restore or verify them.
  await database.orm.public.Media.where({
    id: media.id,
  }).update({ stagingCleanedAt: null })

  // Restore the original to staging if it is missing.
  if (media.originalSize === null) {
    throw new Error('Original media size is missing.')
  }

  const originalSize = Number(media.originalSize)

  const originalExists = await verifyStagingObject(
    media.originalKey,
    originalSize,
    media.originalMimeType,
  )

  if (!originalExists) {
    if (!media.publicOriginalKey) {
      throw new Error(
        `Cannot revoke media ${mediaId}: original is missing from staging and has no public backup.`,
      )
    }

    const buffer = await downloadPublicObjectBuffer(
      media.publicOriginalKey,
      originalSize,
      media.originalMimeType,
      MAX_ORIGINAL_SIZE,
    )

    await uploadMediaVariant(media.originalKey, buffer, media.originalMimeType)

    const restored = await verifyStagingObject(
      media.originalKey,
      originalSize,
      media.originalMimeType,
    )

    if (!restored) {
      throw new Error('Restored staging original could not be verified.')
    }
  }

  const preservedIds = new Set(preserveVariantIds)

  // Restore every missing variant to staging before deleting public copies.
  for (const variant of variants) {
    const contentType = variant.format === 'WEBP' ? 'image/webp' : 'image/avif'
    const size = Number(variant.size)

    const exists = await verifyStagingObject(
      variant.objectKey,
      size,
      contentType,
    )

    if (exists) {
      continue
    }

    if (!variant.publicObjectKey) {
      throw new Error(
        `Cannot revoke media ${mediaId}: variant ${variant.id} is missing from staging and has no public backup.`,
      )
    }

    const buffer = await downloadPublicObjectBuffer(
      variant.publicObjectKey,
      size,
      contentType,
      MAX_ORIGINAL_SIZE,
    )

    await uploadMediaVariant(variant.objectKey, buffer, contentType)

    const restored = await verifyStagingObject(
      variant.objectKey,
      size,
      contentType,
    )

    if (!restored) {
      throw new Error(
        `Restored staging variant ${variant.id} could not be verified.`,
      )
    }
  }

  // All staging objects are now verified. Remove the public original.
  if (media.publicOriginalKey) {
    await deletePublicObject(media.publicOriginalKey)

    await database.orm.public.Media.where({
      id: media.id,
      publicOriginalKey: media.publicOriginalKey,
    }).update({ publicOriginalKey: null })
  }

  // Remove public variants except those explicitly preserved.
  for (const variant of variants) {
    if (!variant.publicObjectKey || preservedIds.has(variant.id)) {
      continue
    }

    await deletePublicObject(variant.publicObjectKey)

    await database.orm.public.MediaVariant.where({
      id: variant.id,
      publicObjectKey: variant.publicObjectKey,
    }).update({ publicObjectKey: null })
  }
}

export async function reconcileMediaPublication(
  database: Database,
  mediaId: string,
  lock?: MediaPublicationLock,
): Promise<void> {
  const media = await database.orm.public.Media.where({ id: mediaId })
    .select('id', 'userId')
    .first()

  if (!media) {
    throw new Error('Media record not found.')
  }

  const withLock = await resolveMediaPublicationLock(lock)

  await withLock(media.userId, async () => {
    const fullyEligible = await isMediaFullyPubliclyEligible(database, mediaId)

    if (fullyEligible) {
      await transferMediaToPublic(database, mediaId)
      return
    }

    const selectedVariantIds = await getPubliclyEligibleVariantIds(
      database,
      mediaId,
    )

    if (selectedVariantIds.length > 0) {
      // Restore staging first, then remove the original and unrelated
      // public variants while preserving the selected thumbnail variants.
      await revokeMediaFromPublic(database, mediaId, selectedVariantIds)

      await transferSelectedVariantsToPublic(
        database,
        mediaId,
        selectedVariantIds,
      )

      return
    }

    await revokeMediaFromPublic(database, mediaId)
  })
}

export async function recoverMissingMediaPublicObjects(
  database: Database,
  mediaId: string,
  lock?: MediaPublicationLock,
): Promise<void> {
  const owner = await database.orm.public.Media.where({ id: mediaId })
    .select('id', 'userId')
    .first()

  if (!owner) {
    return
  }

  const withLock = await resolveMediaPublicationLock(lock)

  await withLock(owner.userId, async () => {
    const fullyEligible = await isMediaFullyPubliclyEligible(database, mediaId)

    const selectedVariantIds = fullyEligible
      ? []
      : await getPubliclyEligibleVariantIds(database, mediaId)

    if (!fullyEligible && selectedVariantIds.length === 0) {
      return
    }

    const { media, variants } = await getMediaTransferRecord(
      database,
      mediaId,
      true,
    )

    if (fullyEligible) {
      if (!media.publicOriginalKey) {
        throw new Error(
          `Cannot recover media ${mediaId}: public original key is missing.`,
        )
      }

      const originalExists = await verifyPublicObject(
        media.publicOriginalKey,
        Number(media.originalSize),
        media.originalMimeType,
      )

      if (!originalExists) {
        throw new Error(
          `Public original is missing for media ${mediaId}. Staging recovery is disabled.`,
        )
      }
    }

    const requiredVariantIds = fullyEligible
      ? new Set(variants.map((variant) => variant.id))
      : new Set(selectedVariantIds)

    for (const variant of variants) {
      if (!requiredVariantIds.has(variant.id)) {
        continue
      }

      if (!variant.publicObjectKey) {
        throw new Error(
          `Cannot verify media ${mediaId}: public key is missing for variant ${variant.id}.`,
        )
      }

      const contentType =
        variant.format === 'WEBP' ? 'image/webp' : 'image/avif'

      const exists = await verifyPublicObject(
        variant.publicObjectKey,
        Number(variant.size),
        contentType,
      )

      if (!exists) {
        throw new Error(
          `Public variant ${variant.id} is missing for media ${mediaId}. Staging recovery is disabled.`,
        )
      }
    }
  })
}

export async function reconcileFolderMediaPublication(
  database: Database,
  folderIds: string[],
  lock?: MediaPublicationLock,
): Promise<void> {
  const mediaIds = await getFolderAffectedMediaIds(database, folderIds)

  for (const mediaId of mediaIds) {
    await reconcileMediaPublication(database, mediaId, lock)
  }
}

export async function cleanupEligibleMediaStaging(
  database: Database,
  mediaId: string,
  lock?: MediaPublicationLock,
): Promise<boolean> {
  const owner = await database.orm.public.Media.where({ id: mediaId })
    .select('id', 'userId')
    .first()

  if (!owner) {
    return false
  }

  const withLock = await resolveMediaPublicationLock(lock)

  return withLock(owner.userId, async () => {
    if (!(await isMediaFullyPubliclyEligible(database, mediaId))) {
      return false
    }

    const { media, variants } = await getMediaTransferRecord(
      database,
      mediaId,
      true,
    )

    if (media.originalSize === null || !media.publicOriginalKey) {
      return false
    }

    // Verify the public original before considering any deletion.
    const originalExists = await verifyPublicObject(
      media.publicOriginalKey,
      Number(media.originalSize),
      media.originalMimeType,
    )

    if (!originalExists) {
      return false
    }

    // Verify every public variant before deleting any staging object.
    for (const variant of variants) {
      if (!variant.publicObjectKey) {
        return false
      }

      const contentType =
        variant.format === 'WEBP' ? 'image/webp' : 'image/avif'

      const exists = await verifyPublicObject(
        variant.publicObjectKey,
        Number(variant.size),
        contentType,
      )

      if (!exists) {
        return false
      }
    }

    // All public objects are verified. Staging copies can now be deleted.
    await deleteOriginalObject(media.originalKey)

    for (const variant of variants) {
      await deleteOriginalObject(variant.objectKey)
    }

    // Mark cleanup complete only after every staging deletion succeeds.
    await database.orm.public.Media.where({
      id: media.id,
    }).update({ stagingCleanedAt: new Date().toISOString() })

    return true
  })
}
