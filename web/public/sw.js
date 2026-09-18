/* Hallune web-push service worker.
   Receives push events from the backend (webPushService) and shows a
   notification; clicking it focuses an existing tab or opens the app,
   deep-linking where the payload's data.url points. */

self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (_) { payload = {}; }
  const title = payload.title || 'Hallune';
  const data = payload.data || {};
  const options = {
    body: payload.body || '',
    icon: '/icon-192.png',
    badge: '/badge-72.png',
    tag: data.tag || undefined,          // collapse duplicates (e.g. repeated DMs)
    renotify: !!data.tag,
    data,                                 // carried to notificationclick
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

// Map a notification's data → an in-app path.
function targetUrl(data) {
  if (data && data.url) return data.url;
  switch (data && data.type) {
    case 'dm':
    case 'message_request': return data.from ? `/messages/${data.from}` : '/messages';
    case 'follow':          return data.from ? `/u/${data.fromName || ''}` : '/notifications';
    case 'match':           return '/matches';
    case 'comment':
    case 'like':            return data.dreamId ? `/dream/${data.dreamId}` : '/notifications';
    case 'weekly_report':   return '/settings/report';
    // Straight into the composer. The point of the morning reminder is to catch
    // a dream before it fades; landing on /notifications would cost the seconds
    // the dream is still there for.
    case 'reminder':        return '/create';
    default:                return '/notifications';
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = targetUrl(event.notification.data);
  event.waitUntil((async () => {
    const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientList) {
      // Reuse an open Hallune tab if there is one.
      if ('focus' in client) {
        try { await client.focus(); } catch (_) {}
        if ('navigate' in client && path) { try { await client.navigate(path); } catch (_) {} }
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(path || '/');
  })());
});

// Activate immediately on update so notification handling stays current.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
