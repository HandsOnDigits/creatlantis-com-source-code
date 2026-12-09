const API_URL = 'http://localhost:3001/api'

export interface AdminPushStatus {
  enabled: boolean
  deviceCount: number
  publicKey: string | null
}

function base64UrlToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (value.length % 4)) % 4)
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = window.atob(base64)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))

  for (let i = 0; i < raw.length; i++) {
    bytes[i] = raw.charCodeAt(i)
  }

  return bytes
}

export async function getAdminPushStatus(): Promise<AdminPushStatus> {
  const response = await fetch(`${API_URL}/notifications`, {
    credentials: 'include',
    cache: 'no-store',
  })

  const result = await response.json()

  if (!response.ok) {
    throw new Error(result.error ?? 'Unable to load notification settings.')
  }

  return result.data as AdminPushStatus
}

export async function enableAdminPush(): Promise<void> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    throw new Error('Push notifications are not supported by this browser.')
  }

  if (!('Notification' in window)) {
    throw new Error('Browser notifications are not supported.')
  }

  const status = await getAdminPushStatus()

  if (!status.publicKey) {
    throw new Error('Push notification configuration is incomplete.')
  }

  const permission = await Notification.requestPermission()

  if (permission !== 'granted') {
    throw new Error('Notification permission was not granted.')
  }

  const registration = await navigator.serviceWorker.ready

  let subscription = await registration.pushManager.getSubscription()

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlToUint8Array(status.publicKey),
    })
  }

  const response = await fetch(`${API_URL}/notifications`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    credentials: 'include',
    body: JSON.stringify(subscription.toJSON()),
  })

  const result = await response.json()

  if (!response.ok) {
    throw new Error(result.error ?? 'Unable to register this device.')
  }
}

export async function disableAdminPush(): Promise<void> {
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.getSubscription()

  if (!subscription) return

  const response = await fetch(`${API_URL}/notifications`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
    },
    credentials: 'include',
    body: JSON.stringify({
      endpoint: subscription.endpoint,
    }),
  })

  if (!response.ok) {
    const result = await response.json()
    throw new Error(result.error ?? 'Unable to remove this device.')
  }

  await subscription.unsubscribe()
}
