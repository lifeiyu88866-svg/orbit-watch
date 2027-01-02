import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const SW_SOURCE = fs.readFileSync(path.resolve(process.cwd(), 'src/sw.js'), 'utf8');
const CACHE_NAME = 'orbit-watch-shell-test';
const RUNTIME_CACHE_NAME = 'orbit-watch-runtime-test';
const ORIGIN = 'https://orbit-watch.example';

function createResponse(body: string, init: { status?: number; ok?: boolean } = {}) {
  const status = init.status ?? 200;
  const ok = init.ok ?? (status >= 200 && status < 300);
  return {
    body,
    status,
    ok,
    clone() {
      return createResponse(body, { status, ok });
    },
  };
}

function loadSw(options: {
  assets?: string[];
  initialCaches?: Record<string, Record<string, ReturnType<typeof createResponse>>>;
  fetchImpl?: (req: { url: string }) => Promise<ReturnType<typeof createResponse>>;
} = {}) {
  const store = new Map<string, Map<string, ReturnType<typeof createResponse>>>();
  for (const [name, entries] of Object.entries(options.initialCaches ?? {})) {
    store.set(name, new Map(Object.entries(entries)));
  }

  const keyOf = (req: string | { url: string }) => {
    const raw = typeof req === 'string' ? req : req.url;
    return new URL(raw, ORIGIN).pathname + new URL(raw, ORIGIN).search;
  };

  const putMock = vi.fn(async (_name: string, _req: string | { url: string }, _res: ReturnType<typeof createResponse>) => {});
  const addMock = vi.fn(async (_name: string, _req: string | { url: string }) => {});
  const addAllMock = vi.fn(async (_name: string, _reqs: string[]) => {});
  const makeBucketOps = (name: string) => ({
    put: async (req: string | { url: string }, res: ReturnType<typeof createResponse>) => {
      await putMock(name, req, res);
      if (!store.has(name)) store.set(name, new Map());
      store.get(name)!.set(keyOf(req), res);
    },
    add: async (req: string | { url: string }) => {
      await addMock(name, req);
      if (!store.has(name)) store.set(name, new Map());
      store.get(name)!.set(keyOf(req), createResponse('added', { status: 200 }));
    },
    addAll: async (reqs: string[]) => {
      await addAllMock(name, reqs);
      if (!store.has(name)) store.set(name, new Map());
      for (const req of reqs) {
        store.get(name)!.set(keyOf(req), createResponse('precached', { status: 200 }));
      }
    },
  });
  const cacheOps = { put: putMock, add: addMock, addAll: addAllMock };

  const caches = {
    open: vi.fn(async (name: string) => makeBucketOps(name)),
    keys: vi.fn(async () => [...store.keys()]),
    delete: vi.fn(async (name: string) => store.delete(name)),
    match: vi.fn(async (req: string | { url: string }, opts?: { cacheName?: string }) => {
      const target = opts?.cacheName ? store.get(opts.cacheName) : undefined;
      return target?.get(keyOf(req));
    }),
  };

  const handlers = new Map<string, (event: unknown) => void>();
  const fetchMock = vi.fn(
    options.fetchImpl ?? (async () => createResponse('network-ok', { status: 200 })),
  );

  const self = {
    location: { origin: ORIGIN },
    skipWaiting: vi.fn(async () => {}),
    clients: { claim: vi.fn(async () => {}) },
    addEventListener(type: string, fn: (event: unknown) => void) {
      handlers.set(type, fn);
    },
  };

  const context = vm.createContext({
    CACHE: CACHE_NAME,
    ASSETS: options.assets ?? ['/assets/index-abc.js'],
    URL,
    Response: { error: () => ({ status: 0, ok: false, body: 'network-error' }) },
    caches,
    fetch: fetchMock,
    self,
    Promise,
  });

  vm.runInContext(SW_SOURCE, context, { filename: 'src/sw.js' });

  function dispatchFetch(
    urlPath: string,
    init: { method?: string; mode?: string; headers?: Record<string, string> } = {},
  ) {
    const headerMap = new Map(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    const request = {
      url: urlPath.startsWith('http') ? urlPath : `${ORIGIN}${urlPath}`,
      method: init.method ?? 'GET',
      mode: init.mode ?? 'cors',
      headers: { has: (name: string) => headerMap.has(name.toLowerCase()) },
    };
    const waits: Promise<unknown>[] = [];
    let responsePromise: Promise<unknown> | undefined;
    handlers.get('fetch')!({
      request,
      waitUntil: (p: Promise<unknown>) => { waits.push(p); },
      respondWith: (p: Promise<unknown>) => { responsePromise = p; },
    });
    return {
      handled: responsePromise !== undefined,
      responsePromise,
      waits,
    };
  }

  function dispatchInstall() {
    const waits: Promise<unknown>[] = [];
    handlers.get('install')!({
      waitUntil: (p: Promise<unknown>) => { waits.push(p); },
    });
    return Promise.all(waits);
  }

  function dispatchActivate() {
    const waits: Promise<unknown>[] = [];
    handlers.get('activate')!({
      waitUntil: (p: Promise<unknown>) => { waits.push(p); },
    });
    return Promise.all(waits);
  }

  return { store, caches, cacheOps, fetchMock, dispatchFetch, dispatchInstall, dispatchActivate };
}

describe('service worker caching policy', () => {
  it('skips non-GET, cross-origin, API, Range, and mp4 requests', () => {
    const sw = loadSw();
    expect(sw.dispatchFetch('/data/cities.json', { method: 'POST' }).handled).toBe(false);
    expect(sw.dispatchFetch('https://other.example/assets/a.js').handled).toBe(false);
    expect(sw.dispatchFetch('/api/celestrak?GROUP=stations').handled).toBe(false);
    expect(sw.dispatchFetch('/models/iss.glb', { headers: { Range: 'bytes=0-100' } }).handled).toBe(false);
    expect(sw.dispatchFetch('/video/demo.mp4').handled).toBe(false);
    expect(sw.fetchMock).not.toHaveBeenCalled();
  });

  it('skips temporary /assets/*.js?retry= requests without reading or polluting cache', async () => {
    const cachedAsset = createResponse('cached-shell-client');
    const sw = loadSw({
      assets: ['/assets/shell-client-abc.js'],
      initialCaches: {
        [CACHE_NAME]: {
          '/assets/shell-client-abc.js': cachedAsset,
        },
      },
      fetchImpl: async () => createResponse('fresh-retry', { status: 200 }),
    });

    expect(sw.dispatchFetch('/assets/shell-client-abc.js?retry=1').handled).toBe(false);
    expect(sw.dispatchFetch('/assets/lunar-system-xyz.js?v=1&retry=2').handled).toBe(false);
    expect(sw.fetchMock).not.toHaveBeenCalled();
    expect(sw.cacheOps.put).not.toHaveBeenCalled();
    expect([...sw.store.get(CACHE_NAME)!.keys()]).toEqual(['/assets/shell-client-abc.js']);

    // Bare asset still hits immutable cache cleanly.
    const bare = sw.dispatchFetch('/assets/shell-client-abc.js');
    expect(bare.handled).toBe(true);
    expect(await bare.responsePromise).toBe(cachedAsset);

    // Non-/assets/*.js query params remain under normal SW handling.
    const dataRetry = sw.dispatchFetch('/data/fallback-omm.json?retry=1');
    expect(dataRetry.handled).toBe(true);
    await dataRetry.responsePromise;
    await Promise.all(dataRetry.waits);
    expect(sw.fetchMock).toHaveBeenCalledTimes(1);
  });

  it('skips background refetch on cache hits for immutable versioned assets', async () => {
    const cachedAsset = createResponse('cached-js');
    const cachedGlb = createResponse('cached-glb');
    const cachedTex = createResponse('cached-tex');
    const cachedCities = createResponse('cached-cities');
    const sw = loadSw({
      assets: ['/assets/index-abc.js'],
      initialCaches: {
        [CACHE_NAME]: {
          '/assets/index-abc.js': cachedAsset,
          '/data/cities.json': cachedCities,
        },
        [RUNTIME_CACHE_NAME]: {
          '/models/iss.glb?v=2': cachedGlb,
          '/textures/earth-day.jpg': cachedTex,
        },
      },
    });

    for (const url of [
      '/assets/index-abc.js',
      '/data/cities.json',
    ]) {
      const event = sw.dispatchFetch(url);
      expect(event.handled).toBe(true);
      const res = await event.responsePromise;
      await Promise.all(event.waits);
      expect(res).toBe(sw.store.get(CACHE_NAME)!.get(url));
    }
    for (const url of ['/models/iss.glb?v=2', '/textures/earth-day.jpg']) {
      const event = sw.dispatchFetch(url);
      expect(event.handled).toBe(true);
      const res = await event.responsePromise;
      await Promise.all(event.waits);
      expect(res).toBe(sw.store.get(RUNTIME_CACHE_NAME)!.get(url));
    }
    expect(sw.fetchMock).not.toHaveBeenCalled();
    expect(sw.cacheOps.put).not.toHaveBeenCalled();
  });

  it('runtime-caches non-precached hashed locale chunks and serves repeat hits without refetch', async () => {
    const localeChunk = createResponse('export default {};', { status: 200 });
    const sw = loadSw({
      assets: ['/assets/index-abc.js'],
      fetchImpl: async () => localeChunk,
    });

    const first = sw.dispatchFetch('/assets/ja-123abc.js');
    expect(first.handled).toBe(true);
    expect(await first.responsePromise).toBe(localeChunk);
    await Promise.all(first.waits);
    expect(sw.fetchMock).toHaveBeenCalledTimes(1);
    expect(sw.store.get(RUNTIME_CACHE_NAME)?.has('/assets/ja-123abc.js')).toBe(true);
    expect(sw.store.get(CACHE_NAME)?.has('/assets/ja-123abc.js') ?? false).toBe(false);

    // Repeat visit skips background revalidation just like precached assets.
    const second = sw.dispatchFetch('/assets/ja-123abc.js');
    expect(second.handled).toBe(true);
    expect(await second.responsePromise).toMatchObject({ body: 'export default {};', status: 200 });
    await Promise.all(second.waits);
    expect(sw.fetchMock).toHaveBeenCalledTimes(1);
  });

  it('excludes conditional 3D assets from precache in vite.config.ts while runtime-caching them on first use', async () => {
    const viteSrc = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf8');
    expect(viteSrc).toContain('SMAAPass|GLTFLoader|meshopt_decoder\\.module|model-viewer');
    expect(viteSrc).not.toContain('field-guide|');
    expect(viteSrc).not.toContain('offline-card-image|');
    expect(viteSrc).not.toContain('solar-observation|');

    const sw = loadSw({
      assets: ['/assets/index-abc.js', '/assets/field-guide-abc.js', '/assets/offline-card-image-abc.js', '/assets/solar-observation-abc.js'],
      fetchImpl: async () => createResponse('export const ok = 1;', { status: 200 }),
    });
    for (const asset of [
      '/assets/SMAAPass-abc.js',
      '/assets/GLTFLoader-abc.js',
      '/assets/meshopt_decoder.module-abc.js',
      '/assets/model-viewer-abc.js',
    ]) {
      const first = sw.dispatchFetch(asset);
      await first.responsePromise;
      await Promise.all(first.waits);
      expect(sw.store.get(RUNTIME_CACHE_NAME)?.has(asset), `${asset} in runtime bucket`).toBe(true);
      expect(sw.store.get(CACHE_NAME)?.has(asset) ?? false, `${asset} kept out of shell bucket`).toBe(false);
    }
    expect(sw.fetchMock).toHaveBeenCalledTimes(4);
    // Repeat offline hits serve from immutable cache with zero network traffic.
    for (const asset of [
      '/assets/SMAAPass-abc.js',
      '/assets/GLTFLoader-abc.js',
      '/assets/meshopt_decoder.module-abc.js',
      '/assets/model-viewer-abc.js',
    ]) {
      const repeat = sw.dispatchFetch(asset);
      await repeat.responsePromise;
      await Promise.all(repeat.waits);
    }
    expect(sw.fetchMock).toHaveBeenCalledTimes(4);
  });

  it('keeps install-time shell bucket separate from runtime textures, models, and preview extras', async () => {
    const sw = loadSw({
      assets: ['/assets/index-abc.js'],
      fetchImpl: async () => createResponse('asset-bytes', { status: 200 }),
    });
    await sw.dispatchInstall();
    expect(sw.store.get(CACHE_NAME)?.has('/assets/index-abc.js')).toBe(true);
    expect(sw.store.get(CACHE_NAME)?.has('/textures/earth-day-preview.webp')).toBe(true);
    expect(sw.store.has(RUNTIME_CACHE_NAME)).toBe(false);

    const previewHit = sw.dispatchFetch('/textures/earth-day-preview.webp');
    await previewHit.responsePromise;
    await Promise.all(previewHit.waits);
    expect(sw.fetchMock).not.toHaveBeenCalled();

    for (const url of ['/textures/earth-day.jpg', '/models/iss.glb?v=2']) {
      const ev = sw.dispatchFetch(url);
      await ev.responsePromise;
      await Promise.all(ev.waits);
      expect(sw.store.get(RUNTIME_CACHE_NAME)?.has(url), `${url} in runtime bucket`).toBe(true);
      expect(sw.store.get(CACHE_NAME)?.has(url) ?? false, `${url} excluded from shell bucket`).toBe(false);
    }
  });

  it('returns cached mutable data immediately and refreshes it in the background', async () => {
    const stale = createResponse('old-omm');
    const fresh = createResponse('new-omm');
    const sw = loadSw({
      initialCaches: { [CACHE_NAME]: { '/data/fallback-omm.json': stale } },
      fetchImpl: async () => fresh,
    });

    const event = sw.dispatchFetch('/data/fallback-omm.json');
    expect(await event.responsePromise).toBe(stale);
    await Promise.all(event.waits);
    expect(sw.fetchMock).toHaveBeenCalledTimes(1);
    expect(sw.cacheOps.put).toHaveBeenCalledTimes(1);
    expect(sw.store.get(CACHE_NAME)!.get('/data/fallback-omm.json')?.body).toBe('new-omm');
  });

  it('caches 200 cache misses but skips 206 and non-ok responses', async () => {
    const sw = loadSw({
      fetchImpl: async (req) => {
        if (req.url.endsWith('/ok.json')) return createResponse('ok', { status: 200 });
        if (req.url.endsWith('/partial.bin')) return createResponse('part', { status: 206, ok: true });
        return createResponse('missing', { status: 404, ok: false });
      },
    });

    for (const url of ['/ok.json', '/partial.bin', '/miss.json']) {
      const event = sw.dispatchFetch(url);
      await event.responsePromise;
      await Promise.all(event.waits);
    }
    expect(sw.store.get(CACHE_NAME)?.has('/ok.json')).toBe(true);
    expect(sw.store.get(CACHE_NAME)?.has('/partial.bin')).toBe(false);
    expect(sw.store.get(CACHE_NAME)?.has('/miss.json')).toBe(false);
  });

  it('falls back to cached index.html for navigation network errors and 5xx only', async () => {
    const shell = createResponse('cached-shell');
    const sw = loadSw({
      initialCaches: { [CACHE_NAME]: { '/index.html': shell } },
      fetchImpl: async (req) => {
        if (req.url.includes('502')) return createResponse('bad-gw', { status: 502, ok: false });
        if (req.url.includes('404')) return createResponse('not-found', { status: 404, ok: false });
        throw new Error('offline');
      },
    });

    expect(await sw.dispatchFetch('/', { mode: 'navigate' }).responsePromise).toBe(shell);
    expect(await sw.dispatchFetch('/index.html?x=502', { mode: 'navigate' }).responsePromise).toBe(shell);
    const notFound = await sw.dispatchFetch('/index.html?x=404', { mode: 'navigate' }).responsePromise as { status: number };
    expect(notFound.status).toBe(404);
    expect(sw.dispatchFetch('/other-route', { mode: 'navigate' }).handled).toBe(false);
  });

  it('deletes only obsolete orbit-watch caches on activate', async () => {
    const sw = loadSw({
      initialCaches: {
        [CACHE_NAME]: {},
        [RUNTIME_CACHE_NAME]: {},
        'orbit-watch-shell-old': {},
        'orbit-watch-runtime-old': {},
        'orbit-watch-model-atlas-v2': {},
        'unrelated-cache': {},
      },
    });
    await sw.dispatchActivate();
    expect(sw.store.has(CACHE_NAME)).toBe(true);
    expect(sw.store.has(RUNTIME_CACHE_NAME)).toBe(true);
    expect(sw.store.has('unrelated-cache')).toBe(true);
    expect(sw.store.has('orbit-watch-shell-old')).toBe(false);
    expect(sw.store.has('orbit-watch-runtime-old')).toBe(false);
    expect(sw.store.has('orbit-watch-model-atlas-v2')).toBe(false);
  });
});
