import type { db } from '../../src/prisma/db'

type Database = Pick<typeof db, 'orm'>

async function isValidJournalThumbnailReference(
  database: Database,
  referenceId: string,
  ownerId: number,
): Promise<string | null> {
  const reference = await database.orm.public.MediaReference.where({
    id: referenceId,
    ownerId,
    expiresAt: null,
    revokedAt: null,
  })
    .select('mediaId', 'variantId')
    .first()

  if (!reference?.variantId) {
    return null
  }

  const media = await database.orm.public.Media.where({
    id: reference.mediaId,
    userId: ownerId,
    status: 'READY',
  })
    .select('id')
    .first()

  if (!media) {
    return null
  }

  const variant = await database.orm.public.MediaVariant.where({
    id: reference.variantId,
    mediaId: reference.mediaId,
  })
    .select('id')
    .first()

  return variant ? reference.mediaId : null
}

export async function isFolderPublicOrRoot(
  database: Database,
  folderId: string | null,
): Promise<boolean> {
  let currentFolderId = folderId

  while (currentFolderId !== null) {
    const folder = await database.orm.public.Folder.where({
      id: currentFolderId,
    })
      .select('parentId', 'visibility')
      .first()

    if (!folder || folder.visibility !== 'PUBLIC') {
      return false
    }

    currentFolderId = folder.parentId
  }

  return true
}

export async function isPostPubliclyEligible(
  database: Database,
  postId: number,
): Promise<boolean> {
  const post = await database.orm.public.Post.where({
    id: postId,
  })
    .select(
      'publicationStatus',
      'folderId',
      'authorId',
      'thumbnailMediaId',
      'thumbnailReferenceId',
    )
    .first()

  if (!post || post.publicationStatus !== 'APPROVED') {
    return false
  }

  if (!(await isFolderPublicOrRoot(database, post.folderId))) {
    return false
  }

  const postMedia = await database.orm.public.PostMedia.where({
    postId,
  }).all()

  for (const item of postMedia) {
    const media = await database.orm.public.Media.where({
      id: item.mediaId,
    })
      .select('folderId', 'status')
      .first()

    if (!media || media.status !== 'READY') {
      return false
    }

    if (!(await isFolderPublicOrRoot(database, media.folderId))) {
      return false
    }
  }

  if (post.thumbnailMediaId) {
    const thumbnail = await database.orm.public.Media.where({
      id: post.thumbnailMediaId,
    })
      .select('folderId', 'status')
      .first()

    if (
      !thumbnail ||
      thumbnail.status !== 'READY' ||
      !(await isFolderPublicOrRoot(database, thumbnail.folderId))
    ) {
      return false
    }
  }

  if (post.thumbnailReferenceId) {
    const referenceMediaId = await isValidJournalThumbnailReference(
      database,
      post.thumbnailReferenceId,
      post.authorId,
    )

    if (!referenceMediaId) {
      return false
    }
  }

  return true
}

/**
 * True when the media's original and all its variants may be public.
 *
 * A thumbnail reference alone does not grant full-media publication.
 */
export async function isMediaFullyPubliclyEligible(
  database: Database,
  mediaId: string,
): Promise<boolean> {
  const media = await database.orm.public.Media.where({
    id: mediaId,
    status: 'READY',
  })
    .select('folderId')
    .first()

  if (!media) {
    return false
  }

  const postMedia = await database.orm.public.PostMedia.where({
    mediaId,
  }).all()

  const thumbnailPosts = await database.orm.public.Post.where({
    thumbnailMediaId: mediaId,
  })
    .select('id')
    .all()

  const thumbnailReferences = await database.orm.public.MediaReference.where({
    mediaId,
    expiresAt: null,
    revokedAt: null,
  })
    .select('id')
    .all()

  const fullMediaPostIds = new Set<number>()
  const referencingPostIds = new Set<number>()

  for (const item of postMedia) {
    fullMediaPostIds.add(item.postId)
    referencingPostIds.add(item.postId)
  }

  for (const post of thumbnailPosts) {
    fullMediaPostIds.add(post.id)
    referencingPostIds.add(post.id)
  }

  for (const reference of thumbnailReferences) {
    const posts = await database.orm.public.Post.where({
      thumbnailReferenceId: reference.id,
    })
      .select('id')
      .all()

    for (const post of posts) {
      referencingPostIds.add(post.id)
    }
  }

  for (const postId of fullMediaPostIds) {
    if (await isPostPubliclyEligible(database, postId)) {
      return true
    }
  }

  // A media file referenced by a post cannot fall back to standalone
  // folder publication when that post is not eligible.
  if (referencingPostIds.size > 0) {
    return false
  }

  // Standalone media is public only when explicitly placed in a public folder.
  return (
    media.folderId !== null &&
    (await isFolderPublicOrRoot(database, media.folderId))
  )
}

/**
 * Returns only the variant IDs selected by active, permanent references
 * used as thumbnails by publicly eligible posts.
 */
export async function getPubliclyEligibleVariantIds(
  database: Database,
  mediaId: string,
): Promise<string[]> {
  const references = await database.orm.public.MediaReference.where({
    mediaId,
    expiresAt: null,
    revokedAt: null,
  })
    .select('id', 'variantId')
    .all()

  const eligibleVariantIds = new Set<string>()

  for (const reference of references) {
    if (!reference.variantId) {
      continue
    }

    const posts = await database.orm.public.Post.where({
      thumbnailReferenceId: reference.id,
    })
      .select('id')
      .all()

    for (const post of posts) {
      if (await isPostPubliclyEligible(database, post.id)) {
        eligibleVariantIds.add(reference.variantId)
        break
      }
    }
  }

  return [...eligibleVariantIds]
}

/**
 * Compatibility wrapper for callers that only need to know whether
 * any part of the media is eligible for public publication.
 */
export async function isMediaPubliclyEligible(
  database: Database,
  mediaId: string,
): Promise<boolean> {
  if (await isMediaFullyPubliclyEligible(database, mediaId)) {
    return true
  }

  return (await getPubliclyEligibleVariantIds(database, mediaId)).length > 0
}

export async function arePostFoldersPubliclyEligible(
  database: Database,
  postId: number,
): Promise<boolean> {
  const post = await database.orm.public.Post.where({ id: postId })
    .select('folderId', 'authorId', 'thumbnailMediaId', 'thumbnailReferenceId')
    .first()

  if (!post || !(await isFolderPublicOrRoot(database, post.folderId))) {
    return false
  }

  const postMedia = await database.orm.public.PostMedia.where({
    postId,
  }).all()

  for (const item of postMedia) {
    const media = await database.orm.public.Media.where({
      id: item.mediaId,
    })
      .select('folderId')
      .first()

    if (!media || !(await isFolderPublicOrRoot(database, media.folderId))) {
      return false
    }
  }

  if (post.thumbnailMediaId) {
    const thumbnail = await database.orm.public.Media.where({
      id: post.thumbnailMediaId,
    })
      .select('folderId', 'status')
      .first()

    if (
      !thumbnail ||
      thumbnail.status !== 'READY' ||
      !(await isFolderPublicOrRoot(database, thumbnail.folderId))
    ) {
      return false
    }
  }

  if (post.thumbnailReferenceId) {
    const referenceMediaId = await isValidJournalThumbnailReference(
      database,
      post.thumbnailReferenceId,
      post.authorId,
    )

    if (!referenceMediaId) {
      return false
    }
  }

  return true
}

export async function getFolderAffectedMediaIds(
  database: Database,
  folderIds: string[],
): Promise<string[]> {
  if (folderIds.length === 0) {
    return []
  }

  const folders = await database.orm.public.Folder.where((folder) =>
    folder.parentId.isNotNull(),
  )
    .select('id', 'parentId')
    .all()

  const affectedFolderIds = new Set(folderIds)
  let changed = true

  while (changed) {
    changed = false

    for (const folder of folders) {
      if (
        folder.parentId !== null &&
        affectedFolderIds.has(folder.parentId) &&
        !affectedFolderIds.has(folder.id)
      ) {
        affectedFolderIds.add(folder.id)
        changed = true
      }
    }
  }

  const mediaInFolders = await database.orm.public.Media.where((media) =>
    media.folderId.isNotNull(),
  )
    .select('id', 'folderId')
    .all()

  const postsInFolders = await database.orm.public.Post.where((post) =>
    post.folderId.isNotNull(),
  )
    .select(
      'id',
      'folderId',
      'authorId',
      'thumbnailMediaId',
      'thumbnailReferenceId',
    )
    .all()

  const mediaIds = new Set(
    mediaInFolders
      .filter(
        (media) =>
          media.folderId !== null && affectedFolderIds.has(media.folderId),
      )
      .map((media) => media.id),
  )

  for (const post of postsInFolders) {
    if (post.folderId === null || !affectedFolderIds.has(post.folderId)) {
      continue
    }

    if (post.thumbnailMediaId) {
      mediaIds.add(post.thumbnailMediaId)
    }

    if (post.thumbnailReferenceId) {
      const referenceMediaId = await isValidJournalThumbnailReference(
        database,
        post.thumbnailReferenceId,
        post.authorId,
      )

      if (referenceMediaId) {
        mediaIds.add(referenceMediaId)
      }
    }

    const postMedia = await database.orm.public.PostMedia.where({
      postId: post.id,
    }).all()

    for (const item of postMedia) {
      mediaIds.add(item.mediaId)
    }
  }

  return [...mediaIds]
}

export async function isJournalReferenceEligible(
  database: Database,
  postId: number,
  ownerId: number,
): Promise<boolean> {
  const post = await database.orm.public.Post.where({
    id: postId,
    authorId: ownerId,
    type: 'JOURNAL',
    publicationStatus: 'APPROVED',
  })
    .select('id', 'thumbnailMediaId', 'thumbnailReferenceId')
    .first()

  if (!post) {
    return false
  }

  const postMedia = await database.orm.public.PostMedia.where({
    postId,
  }).all()

  for (const item of postMedia) {
    const media = await database.orm.public.Media.where({
      id: item.mediaId,
      userId: ownerId,
      status: 'READY',
    })
      .select('id')
      .first()

    if (!media) {
      return false
    }
  }

  if (post.thumbnailMediaId) {
    const thumbnail = await database.orm.public.Media.where({
      id: post.thumbnailMediaId,
      userId: ownerId,
      status: 'READY',
    })
      .select('id')
      .first()

    if (!thumbnail) {
      return false
    }
  }

  if (post.thumbnailReferenceId) {
    const referenceMediaId = await isValidJournalThumbnailReference(
      database,
      post.thumbnailReferenceId,
      ownerId,
    )

    if (!referenceMediaId) {
      return false
    }
  }

  return true
}
