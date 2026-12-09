self.addEventListener('push', (event) => {
  let payload = {}

  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = {
      title: 'CreAtlantis',
      body: event.data?.text() ?? 'You have a new notification.',
    }
  }

  const title =
    typeof payload.title === 'string' ? payload.title : 'CreAtlantis'

  const options = {
    body: typeof payload.body === 'string' ? payload.body : '',
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    data: payload.data ?? { url: '/notifications' },
  }

  event.waitUntil(
    self.registration.showNotification(title, options),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  const targetUrl = new URL(
    event.notification.data?.url ?? '/notifications',
    self.location.origin,
  )

  if (targetUrl.origin !== self.location.origin) {
    return
  }

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(
      (windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            return client.focus().then(() => {
              if (client.navigate) {
                return client.navigate(targetUrl.href)
              }
            })
          }
        }

        return clients.openWindow(targetUrl.href)
      },
    ),
  )
})
