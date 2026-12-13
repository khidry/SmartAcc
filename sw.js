'use strict';
// Bump RELEASE whenever publishing new app files. Cache names include the app's scope.
const RELEASE = '12';
const SCOPE = new URL(self.registration.scope);
const PREFIX = `smartacc-app:${SCOPE.pathname}:`;
const CACHE = PREFIX + RELEASE;
const urlFor = path => new URL(path, SCOPE).href;
const INDEX = urlFor('index.html');
const STATIC = ['manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'].map(urlFor);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // Do not cache a sign-in page or another redirect as the offline app.
    const cache = await caches.open(CACHE);
    for (const url of [INDEX, ...STATIC]) {
      const res = await fetch(url, {cache: 'reload'});
      if (!res.ok || res.redirected || res.url !== url) throw new Error('Missing app file');
      if (url === INDEX && !(await res.clone().text()).includes('name="smartacc-app"')) {
        throw new Error('Unexpected app page');
      }
      await cache.put(url, res);
    }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'APPLY_UPDATE') event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== SCOPE.origin) return;
  if (req.mode === 'navigate' && (url.pathname === SCOPE.pathname || url.pathname === new URL(INDEX).pathname)) {
    event.respondWith((async () => {
      let res;
      try { res = await fetch(req); }
      catch (_) {
        const cache = await caches.open(CACHE);
        return (await cache.match(INDEX)) || Response.error();
      }
      // Only the calculator HTML is saved. Live auth errors and redirects pass through.
      if (res.ok && !res.redirected && (res.headers.get('content-type') || '').includes('text/html')) {
        try {
          const copy = res.clone();
          if ((await copy.clone().text()).includes('name="smartacc-app"')) {
            await (await caches.open(CACHE)).put(INDEX, copy);
          }
        } catch (_) { /* online page still works if storage is unavailable */ }
      }
      return res;
    })());
  } else if (STATIC.includes(url.href)) {
    event.respondWith((async () => (await (await caches.open(CACHE)).match(req)) || fetch(req))());
  }
});
