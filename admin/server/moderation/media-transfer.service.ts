import { mainDb } from '../../src/prisma/main-db'

import {
  getMediaTransferRecord as getSharedMediaTransferRecord,
  transferMediaToPublic as transferSharedMediaToPublic,
} from '../../../server/storage/media-publication.service'

export function getMediaTransferRecord(mediaId: string) {
  return getSharedMediaTransferRecord(mainDb, mediaId)
}

export function transferMediaToPublic(mediaId: string): Promise<void> {
  return transferSharedMediaToPublic(mainDb, mediaId)
}
