/* CACHE and ASSETS are generated from this production build by Vite. */
const CORE = ['/index.html', ...ASSETS, '/data/fallback-omm.json', '/data/cities.json'];
const immutableInBuild = pathname =>
  ASSETS.includes(pathname) ||
  /^\/assets\/.*\.(js|css)$/.test(pathname) ||
  pathname.startsWith('/models/') ||
  pathname.startsWith('/textures/') ||
  pathname === '/data/cities.json';

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // The page's first requests predate worker control. Install a complete shell
    // atomically, even if the user never makes a second online visit.
    await cache.addAll(CORE);
    await Promise.all(['/favicon.svg', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png',
      '/manifest.webmanifest', '/data/launch-sites.json',
      '/textures/earth-day-preview.webp', '/textures/earth-night-preview.webp']
      .map(path => cache.add(path).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key !== CACHE && (key.startsWith('orbit-watch-shell-') || key === 'orbit-watch-model-atlas-v2')) {
        await caches.delete(key);
      }
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  const isRetryAsset =
    url.pathname.startsWith('/assets/') &&
    url.pathname.endsWith('.js') &&
    url.searchParams.has('retry');
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      url.pathname.startsWith('/api/') || request.headers.has('Range') ||
      url.pathname.endsWith('.mp4') || isRetryAsset) return;

  if (request.mode === 'navigate') {
    if (!['/', '/index.html'].includes(url.pathname)) return;
    // Only a successful install replaces the offline HTML and its matching chunks.
    event.respondWith((async () => {
      const response = await fetch(request).catch(() => null);
      if (response && response.status < 500) return response;
      return await caches.match('/index.html', { cacheName: CACHE }) || response || Response.error();
    })());
    return;
  }

  const cached = caches.match(request, { cacheName: CACHE }).catch(() => undefined);
  // Refresh mutable resources in the background without delaying a cache miss.
  const network = cached.then(hit => hit && immutableInBuild(url.pathname) ? null : fetch(request));
  event.waitUntil(network.then(response => {
    if (!response?.ok || response.status === 206) return;
    const copy = response.clone();
    return caches.open(CACHE).then(cache => cache.put(request, copy));
  }).catch(() => {}));
  event.respondWith(cached.then(hit => hit || network));
});
