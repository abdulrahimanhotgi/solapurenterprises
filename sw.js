/* Solapur Enterprises — offline support. Bump VERSION to force a refresh. */
const VERSION = 'se-v9';
const CORE = VERSION + '-core';
const RUNTIME = VERSION + '-runtime';
const PRECACHE = [
  '/', '/index.html', '/sitemap.html', '/manifest.webmanifest',
  '/assest/css/tailwind.css', '/assest/css/fonts.css', '/assest/vendor/fonts/bebas-neue-latin-400-normal.woff2', '/assest/vendor/fonts/inter-latin-wght-normal.woff2', '/assest/vendor/fonts/jetbrains-mono-latin-wght-normal.woff2', '/assest/vendor/fonts/noto-sans-devanagari-devanagari-wght-normal.woff2', '/assest/vendor/fonts/barlow-condensed-latin-600-normal.woff2', '/assest/vendor/fonts/barlow-condensed-latin-700-normal.woff2', '/assest/vendor/fonts/barlow-condensed-latin-800-normal.woff2', '/assest/vendor/fa/css/all.min.css',
  '/assest/vendor/fa/webfonts/fa-solid-900.woff2', '/assest/vendor/fa/webfonts/fa-regular-400.woff2', '/assest/vendor/fa/webfonts/fa-brands-400.woff2',
  '/assest/image/logo.png', '/assest/image/forntview.jpeg', '/assest/image/icon-192.png'
];
const MAX_RUNTIME = 90;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CORE).then((c) => Promise.all(PRECACHE.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length > MAX_RUNTIME) await Promise.all(keys.slice(0, keys.length - MAX_RUNTIME).map((k) => cache.delete(k)));
}
function timeout(ms) { return new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)); }

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.headers.has('range') || /\.(mp4|webm|mov)$/i.test(url.pathname) || req.destination === 'video' || req.destination === 'audio') return;

  // Pages: network first, then the saved copy of the page (or the home page)
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await Promise.race([fetch(req), timeout(6000)]);
        if (res && res.ok && url.origin === location.origin) { const c = await caches.open(CORE); c.put(req, res.clone()); }
        return res;
      } catch (err) {
        const hit = await caches.match(req, { ignoreSearch: true });
        if (hit) return hit;
        if (url.pathname === '/' || url.pathname === '/index.html') { const home = await caches.match('/index.html'); if (home) return home; }
        const home = await caches.match('/index.html');
        return home || new Response('', { status: 503 });
      }
    })());
    return;
  }

  const sameOrigin = url.origin === location.origin;
  const isFontHost = /(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!sameOrigin && !isFontHost) return;

  // Versioned libraries: cache first. Everything else: stale-while-revalidate
  if (sameOrigin && url.pathname.startsWith('/assest/vendor/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) caches.open(CORE).then((c) => c.put(req, res.clone())); return res; })));
    return;
  }
  e.respondWith((async () => {
    const cache = await caches.open(RUNTIME);
    const hit = await cache.match(req);
    const net = fetch(req).then((res) => { if (res && (res.ok || res.type === 'opaque')) { cache.put(req, res.clone()).then(() => trim(cache)); } return res; }).catch(() => null);
    return hit || (await net) || (await caches.match(req)) || Response.error();
  })());
});
