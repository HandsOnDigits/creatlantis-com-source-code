import { presignS3PutObjectUrl } from '@backblaze-labs/b2-sdk/s3'

import {
  getPublicClient,
  getPublicS3Config,
  publicBucketName,
} from './b2.config'

export function getPublicObjectUrl(objectKey: string): string {
  const baseUrl = process.env.B2_PUBLIC_BASE_URL

  if (!baseUrl) {
    throw new Error('Missing environment variable: B2_PUBLIC_BASE_URL')
  }

  const encodedKey = objectKey.split('/').map(encodeURIComponent).join('/')

  return baseUrl.replace(/\/+$/, '') + '/' + encodedKey
}

export function getMediaVariantUrl(objectKey: string): string {
  return getPublicObjectUrl(objectKey)
}

export async function uploadPublicObject(
  fileName: string,
  buffer: Buffer,
  contentType: string,
) {
  const url = await presignS3PutObjectUrl({
    ...(await getPublicS3Config()),
    bucketName: publicBucketName,
    fileName,
    expiresIn: 300,
    contentType,
    contentLength: buffer.byteLength,
  })

  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
    },
    body: new Uint8Array(buffer),
  })

  if (!response.ok) {
    throw new Error('Public B2 upload failed: HTTP ' + response.status)
  }

  return {
    fileName,
    contentType,
    contentLength: buffer.byteLength,
  }
}

export async function verifyPublicObject(
  fileName: string,
  expectedContentLength: number,
  expectedContentType: string,
): Promise<boolean> {
  const url = getMediaVariantUrl(fileName)

  const response = await fetch(url, {
    method: 'HEAD',
    cache: 'no-store',
  })

  if (response.status === 404) {
    return false
  }

  if (!response.ok) {
    throw new Error(
      'Public object verification failed: HTTP ' + response.status,
    )
  }

  const contentLength = Number(response.headers.get('content-length'))
  const contentType = response.headers.get('content-type')

  if (
    contentLength !== expectedContentLength ||
    contentType !== expectedContentType
  ) {
    throw new Error('Public object metadata does not match the expected file.')
  }

  return true
}

export async function downloadPublicObjectBuffer(
  fileName: string,
  expectedContentLength: number,
  expectedContentType: string,
  maxBytes: number,
): Promise<Buffer> {
  if (
    !Number.isSafeInteger(maxBytes) ||
    maxBytes <= 0 ||
    expectedContentLength <= 0 ||
    expectedContentLength > maxBytes
  ) {
    throw new Error('Invalid public object download size.')
  }

  const response = await fetch(getPublicObjectUrl(fileName), {
    method: 'GET',
    cache: 'no-store',
  })

  if (response.status === 404) {
    throw new Error('Public object not found.')
  }

  if (!response.ok || !response.body) {
    throw new Error('Public object download failed: HTTP ' + response.status)
  }

  const contentLength = Number(response.headers.get('content-length'))
  const contentType = response.headers.get('content-type')

  if (
    contentLength !== expectedContentLength ||
    contentType !== expectedContentType
  ) {
    throw new Error('Public object metadata does not match the expected file.')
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

      if (totalSize > maxBytes || totalSize > expectedContentLength) {
        await reader.cancel()
        throw new Error('Public download exceeded its expected size.')
      }

      chunks.push(chunk)
    }
  } finally {
    reader.releaseLock()
  }

  if (totalSize !== expectedContentLength) {
    throw new Error('Public download size does not match the expected file.')
  }

  return Buffer.concat(chunks, totalSize)
}

function isB2NotFoundError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    error.status === 404
  )
}

export async function deletePublicObject(fileName: string): Promise<void> {
  const client = await getPublicClient()

  let response: Awaited<ReturnType<typeof client.raw.downloadFileByName>>

  try {
    response = await client.raw.downloadFileByName(
      client.accountInfo.getDownloadUrl(),
      client.accountInfo.getAuthToken(),
      publicBucketName,
      fileName,
      { method: 'HEAD' },
    )
  } catch (error) {
    if (isB2NotFoundError(error)) {
      return
    }

    throw error
  }

  if (response.status === 404) {
    return
  }

  if (response.status !== 200) {
    throw new Error(
      'Public object metadata request failed with HTTP ' + response.status + '.',
    )
  }

  const rawFileId = response.headers.get('x-bz-file-id')

  if (!rawFileId) {
    throw new Error('Public object metadata did not contain a file ID.')
  }

  const fileId = rawFileId as Parameters<
    typeof client.raw.deleteFileVersion
  >[2]['fileId']

  try {
    await client.raw.deleteFileVersion(
      client.accountInfo.getApiUrl(),
      client.accountInfo.getAuthToken(),
      {
        fileName,
        fileId,
      },
    )
  } catch (error) {
    if (isB2NotFoundError(error)) {
      return
    }

    throw error
  }
}