// Neueste Fassung aus dem Netz, ohne Netz die gespeicherte.
const LAGER = 'offenbarung-59e6fb7a';
const DATEIEN = ['./', 'app.js', 'vergleich.js', 'excel.js', 'manifest.webmanifest', 'logo.webp', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(LAGER).then(c => c.addAll(DATEIEN)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('offenbarung-') && k !== LAGER).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
