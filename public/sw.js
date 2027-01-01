// Service worker — makes the app installable (PWA) and usable offline.
//
// Strategy: precache the shell, then for same-origin GETs serve cache-first with
// a background refresh (fast + eventually fresh); navigations are network-first
// with an offline fallback to the cached app shell. Cross-origin requests
// (Google sign-in, Drive sync) are left untouched so nothing is intercepted or
// cached that shouldn't be.

const VERSION = 'bmbr-v1';
const BASE = new URL('./', self.location).pathname; // '/' in dev, '/BlackMirrorBikeRide/' on Pages
const SHELL = [
  BASE,
  BASE + 'index.html',
  BASE + 'manifest.webmanifest',
  BASE + 'favicon.svg',
  BASE + 'body.bin',
  BASE + 'icon-192.png',
  BASE + 'icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(SHELL).catch(() => {}); // tolerate any single 404 during precache
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION && k.startsWith('bmbr-')) await caches.delete(k); // the origin is shared with sibling apps
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return; // don't touch cross-origin

  e.respondWith((async () => {
    const cache = await caches.open(VERSION);

    if (req.mode === 'navigate') {
      try {
        const net = await fetch(req);
        cache.put(req, net.clone());
        return net;
      } catch {
        return (await cache.match(req)) || (await cache.match(BASE + 'index.html')) || (await cache.match(BASE)) || Response.error();
      }
    }

    const cached = await cache.match(req);
    if (cached) {
      if (new URL(req.url).pathname.startsWith(BASE + 'cities/')) return cached; // a city is large and its address carries its version, so it is fetched once
      fetch(req).then((r) => { if (r && r.status === 200) cache.put(req, r.clone()); }).catch(() => {});
      return cached;
    }
    try {
      const net = await fetch(req);
      if (net && net.status === 200) cache.put(req, net.clone());
      return net;
    } catch {
      return Response.error();
    }
  })());
});
