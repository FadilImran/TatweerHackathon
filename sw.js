const files = [
  './',
  'index.html',
  'manifest.webmanifest',
  'assets/riwaq.svg',
  'vendor/leaflet.css',
  'style.css',
  'studio.css',
  'oasis.css',
  'vendor/lucide.js',
  'vendor/qrcode.js',
  'assets/climate.js',
  'thermal.js',
  'vendor/three.min.js',
  'reconstruction.js',
  'scene.js',
  'vision.js',
  'designer.js',
  'tour.css',
  'vendor/leaflet.js',
  'capture.js',
  'locations.js',
  'tools.css',
  'assets/icon-192.png',
  'vendor/tesseract.min.js',
  'planning.js',
  'rooms.js',
  'house.js',
  'advice.js',
  'schedule.js',
  'sharing.js',
  'insights.js',
  'bills.js',
  'sunpath.js',
  'advisor.js',
  'connect.js',
  'offline.js',
  'translations.js',
  'app.js',
  'assets/dm-sans.woff2',
  'assets/living.png',
  'assets/liwa.svg',
  'assets/dunes.svg',
  'assets/icon-512.png',
  'vendor/vision-data.js',
  'vendor/ort.wasm.min.js',
  'vendor/eng.traineddata.gz',
  'vendor/ara.traineddata.gz',
  'vendor/worker.min.js',
  'vendor/tesseract-core-lstm.wasm.js',
];
const prefix = 'riwaq-' + self.registration.scope + '-';
const cacheName = prefix + '20261217-1';
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(
        files.map((file) => new Request(new URL(file, self.registration.scope), { cache: 'reload' })),
      );
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      await Promise.all(
        (await caches.keys())
          .filter((k) => k.startsWith(prefix) && k !== cacheName)
          .map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (
    e.request.method !== 'GET' ||
    !url.href.startsWith(self.registration.scope) ||
    e.request.headers.has('Authorization')
  )
    return;
  const path = url.pathname.slice(new URL(self.registration.scope).pathname.length) || './';
  if (files.includes(path))
    e.respondWith(
      caches.open(cacheName).then(async (cache) => (await cache.match(path)) || fetch(e.request)),
    );
});
self.addEventListener('push', (event) => {
  const message = event.data?.text() || 'Riwaq';
  event.waitUntil(
    self.registration.showNotification('Riwaq · رواق', {
      body: message,
      icon: 'assets/icon-192.png',
      tag: 'riwaq-daily',
    }),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow(self.registration.scope + '#studio'));
});
