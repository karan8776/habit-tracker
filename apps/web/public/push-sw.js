/* global self */
/* Push reminders, added to the app's service worker (vite.config.ts: workbox.importScripts).
   The API sends { title, body, url, tag } (PushPayloadSchema in @habit/shared). */

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    // Not JSON: still show something, because browsers require every push to show a notification.
  }
  const title =
    typeof payload.title === 'string' && payload.title ? payload.title : 'Habit Tracker';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof payload.body === 'string' ? payload.body : '',
      // A new reminder with the same tag replaces the old one instead of stacking.
      tag: typeof payload.tag === 'string' ? payload.tag : undefined,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      data: { url: typeof payload.url === 'string' ? payload.url : '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const requested = new URL(event.notification.data?.url ?? '/', self.location.origin);
  // Only ever open this app: a path from the server must not be able to send the user elsewhere.
  const target = requested.origin === self.location.origin ? requested.href : self.location.origin;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (open) {
        await open.focus();
        if ('navigate' in open) await open.navigate(target).catch(() => undefined);
        return;
      }
      await self.clients.openWindow(target);
    }),
  );
});
