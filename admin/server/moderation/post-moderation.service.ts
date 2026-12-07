import { mainDb } from '../../src/prisma/main-db'
import { moderationLockPool } from '../db/moderation-lock.pool'
import { sendModerationLiveEvent } from './live-event.service'
import { reconcileMediaPublication } from '../../../server/storage/media-publication.service'

const PUBLICATION_RETRY_MS = 60 * 1000

const mediaPublicationLock = async <T>(
  _userId: number,
  operation: () => Promise<T>,
): Promise<T> => operation()

async function reconcileMediaPublicationWithRetry(
  mediaId: string,
): Promise<void> {
  try {
    await reconcileMediaPublication(mainDb, mediaId, mediaPublicationLock)

    await mainDb.orm.public.Media.where({
      id: mediaId,
      status: 'READY',
    }).update({
      nextAttemptAt: null,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    let retryScheduled = false

    try {
      await mainDb.orm.public.Media.where({
        id: mediaId,
        status: 'READY',
      }).update({
        nextAttemptAt: new Date(
          Date.now() + PUBLICATION_RETRY_MS,
        ).toISOString(),
      })

      retryScheduled = true
    } catch (scheduleError) {
      console.error(
        `Failed to schedule media publication retry for ${mediaId}:`,
        scheduleError,
      )
    }

    console.error(
      `Media ${mediaId} publication reconciliation failed (${retryScheduled ? 'retry scheduled' : 'retry could not be scheduled'}):`,
      message,
    )
  }
}
export async function approvePost(
  postId: number,
  adminId: string,
): Promise<void> {
  const initialPost = await mainDb.orm.public.Post.where({ id: postId })
    .select('id', 'authorId')
    .first()

  if (!initialPost) {
    throw new Error('Post not found.')
  }

  const lockClient = await moderationLockPool.connect()
  let advisoryLockAcquired = false
  let destroyLockClient = false

  try {
    await lockClient.query('SELECT pg_advisory_lock($1, $2)', [
      124657902,
      initialPost.authorId,
    ])
    advisoryLockAcquired = true

    const post = await mainDb.orm.public.Post.where({ id: postId })
      .select('id', 'authorId', 'publicationStatus')
      .first()

    if (!post) {
      throw new Error('Post not found.')
    }

    if (post.authorId !== initialPost.authorId) {
      throw new Error('Post author changed during moderation.')
    }

    if (post.publicationStatus === 'REJECTED') {
      throw new Error('A rejected post cannot be approved.')
    }

    if (post.publicationStatus === 'PENDING_APPROVAL') {
      await mainDb.orm.public.Post.where({
        id: postId,
        publicationStatus: 'PENDING_APPROVAL',
      }).update({
        publicationStatus: 'APPROVED',
        reviewedAt: new Date().toISOString(),
        reviewedByAdminId: adminId,
        rejectionReason: null,
      })
    }

    const approvedPost = await mainDb.orm.public.Post.where({ id: postId })
      .select('publicationStatus', 'reviewedByAdminId')
      .first()

    if (
      !approvedPost ||
      approvedPost.publicationStatus !== 'APPROVED' ||
      !approvedPost.reviewedByAdminId
    ) {
      throw new Error('Post approval could not be completed.')
    }

    const postMedia = await mainDb.orm.public.PostMedia.where({ postId }).all()

    for (const item of postMedia) {
      await reconcileMediaPublicationWithRetry(item.mediaId)
    }

    await sendModerationLiveEvent({
      type: 'post.approved',
      postId,
      authorId: post.authorId,
    })
  } finally {
    if (advisoryLockAcquired) {
      try {
        const result = await lockClient.query<{ unlocked: boolean }>(
          'SELECT pg_advisory_unlock($1, $2) AS unlocked',
          [124657902, initialPost.authorId],
        )

        if (!result.rows[0]?.unlocked) {
          destroyLockClient = true
        }
      } catch (error) {
        console.error('Failed to release post approval lock:', error)
        destroyLockClient = true
      }
    }

    lockClient.release(destroyLockClient)
  }
}

export async function rejectPost(
  postId: number,
  adminId: string,
  reason: string,
): Promise<void> {
  const normalizedReason = reason.trim()

  if (!normalizedReason) {
    throw new Error('A rejection reason is required.')
  }

  const initialPost = await mainDb.orm.public.Post.where({ id: postId })
    .select('id', 'authorId')
    .first()

  if (!initialPost) {
    throw new Error('Post not found.')
  }

  const lockClient = await moderationLockPool.connect()
  let advisoryLockAcquired = false
  let destroyLockClient = false

  try {
    await lockClient.query('SELECT pg_advisory_lock($1, $2)', [
      124657902,
      initialPost.authorId,
    ])
    advisoryLockAcquired = true

    const post = await mainDb.orm.public.Post.where({ id: postId })
      .select('id', 'authorId', 'publicationStatus')
      .first()

    if (!post) {
      throw new Error('Post not found.')
    }

    if (post.authorId !== initialPost.authorId) {
      throw new Error('Post author changed during moderation.')
    }

    if (post.publicationStatus === 'APPROVED') {
      throw new Error('An approved post cannot be rejected.')
    }

    if (post.publicationStatus === 'PENDING_APPROVAL') {
      await mainDb.orm.public.Post.where({
        id: postId,
        publicationStatus: 'PENDING_APPROVAL',
      }).update({
        publicationStatus: 'REJECTED',
        reviewedAt: new Date().toISOString(),
        reviewedByAdminId: adminId,
        rejectionReason: normalizedReason,
      })
    }

    const rejectedPost = await mainDb.orm.public.Post.where({ id: postId })
      .select('publicationStatus', 'reviewedByAdminId', 'rejectionReason')
      .first()

    if (
      !rejectedPost ||
      rejectedPost.publicationStatus !== 'REJECTED' ||
      !rejectedPost.reviewedByAdminId ||
      !rejectedPost.rejectionReason
    ) {
      throw new Error('Post rejection could not be completed.')
    }

    const postMedia = await mainDb.orm.public.PostMedia.where({ postId }).all()

    for (const item of postMedia) {
      await reconcileMediaPublicationWithRetry(item.mediaId)
    }

    await sendModerationLiveEvent({
      type: 'post.rejected',
      postId,
      authorId: post.authorId,
      reason: rejectedPost.rejectionReason,
    })
  } finally {
    if (advisoryLockAcquired) {
      try {
        const result = await lockClient.query<{ unlocked: boolean }>(
          'SELECT pg_advisory_unlock($1, $2) AS unlocked',
          [124657902, initialPost.authorId],
        )

        if (!result.rows[0]?.unlocked) {
          destroyLockClient = true
        }
      } catch (error) {
        console.error('Failed to release post rejection lock:', error)
        destroyLockClient = true
      }
    }

    lockClient.release(destroyLockClient)
  }
}
