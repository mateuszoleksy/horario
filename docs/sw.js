// Service worker: makes Horario installable and lets it open offline.
// Own files: network first (so a new release shows up as soon as you are online), cache as the offline fallback.
// Pinned CDN libraries and fonts: cache first (their URLs never change content).
// Anything else (site icons of links, YouTube thumbnails) is left alone and never stored.
const CACHE = 'horario';
const CDN = ['https://cdn.jsdelivr.net', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

self.addEventListener('install', (e) => {
  // take every file index.html refers to (styles, scripts, the module import map) – no list to keep in sync
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const res = await fetch('./', { cache: 'no-cache' });
    const html = await res.clone().text();
    await cache.put('./', res);
    const urls = new Set(['manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png']);
    for (const [, u] of html.matchAll(/(?:href|src)="([^"#]+)"/g)) if (!u.startsWith('data:')) urls.add(u);
    for (const [, u] of html.matchAll(/"\.\/js\/[\w-]+\.js"\s*:\s*"([^"]+)"/g)) urls.add(u);
    await Promise.allSettled([...urls].map((u) => cache.add(new Request(u, { cache: 'no-cache' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req.mode === 'navigate' ? './' : req, res.clone()); // the page itself is stored once, without ?share_… params
    return res;
  } catch {
    return (await cache.match(req.mode === 'navigate' ? './' : req)) || (await cache.match(req, { ignoreSearch: true })) || Response.error();
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) e.respondWith(networkFirst(req));
  else if (CDN.includes(url.origin)) e.respondWith(cacheFirst(req));
});
