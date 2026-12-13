// Offline support: the app shell and map data come from cache when there's no signal,
// and refresh in the background when there is. The API and weather are never cached here.
importScripts('version.js');
const CACHE = 'roofoos-' + self.APP_VERSION;
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'version.js', 'via.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  'family/', 'family/family.js', 'trips/index.json', 'trips/sf-siouxfalls.json', 'data/states.json', 'data/roads.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.includes('/api/')) return;
  const local = url.origin === location.origin, fonts = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!local && !fonts) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(e.request);
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
