import { db } from '../../src/prisma/db'
import { withMediaPublicationLock } from '../storage/media-publication-lock'
import { deleteOriginalObject } from '../storage/b2.staging'
import { deletePublicObject } from '../storage/b2.public'

async function hasPrivateReferencesFolder(userId: number) {
  const folder = await db.orm.public.Folder.where({
    ownerId: userId,
    systemType: 'PRIVATE_REFERENCES',
  })
    .select('id')
    .first()

  return Boolean(folder)
}

export async function permanentlyDeleteMediaFromReference(
  userId: number,
  referenceId: string,
  type: 'image' | 'download',
): Promise<string | null> {
  if (!(await hasPrivateReferencesFolder(userId))) return null

  return withMediaPublicationLock(userId, async () => {
    const reference =
      type === 'image'
        ? await db.orm.public.MediaReference.where({
            id: referenceId,
            ownerId: userId,
          })
            .select('mediaId')
            .first()
        : await db.orm.public.MediaDownloadReference.where({
            id: referenceId,
            ownerId: userId,
          })
            .select('mediaId')
            .first()

    if (!reference) return null

    const media = await db.orm.public.Media.where({
      id: reference.mediaId,
      userId,
    })
      .select('id', 'originalKey', 'publicOriginalKey')
      .first()

    if (!media) return null

    const variants = await db.orm.public.MediaVariant.where({
      mediaId: media.id,
    })
      .select('objectKey', 'publicObjectKey')
      .all()

    // Delete storage objects before deleting database records.
    await deleteOriginalObject(media.originalKey)

    if (media.publicOriginalKey) {
      await deletePublicObject(media.publicOriginalKey)
    }

    for (const variant of variants) {
      await deleteOriginalObject(variant.objectKey)

      if (variant.publicObjectKey) {
        await deletePublicObject(variant.publicObjectKey)
      }
    }

    await db.orm.public.Media.where({
      id: media.id,
      userId,
    }).delete()

    return media.id
  })
}

export async function permanentlyDeleteJournalFromReference(
  userId: number,
  referenceId: string,
): Promise<number | null> {
  return withMediaPublicationLock(userId, async () => {
    if (!(await hasPrivateReferencesFolder(userId))) return null

    const reference = await db.orm.public.JournalReference.where({
      id: referenceId,
      ownerId: userId,
    })
      .select('postId')
      .first()

    if (!reference) return null

    const post = await db.orm.public.Post.where({
      id: reference.postId,
      authorId: userId,
      type: 'JOURNAL',
    })
      .select('id')
      .first()

    if (!post) return null

    await db.orm.public.Post.where({
      id: post.id,
      authorId: userId,
      type: 'JOURNAL',
    }).delete()

    return post.id
  })
}
