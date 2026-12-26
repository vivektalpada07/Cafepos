// Offline support: caches the app so it keeps working if the cafe Wi-Fi drops.
// Bump the version when you change files so tablets pick up the new version.
const CACHE = 'cafe-pos-v8';
const FILES = ['./', './index.html', './css/style.css', './js/store.js', './js/app.js', './js/menu.js', './js/owner.js', './js/printer.js', './js/sync.js', './js/config.js', './js/supabase.js', './js/qrcode.js',
  './manifest.webmanifest', './images/icon-192.png', './images/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Network first (so updates show), fall back to cache when offline.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match(e.request))
  );
});
