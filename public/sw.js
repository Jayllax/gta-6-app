/* Lets the app open without internet. The newest files are always used when there is a connection. */
const CACHE = 'bench-v1';
const SHELL = ['./', 'css/style.css', 'js/app.js', 'js/data.js', 'js/store.js', 'icons/icons.svg', 'fonts/figtree.woff2', 'manifest.webmanifest'];
const PICTURES = [
  'barbell-curl', 'chest-row', 'close-press', 'concentration-curl', 'flat-press', 'fly',
  'goblet-squat', 'hammer-curl', 'incline-curl', 'incline-press', 'lateral-raise', 'lying-extension',
  'one-arm-row', 'overhead-extension', 'push-up', 'shoulder-press', 'sit-up', 'split-squat',
].flatMap((id) => [`img/${id}-1.jpg`, `img/${id}-2.jpg`]);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('bench-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => caches.open(CACHE))
      .then((c) => Promise.allSettled(PICTURES.map((p) => c.match(p).then((hit) => hit || c.add(p))))),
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
  const picture = /\.(jpg|png|woff2)$/.test(url.pathname);
  e.respondWith(picture
    ? caches.match(e.request).then((hit) => hit || fresh())
    : fresh().catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || Response.error())));
});
