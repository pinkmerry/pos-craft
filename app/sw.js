/* Keeps the app on the device so it opens without internet. New versions load on the next open. */
const CACHE = 'pos-craft-v14';
const SHELL = ['./', 'index.html', 'pos-craft-db.js', 'pos-craft-line.js', 'setup.html', 'qr.html', 'receipt.html', 'stores.json', 'vendor/qrcode.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return;   // fonts and the shop's live data go to the network
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(   // no-cache: always ask the server, so an update shows on the next open
    (r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
