import { presignS3PutObjectUrl } from '@backblaze-labs/b2-sdk/s3'

import {
  getPublicClient,
  getPublicS3Config,
  publicBucketName,
  resetPublicClient,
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

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxAttempts = 3,
): Promise<Response> {
  let lastError: unknown

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetch(url, init)

      if (response.status < 500 || attempt === maxAttempts) {
        return response
      }

      lastError = new Error(`HTTP ${response.status}`)
    } catch (error) {
      lastError = error

      if (attempt === maxAttempts) {
        throw error
      }
    }

    await new Promise((resolve) => setTimeout(resolve, attempt * 500))
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Public object request failed.')
}

export async function verifyPublicObject(
  fileName: string,
  expectedContentLength: number,
  expectedContentType: string,
): Promise<boolean> {
  const url = getMediaVariantUrl(fileName)

  const response = await fetchWithRetry(url, {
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

export async function deletePublicObject(fileName: string): Promise<void> {
  let client = await getPublicClient()

  const targets: Array<Parameters<typeof client.raw.deleteFileVersion>[2]> = []

  const bucketId = client.accountInfo.getAllowedBucketId()

  if (!bucketId) {
    throw new Error('Public key must be restricted to one bucket.')
  }

  let startFileName: Parameters<
    typeof client.raw.listFileVersions
  >[2]['startFileName']

  let startFileId: Parameters<
    typeof client.raw.listFileVersions
  >[2]['startFileId']

  let refreshed = false

  // Collect every version before deleting anything.
  while (true) {
    try {
      const response = await client.raw.listFileVersions(
        client.accountInfo.getApiUrl(),
        client.accountInfo.getAuthToken(),
        {
          bucketId,
          prefix: fileName,
          maxFileCount: 1000,
          ...(startFileName ? { startFileName } : {}),
          ...(startFileId ? { startFileId } : {}),
        },
      )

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
    } catch (error) {
      if (
        refreshed ||
        typeof error !== 'object' ||
        error === null ||
        !('status' in error) ||
        error.status !== 401
      ) {
        throw error
      }

      resetPublicClient()
      client = await getPublicClient()
      refreshed = true
    }
  }

  // Delete every exact version, including historical versions and hide markers.
  for (const target of targets) {
    try {
      await client.raw.deleteFileVersion(
        client.accountInfo.getApiUrl(),
        client.accountInfo.getAuthToken(),
        target,
      )
    } catch (error) {
      if (
        refreshed ||
        typeof error !== 'object' ||
        error === null ||
        !('status' in error) ||
        error.status !== 401
      ) {
        throw error
      }

      resetPublicClient()
      client = await getPublicClient()
      refreshed = true

      await client.raw.deleteFileVersion(
        client.accountInfo.getApiUrl(),
        client.accountInfo.getAuthToken(),
        target,
      )
    }
  }
}
