import type { db } from '../../src/prisma/db'

type Database = Pick<typeof db, 'orm'>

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
    .select('publicationStatus', 'folderId', 'thumbnailMediaId')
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

  return true
}

export async function isMediaPubliclyEligible(
  database: Database,
  mediaId: string,
): Promise<boolean> {
  const media = await database.orm.public.Media.where({
    id: mediaId,
  })
    .select('folderId', 'status')
    .first()

  if (!media || media.status !== 'READY') {
    return false
  }

  if (!(await isFolderPublicOrRoot(database, media.folderId))) {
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

  const referencingPostIds = new Set<number>()

  for (const item of postMedia) {
    referencingPostIds.add(item.postId)
  }

  for (const post of thumbnailPosts) {
    referencingPostIds.add(post.id)
  }

  if (referencingPostIds.size > 0) {
    for (const postId of referencingPostIds) {
      if (await isPostPubliclyEligible(database, postId)) {
        return true
      }
    }

    return false
  }

  // Standalone media is public only when explicitly placed in a public folder.
  return media.folderId !== null
}

export async function arePostFoldersPubliclyEligible(
  database: Database,
  postId: number,
): Promise<boolean> {
  const post = await database.orm.public.Post.where({ id: postId })
    .select('folderId', 'thumbnailMediaId')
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
    .select('id', 'folderId', 'thumbnailMediaId')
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
    .select('id', 'thumbnailMediaId')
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

  return true
}
