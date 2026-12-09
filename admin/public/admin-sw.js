"use strict";
/// <reference lib="webworker" />
(() => {
    const sw = self;
    sw.addEventListener('push', (event) => {
        if (!event.data)
            return;
        let payload;
        try {
            payload = event.data.json();
        }
        catch {
            payload = {
                title: 'CreAtlantis Admin',
                body: event.data.text(),
            };
        }
        event.waitUntil(sw.registration.showNotification(payload.title || 'CreAtlantis Admin', {
            body: payload.body || '',
            icon: '/favicon.ico',
            badge: '/favicon.ico',
            tag: payload.tag || 'creatlantis-admin',
            data: {
                url: payload.url || '/',
            },
        }));
    });
    sw.addEventListener('notificationclick', (event) => {
        event.notification.close();
        const targetUrl = new URL(event.notification.data?.url || '/', sw.location.origin).href;
        event.waitUntil(sw.clients
            .matchAll({
            type: 'window',
            includeUncontrolled: true,
        })
            .then(async (windowClients) => {
            for (const client of windowClients) {
                if (client.url.startsWith(sw.location.origin)) {
                    await client.navigate(targetUrl);
                    return client.focus();
                }
            }
            return sw.clients.openWindow(targetUrl);
        }));
    });
})();
