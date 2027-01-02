/* CACHE and ASSETS are generated from this production build by Vite. */
const SHELL_PREFIX = 'orbit-watch-shell-';
const RUNTIME_PREFIX = 'orbit-watch-runtime-';
const RUNTIME_CACHE = CACHE.startsWith(SHELL_PREFIX)
  ? RUNTIME_PREFIX + CACHE.slice(SHELL_PREFIX.length)
  : `${RUNTIME_PREFIX}${CACHE}`;
const CORE = ['/index.html', ...ASSETS, '/data/fallback-omm.json', '/data/cities.json'];
const INSTALL_EXTRAS = [
  '/favicon.svg', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png',
  '/manifest.webmanifest', '/data/launch-sites.json',
  '/textures/earth-day-preview.webp', '/textures/earth-night-preview.webp',
];
const isRuntimeAsset = pathname =>
  (/^\/assets\/.*\.(js|css)$/.test(pathname) && !ASSETS.includes(pathname)) ||
  pathname.startsWith('/models/') ||
  (pathname.startsWith('/textures/') && !INSTALL_EXTRAS.includes(pathname));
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
    await Promise.all(INSTALL_EXTRAS.map(path => cache.add(path).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      const obsoleteShell = key !== CACHE && key.startsWith(SHELL_PREFIX);
      const obsoleteRuntime = key !== RUNTIME_CACHE && key.startsWith(RUNTIME_PREFIX);
      if (obsoleteShell || obsoleteRuntime || key === 'orbit-watch-model-atlas-v2') {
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

  const cacheName = isRuntimeAsset(url.pathname) ? RUNTIME_CACHE : CACHE;
  const cached = caches.match(request, { cacheName }).catch(() => undefined);
  // Refresh mutable resources in the background without delaying a cache miss.
  const network = cached.then(hit => hit && immutableInBuild(url.pathname) ? null : fetch(request));
  event.waitUntil(network.then(response => {
    if (!response?.ok || response.status === 206) return;
    const copy = response.clone();
    return caches.open(cacheName).then(cache => cache.put(request, copy));
  }).catch(() => {}));
  event.respondWith(cached.then(hit => hit || network));
});
