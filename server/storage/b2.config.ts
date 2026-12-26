import { B2Client } from '@backblaze-labs/b2-sdk'
import type { B2S3Config } from '@backblaze-labs/b2-sdk/s3'

function requiredEnv(name: string): string {
  const value = process.env[name]

  if (!value) {
    throw new Error('Missing environment variable: ' + name)
  }

  return value
}

export const stagingApplicationKeyId = requiredEnv(
  'B2_STAGING_APPLICATION_KEY_ID',
)
export const stagingApplicationKey = requiredEnv('B2_STAGING_APPLICATION_KEY')
export const stagingBucketName = requiredEnv('B2_STAGING_BUCKET')

export const publicApplicationKeyId = requiredEnv(
  'B2_PUBLIC_APPLICATION_KEY_ID',
)
export const publicApplicationKey = requiredEnv('B2_PUBLIC_APPLICATION_KEY')
export const publicBucketName = requiredEnv('B2_PUBLIC_BUCKET')

let stagingClientPromise: Promise<B2Client> | undefined
let publicClientPromise: Promise<B2Client> | undefined

export async function getStagingClient(): Promise<B2Client> {
  stagingClientPromise ??= (async () => {
    const client = new B2Client({
      applicationKeyId: stagingApplicationKeyId,
      applicationKey: stagingApplicationKey,
    })

    await client.authorize()
    return client
  })()

  return stagingClientPromise
}

export async function getStagingS3Config(): Promise<B2S3Config> {
  const client = await getStagingClient()

  return {
    accountInfo: client.accountInfo,
    applicationKeyId: stagingApplicationKeyId,
    applicationKey: stagingApplicationKey,
  }
}

export async function getPublicClient(): Promise<B2Client> {
  publicClientPromise ??= (async () => {
    const client = new B2Client({
      applicationKeyId: publicApplicationKeyId,
      applicationKey: publicApplicationKey,
    })

    await client.authorize()

    return client
  })()

  return publicClientPromise
}

export async function getPublicS3Config(): Promise<B2S3Config> {
  const client = await getPublicClient()

  return {
    accountInfo: client.accountInfo,
    applicationKeyId: publicApplicationKeyId,
    applicationKey: publicApplicationKey,
  }
}

export function resetPublicClient(): void {
  publicClientPromise = undefined
}
