import {
  presignS3GetObjectUrl,
  presignS3PutObjectUrl,
} from '@backblaze-labs/b2-sdk/s3'
import { decodeFileName } from '@backblaze-labs/b2-sdk/raw'
import { createHash } from 'node:crypto'

import {
  getStagingClient,
  getStagingS3Config,
  stagingBucketName,
} from './b2.config'

export async function createOriginalDownloadUrl(
  fileName: string,
): Promise<string> {
  return presignS3GetObjectUrl({
    ...(await getStagingS3Config()),
    bucketName: stagingBucketName,
    fileName,
    expiresIn: 120,
  })
}

export async function createOriginalUploadUrl(
  fileName: string,
  contentType: string,
  contentLength: number,
): Promise<string> {
  return presignS3PutObjectUrl({
    ...(await getStagingS3Config()),
    bucketName: stagingBucketName,
    fileName,
    expiresIn: 300,
    contentType,
    contentLength,
  })
}

export async function getOriginalObjectMetadata(fileName: string) {
  const client = await getStagingClient()

  const response = await client.raw.downloadFileByName(
    client.accountInfo.getDownloadUrl(),
    client.accountInfo.getAuthToken(),
    stagingBucketName,
    fileName,
    { method: 'HEAD' },
  )

  if (response.status === 404) {
    throw new Error('Staging object not found.')
  }

  if (response.status !== 200) {
    throw new Error(
      'Staging object metadata request failed with HTTP ' +
        response.status +
        '.',
    )
  }

  const headers = response.headers
  const encodedFileName = headers.get('x-bz-file-name')

  return {
    fileName: encodedFileName ? decodeFileName(encodedFileName) : null,
    fileId: headers.get('x-bz-file-id'),
    contentType: headers.get('content-type'),
    contentLength: headers.get('content-length'),
    contentSha1: headers.get('x-bz-content-sha1'),
  }
}

export async function downloadOriginalBuffer(
  fileName: string,
  maxBytes: number,
): Promise<Buffer> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new Error('Invalid maximum download size.')
  }

  const client = await getStagingClient()

  const response = await client.raw.downloadFileByName(
    client.accountInfo.getDownloadUrl(),
    client.accountInfo.getAuthToken(),
    stagingBucketName,
    fileName,
  )

  if (response.status === 404) {
    throw new Error('Staging object not found.')
  }

  if (response.status !== 200 || !response.body) {
    throw new Error(
      'Staging download failed with HTTP ' + response.status + '.',
    )
  }

  const contentLength = Number(response.headers.get('content-length'))

  if (
    !Number.isSafeInteger(contentLength) ||
    contentLength <= 0 ||
    contentLength > maxBytes
  ) {
    throw new Error('Staging object has an invalid or excessive size.')
  }

  const reader = response.body.getReader()
  const chunks: Buffer[] = []
  let totalSize = 0

  try {
    while (true) {
      const { done, value } = await reader.read()

      if (done) break

      const chunk = Buffer.from(value)
      totalSize += chunk.length

      if (totalSize > maxBytes || totalSize > contentLength) {
        await reader.cancel()
        throw new Error('Staging download exceeded its expected size.')
      }

      chunks.push(chunk)
    }
  } finally {
    reader.releaseLock()
  }

  if (totalSize !== contentLength) {
    throw new Error('Staging download size does not match its metadata.')
  }

  return Buffer.concat(chunks, totalSize)
}

export async function uploadMediaVariant(
  fileName: string,
  buffer: Buffer,
  contentType: string,
) {
  const client = await getStagingClient()
  const bucketId = client.accountInfo.getAllowedBucketId()

  if (!bucketId) {
    throw new Error('Staging key must be restricted to one bucket.')
  }

  const upload = await client.raw.getUploadUrl(
    client.accountInfo.getApiUrl(),
    client.accountInfo.getAuthToken(),
    { bucketId },
  )

  const result = await client.raw.uploadFile(
    upload.uploadUrl,
    {
      authorization: upload.authorizationToken,
      fileName: fileName.split('/').map(encodeURIComponent).join('/'),
      contentType,
      contentLength: buffer.byteLength,
      contentSha1: createHash('sha1').update(buffer).digest('hex'),
    },
    new Uint8Array(buffer),
  )

  return {
    fileId: result.fileId,
    fileName: result.fileName,
    contentType: result.contentType,
    contentLength: result.contentLength,
  }
}

export async function deleteOriginalObject(fileName: string): Promise<void> {
  const client = await getStagingClient()
  const bucketId = client.accountInfo.getAllowedBucketId()

  if (!bucketId) {
    throw new Error('Staging key must be restricted to one bucket.')
  }

  const apiUrl = client.accountInfo.getApiUrl()
  const authToken = client.accountInfo.getAuthToken()

  const targets: Array<Parameters<typeof client.raw.deleteFileVersion>[2]> = []

  let startFileName: Parameters<
    typeof client.raw.listFileVersions
  >[2]['startFileName']

  let startFileId: Parameters<
    typeof client.raw.listFileVersions
  >[2]['startFileId']

  // Collect every version before deleting anything.
  while (true) {
    const response = await client.raw.listFileVersions(apiUrl, authToken, {
      bucketId,
      prefix: fileName,
      maxFileCount: 1000,
      ...(startFileName ? { startFileName } : {}),
      ...(startFileId ? { startFileId } : {}),
    })

    for (const version of response.files) {
      if (version.fileName === fileName) {
        targets.push({
          fileName: version.fileName,
          fileId: version.fileId,
        })
      }
    }

    if (!response.nextFileName || !response.nextFileId) {
      break
    }

    startFileName = response.nextFileName
    startFileId = response.nextFileId
  }

  // Delete every exact version, including historical versions and hide markers.
  for (const target of targets) {
    await client.raw.deleteFileVersion(apiUrl, authToken, target)
  }
}

export async function verifyStagingObject(
  fileName: string,
  expectedContentLength: number,
  expectedContentType: string,
): Promise<boolean> {
  let metadata: Awaited<ReturnType<typeof getOriginalObjectMetadata>>

  try {
    metadata = await getOriginalObjectMetadata(fileName)
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === 'Staging object not found.'
    ) {
      return false
    }

    if (
      typeof error === 'object' &&
      error !== null &&
      'status' in error &&
      error.status === 404
    ) {
      return false
    }

    throw error
  }

  if (
    Number(metadata.contentLength) !== expectedContentLength ||
    metadata.contentType !== expectedContentType
  ) {
    throw new Error('Staging object metadata does not match the expected file.')
  }

  return true
}
