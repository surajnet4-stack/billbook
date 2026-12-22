/* BillBook service worker — caches the whole app so it works offline.
   Change CACHE_VERSION when you change any file in APP_SHELL. */

const CACHE_VERSION = 'billbook-v7';
const APP_SHELL = [
  './',
  './index.html',
  './css/styles.css',
  './js/app.js',
  './js/i18n.js',
  './js/utils.js',
  './js/store.js',
  './js/pdf.js',
  './js/qr.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

/**
 * The cached app page, ready for a navigation.
 * Some hosts redirect the page URL (for example /app/index.html to /app/).
 * Browsers reject a redirected response for a page navigation, so rebuild it
 * as a clean response and drop the compression headers of the old one.
 */
async function shellPage() {
  const cached = (await caches.match('./index.html', { ignoreSearch: true }))
    || (await caches.match('./', { ignoreSearch: true }));
  if (!cached) return null;
  if (!cached.redirected) return cached;
  const headers = new Headers(cached.headers);
  headers.delete('content-encoding');
  headers.delete('content-length');
  const body = await cached.text();
  return new Response(body, { status: 200, statusText: 'OK', headers });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Pages: serve the cached app shell first so the app opens offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      shellPage()
        .then((cached) => cached || fetch(request))
        .catch(() => shellPage()),
    );
    return;
  }

  // Everything else: cache first, then network. New files are added to the cache.
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => {
          if (request.destination === 'document') {
            return caches.match('./index.html', { ignoreSearch: true });
          }
          return Response.error();
        });
    }),
  );
});
