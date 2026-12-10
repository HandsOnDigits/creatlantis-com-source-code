import { db } from '../../../src/prisma/db'
import {
  deleteOriginalObject,
  verifyPublicObject,
} from '../../storage/b2.client'

import {
  cleanupEligibleMediaStaging,
  getMediaTransferRecord,
  recoverMissingMediaPublicObjects,
  reconcileMediaPublication,
} from '../../storage/media-publication.service'
import { isMediaPubliclyEligible } from '../../storage/content-visibility.service'

import { processMediaJob } from './media.processor'

import { cleanupOrphanedMedia, cleanupRejectedPosts } from './media.cleanup'

export type MediaJob = NonNullable<Awaited<ReturnType<typeof claimMediaJob>>>

const PUBLICATION_LEASE_MS = 5 * 60 * 1000
const PUBLICATION_RETRY_MS = 60 * 1000

async function claimMediaJob() {
  return db.transaction(async (tx) => {
    const media = tx.orm.public.Media
    const now = new Date().toISOString()

    const job = await media
      .where((m, { fns }) =>
        fns.and(
          m.status.eq('UPLOADED'),
          fns.or(m.nextAttemptAt.isNull(), m.nextAttemptAt.lte(now)),
        ),
      )
      .orderBy((m) => m.createdAt.asc())
      .forUpdate({ skipLocked: true })
      .first()

    if (!job) return null

    const attempts = job.processingAttempts + 1

    await media.where({ id: job.id }).update({
      status: 'PROCESSING',
      processingAttempts: attempts,
      processingError: null,
      nextAttemptAt: null,
    })

    return {
      ...job,
      status: 'PROCESSING' as const,
      processingAttempts: attempts,
      nextAttemptAt: null,
    }
  })
}

async function claimPublicationJob() {
  return db.transaction(async (tx) => {
    const media = tx.orm.public.Media
    const now = new Date().toISOString()

    const job = await media
      .where((m, { fns }) =>
        fns.and(m.status.eq('READY'), m.nextAttemptAt.lte(now)),
      )
      .orderBy((m) => m.nextAttemptAt.asc())
      .forUpdate({ skipLocked: true })
      .first()

    if (!job) return null

    await media.where({ id: job.id }).update({
      nextAttemptAt: new Date(Date.now() + PUBLICATION_LEASE_MS).toISOString(),
    })

    return {
      id: job.id,
      userId: job.userId,
    }
  })
}

async function cleanupPendingMediaStaging(): Promise<void> {
  const mediaRecords = await db.orm.public.Media.where({
    status: 'READY',
    stagingCleanedAt: null,
  })
    .select('id')
    .all()

  let cleaned = 0

  for (const record of mediaRecords) {
    try {
      const wasCleaned = await cleanupEligibleMediaStaging(db, record.id)

      if (wasCleaned) {
        cleaned += 1
        console.log(`Cleaned staging copies for media ${record.id}`)
      }
    } catch (error) {
      console.error(`Staging cleanup failed for media ${record.id}:`, error)
    }
  }

  console.log(
    `Pending staging cleanup completed. Checked ${mediaRecords.length} media records; cleaned ${cleaned}.`,
  )
}

async function scanPublicMediaIntegrity(): Promise<void> {
  const mediaRecords = await db.orm.public.Media.where({
    status: 'READY',
  })
    .select('id')
    .all()

  for (const record of mediaRecords) {
    try {
      if (!(await isMediaPubliclyEligible(db, record.id))) {
        continue
      }

      const { media, variants } = await getMediaTransferRecord(
        db,
        record.id,
        true,
      )

      if (
        !media.publicOriginalKey ||
        variants.some((variant) => !variant.publicObjectKey)
      ) {
        continue
      }

      if (media.originalSize === null) {
        console.warn(
          `Skipping integrity check for media ${record.id}: original size is missing.`,
        )
        continue
      }

      const originalExists = await verifyPublicObject(
        media.publicOriginalKey,
        Number(media.originalSize),
        media.originalMimeType,
      )

      let missingObject = !originalExists

      for (const variant of variants) {
        const contentType =
          variant.format === 'WEBP' ? 'image/webp' : 'image/avif'

        const exists = await verifyPublicObject(
          variant.publicObjectKey!,
          Number(variant.size),
          contentType,
        )

        if (!exists) {
          missingObject = true
          break
        }
      }

      if (missingObject) {
        console.warn(
          `Missing public object detected for media ${record.id}; attempting recovery`,
        )

        await recoverMissingMediaPublicObjects(db, record.id)

        console.log(`Public objects recovered for media ${record.id}`)
      }
    } catch (error) {
      console.error(
        `Public media integrity check failed for ${record.id}:`,
        error,
      )
    }
  }

  console.log(
    `Public media integrity scan completed. Checked ${mediaRecords.length} READY media records.`,
  )
}

async function cleanupExpiredUploadReservations(): Promise<void> {
  const now = new Date().toISOString()

  const expiredReservations = await db.orm.public.UploadReservation.where(
    (reservation) => reservation.expiresAt.lte(now),
  )
    .orderBy((reservation) => reservation.expiresAt.asc())
    .all()

  for (const reservation of expiredReservations) {
    try {
      await deleteOriginalObject(reservation.objectKey)

      await db.orm.public.UploadReservation.where({
        id: reservation.id,
        expiresAt: reservation.expiresAt,
      }).delete()

      console.log(`Cleaned up expired upload reservation ${reservation.id}`)
    } catch (error) {
      console.error(
        `Failed to clean up expired upload reservation ${reservation.id}:`,
        error,
      )
    }
  }
}
async function handleProcessingFailure(
  job: { id: string; processingAttempts: number },
  error: unknown,
): Promise<void> {
  const maxAttempts = 5
  const failed = job.processingAttempts >= maxAttempts

  const delayMs = Math.min(1000 * 2 ** job.processingAttempts, 60 * 60 * 1000)

  const message = error instanceof Error ? error.message : String(error)

  await db.orm.public.Media.where({
    id: job.id,
    status: 'PROCESSING',
  }).update({
    status: failed ? 'FAILED' : 'UPLOADED',
    processingError: message.slice(0, 2000),
    nextAttemptAt: failed ? null : new Date(Date.now() + delayMs).toISOString(),
  })

  if (failed) {
    console.error(
      `Media ${job.id} failed after ${maxAttempts} attempts:`,
      message,
    )
  }
}

async function reconcilePublication(job: {
  id: string
  userId: number
}): Promise<void> {
  try {
    await reconcileMediaPublication(db, job.id)

    await db.orm.public.Media.where({
      id: job.id,
      status: 'READY',
    }).update({
      nextAttemptAt: null,
    })

    console.log(`Media ${job.id} publication reconciled`)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)

    await db.orm.public.Media.where({
      id: job.id,
      status: 'READY',
    }).update({
      nextAttemptAt: new Date(Date.now() + PUBLICATION_RETRY_MS).toISOString(),
    })

    console.error(
      `Media ${job.id} publication reconciliation failed; retry scheduled:`,
      message,
    )
  }
}

async function runWorker(): Promise<void> {
  console.log('Media worker started')

  const INTEGRITY_SCAN_INTERVAL_MS = 24 * 60 * 60 * 1000
  const STAGING_CLEANUP_INTERVAL_MS = 15 * 60 * 1000
  const CLEANUP_INTERVAL_MS = 15 * 60 * 1000
  const RESERVATION_CLEANUP_INTERVAL_MS = 60 * 1000

  let nextReservationCleanupAt = 0
  let nextIntegrityScanAt = 0
  let nextStagingCleanupAt = 0
  let nextCleanupAt = 0

  while (true) {
    try {
      if (Date.now() >= nextStagingCleanupAt) {
        nextStagingCleanupAt = Date.now() + STAGING_CLEANUP_INTERVAL_MS

        try {
          await cleanupPendingMediaStaging()
        } catch (error) {
          console.error('Pending staging cleanup failed:', error)
        }
      }

      // Run cleanup immediately at startup, then every 15 minutes.
      if (Date.now() >= nextCleanupAt) {
        nextCleanupAt = Date.now() + CLEANUP_INTERVAL_MS

        try {
          await cleanupRejectedPosts()
        } catch (error) {
          console.error('Rejected post cleanup failed:', error)
        }

        try {
          await cleanupOrphanedMedia()
        } catch (error) {
          console.error('Orphaned media cleanup failed:', error)
        }
      }

      if (Date.now() >= nextReservationCleanupAt) {
        nextReservationCleanupAt = Date.now() + RESERVATION_CLEANUP_INTERVAL_MS
        await cleanupExpiredUploadReservations()
      }

      const publicationJob = await claimPublicationJob()

      if (publicationJob) {
        await reconcilePublication(publicationJob)
        continue
      }

      if (Date.now() >= nextIntegrityScanAt) {
        nextIntegrityScanAt = Date.now() + INTEGRITY_SCAN_INTERVAL_MS
        await scanPublicMediaIntegrity()
      }

      const job = await claimMediaJob()

      if (!job) {
        await new Promise((resolve) => setTimeout(resolve, 2000))
        continue
      }

      console.log(`Processing media ${job.id}`)

      try {
        await processMediaJob(job)
        console.log(`Media ${job.id} processed successfully`)

        await reconcilePublication({
          id: job.id,
          userId: job.userId,
        })
      } catch (error) {
        console.error(`Media ${job.id} processing failed:`, error)
        await handleProcessingFailure(job, error)
      }
    } catch (error) {
      console.error('Media worker error:', error)
      await new Promise((resolve) => setTimeout(resolve, 2000))
    }
  }
}

runWorker().catch((error) => {
  console.error('Media worker stopped:', error)
  process.exitCode = 1
})
