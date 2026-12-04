import { mainDb } from '../../src/prisma/main-db'
import {
  getMediaTransferRecord,
  transferMediaToPublic,
} from './media-transfer.service'
import { deleteOriginalObject } from '../../../server/storage/b2.client'
import { sendModerationLiveEvent } from './live-event.service'
import { arePostFoldersPubliclyEligible } from '../../../server/storage/content-visibility.service'
import { revokeMediaFromPublic } from '../../../server/storage/media-publication.service'

export async function approvePost(
  postId: number,
  adminId: string,
): Promise<void> {
  const post = await mainDb.orm.public.Post.where({ id: postId })
    .select('id', 'authorId', 'publicationStatus', 'reviewedByAdminId')
    .first()

  if (!post) {
    throw new Error('Post not found.')
  }

  if (post.publicationStatus === 'REJECTED') {
    throw new Error('A rejected post cannot be approved.')
  }

  const postMedia = await mainDb.orm.public.PostMedia.where({ postId }).all()
  const foldersPublic = await arePostFoldersPubliclyEligible(mainDb, postId)

  for (const item of postMedia) {
    if (foldersPublic) {
      await transferMediaToPublic(item.mediaId)
    } else {
      await revokeMediaFromPublic(mainDb, item.mediaId)
    }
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

  await sendModerationLiveEvent({
    type: 'post.approved',
    postId,
    authorId: post.authorId,
  })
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

  const post = await mainDb.orm.public.Post.where({ id: postId })
    .select(
      'id',
      'authorId',
      'publicationStatus',
      'reviewedByAdminId',
      'rejectionReason',
    )
    .first()

  if (!post) {
    throw new Error('Post not found.')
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

  await sendModerationLiveEvent({
    type: 'post.rejected',
    postId,
    authorId: post.authorId,
    reason: rejectedPost.rejectionReason,
  })

  const postMedia = await mainDb.orm.public.PostMedia.where({
    postId,
  }).all()

  for (const item of postMedia) {
    const { media, variants } = await getMediaTransferRecord(item.mediaId)

    if (media.publicOriginalKey) {
      throw new Error('Rejected post unexpectedly has a public original.')
    }

    if (variants.some((variant) => variant.publicObjectKey)) {
      throw new Error('Rejected post unexpectedly has public variants.')
    }

    await deleteOriginalObject(media.originalKey)

    for (const variant of variants) {
      await deleteOriginalObject(variant.objectKey)
    }
  }
}
