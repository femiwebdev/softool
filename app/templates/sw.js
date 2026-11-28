/* Service worker: makes the site installable and usable offline.
 * - Pages: network first, falling back to the last cached copy.
 * - /static files: served from cache, refreshed in the background.
 * Uploads and server tools are never cached. */
const CACHE = 'softool-{{ asset_version }}';
const SHELL = [
  '/',
  '/static/css/app.css?v={{ asset_version }}',
  '/static/js/core-runner.js?v={{ asset_version }}',
  '/static/vendor/alpine.min.js?v={{ asset_version }}',
  '/static/favicon.svg',
  '/static/icons/icon-192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/jobs/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('/'))),
    );
    return;
  }

  if (u.pathname.startsWith('/static/')) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        const refresh = fetch(req).then((res) => {
          if (res.ok && res.status === 200) cache.put(req, res.clone());
          return res;
        }).catch(() => hit);
        return hit || refresh;
      }),
    );
  }
});
