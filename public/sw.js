/* Lets the app open without internet. The newest files are always used when there is a connection. */
const CACHE = 'bench-v3';
const SHELL = [
  './',
  'css/style.css',
  'js/app.js',
  'js/data.js',
  'js/badges.js',
  'js/store.js',
  'js/look.js',
  'js/i18n.js',
  'js/da.js',
  'icons/icons.svg',
  'fonts/figtree.woff2',
  'manifest.webmanifest?v=2',
];
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith('bench-') && k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || /\/(api|data)\//.test(url.pathname)) return;
  const fresh = () =>
    fetch(e.request).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)));
      }
      return res;
    });
  // Pictures never change, so take them from the phone first
  const picture = /\.(webp|png|woff2)$/.test(url.pathname);
  e.respondWith(
    picture
      ? caches.match(e.request).then((hit) => hit || fresh())
      : fresh().catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || Response.error())),
  );
});

/* Reminders from the server. Every one must be shown, or the iPhone takes the permission away. */
self.addEventListener('push', (e) => {
  let m = {};
  try {
    m = e.data.json();
  } catch {}
  e.waitUntil(
    Promise.all([
      self.registration.showNotification(m.title || '🔔 Reminder', {
        body: m.body || 'Open the app to see your goals.',
        tag: m.tag || 'reminder',
        icon: 'icons/icon-192.png?v=2',
      }),
      // The app's own chime, if it is open. The sound of the notification itself is decided by the phone.
      self.clients
        .matchAll({ type: 'window' })
        .then((all) => all.filter((c) => c.visibilityState == 'visible').forEach((c) => c.postMessage('bling'))),
    ]),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((all) => {
      if (!all.length) return self.clients.openWindow('./#home');
      all[0].postMessage('home');
      return all[0].focus();
    }),
  );
});
