'use strict';

const cacheName = 'echoly-shell-1.26.2';
const assets = [
  'index.html', 'learn.html', 'teacher.html', 'catalog.css', 'learn.css', 'teacher.css', 'playful.css', 'theme.js', 'design/preview.css',
  'data/books.js', 'data/grade4-upper.js', 'data/phonics.js', 'catalog.js', 'learn.js', 'teacher.js', 'speech.js', 'recorder.js', 'progress.js',
  'data/pronunciation-timing.js',
  'student-sync.js', 'practice.js', 'student-tools.js', 'clipboard.js', 'pwa.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
];
const scope = new URL(self.registration.scope);
const cached = new Set(assets.map((asset) => new URL(asset, scope).pathname));

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(assets)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys
    .filter((key) => key.startsWith('echoly-shell-') && key !== cacheName)
    .map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== scope.origin) return;
  if (url.pathname === scope.pathname) url.pathname += 'index.html';
  const dynamicBookAsset = /\/(?:data\/(?:books\/[a-z0-9-]+\.js|audio\/[a-z0-9-]+-timing\.js)|illustrations\/[a-z0-9-]+\/[a-z0-9-]+\.webp)$/.test(url.pathname);
  if (!cached.has(url.pathname) && !dynamicBookAsset) return;
  url.search = '';
  event.respondWith(fetch(request).then(async (response) => {
    if (dynamicBookAsset && response.ok) {
      const cache = await caches.open(cacheName);
      cache.put(url.href, response.clone()).catch(() => {});
    }
    return response;
  }).catch(async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(url.href) ?? Response.error();
  }));
});
