import { afterEach, describe, expect, it, vi } from 'vitest';
import { citiesFromDocument, createCityLoader, loadCityIndexInWorker, resolveLocal, suggestCities } from '../src/data/cities';
import { searchNominatim } from '../src/data/celestrak';
import { shouldLoadSpacecraftModel } from '../src/scene/earth';
import { formatInstant } from '../src/ui/format';
import { loadCityIndex } from './helpers';

const index = loadCityIndex();

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GeoNames city resolution', () => {
  it('resolves 北京, 上海, and 新加坡 to the published records', () => {
    const beijing = resolveLocal(index, '北京');
    expect(beijing.status).toBe('unique');
    expect(beijing.chosen?.id).toBe(1816670);
    expect(beijing.chosen?.name).toBe('Beijing');
    expect(beijing.chosen?.lat).toBeCloseTo(39.9075, 4);
    expect(beijing.chosen?.lon).toBeCloseTo(116.39723, 4);
    expect(beijing.chosen?.tz).toBe('Asia/Shanghai');
    expect(beijing.chosen?.country).toBe('CN');

    const shanghai = resolveLocal(index, '上海');
    expect(shanghai.chosen?.id).toBe(1796236);
    expect(shanghai.chosen?.lat).toBeCloseTo(31.22222, 4);
    expect(shanghai.chosen?.lon).toBeCloseTo(121.45806, 4);

    const singapore = resolveLocal(index, '新加坡');
    expect(singapore.status).toBe('unique');
    expect(singapore.chosen?.id).toBe(1880252);
    expect(singapore.chosen?.lat).toBeCloseTo(1.28967, 4);
    expect(singapore.chosen?.lon).toBeCloseTo(103.85007, 4);
    expect(singapore.chosen?.tz).toBe('Asia/Singapore');
  });

  it('accepts the English names from the same records', () => {
    expect(resolveLocal(index, 'Beijing').chosen?.id).toBe(1816670);
    expect(resolveLocal(index, 'Singapore').chosen?.id).toBe(1880252);
  });

  it('does not invent a coordinate for an unknown place', () => {
    const miss = resolveLocal(index, 'NotARealPlaceXYZ123');
    expect(miss.status).toBe('none');
    expect(miss.chosen).toBeNull();
  });

  it('formats Beijing local time eight hours ahead of UTC', () => {
    const formatted = formatInstant(Date.parse('2026-12-12T00:00:00Z'), 'Asia/Shanghai');
    expect(formatted.utc.startsWith('2026-12-12 00:00:00')).toBe(true);
    expect(formatted.local?.startsWith('2026-12-12 08:00:00')).toBe(true);
  });

  it('suggests unique matches for exact, prefix, compact, and CJK queries', () => {
    const byPrefix = suggestCities(index, 'beij', 5);
    expect(byPrefix.some((city) => city.id === 1816670)).toBe(true);
    expect(new Set(byPrefix.map((city) => city.id)).size).toBe(byPrefix.length);

    const byCompact = suggestCities(index, 'NewYork', 5);
    expect(byCompact.some((city) => city.name === 'New York City' || city.name === 'New York')).toBe(true);

    const byCjk = suggestCities(index, '新加', 5);
    expect(byCjk[0]?.id).toBe(1880252);

    expect(suggestCities(index, '   ')).toEqual([]);
  });

  it('preserves CityIndex lookups across structuredClone (Web Worker transfer)', () => {
    const cloned = structuredClone(index);
    expect(resolveLocal(cloned, '北京').chosen?.id).toBe(1816670);
    expect(suggestCities(cloned, 'singap', 3)[0]?.id).toBe(1880252);
  });

  it('memoizes concurrent loads, retries after failure, and caches success in createCityLoader', async () => {
    let attempts = 0;
    let onReadyCount = 0;
    let onErrorCount = 0;
    const loader = createCityLoader(
      async () => {
        attempts += 1;
        await Promise.resolve();
        if (attempts === 1) throw new Error('network down');
        return index;
      },
      {
        onReady: () => { onReadyCount += 1; },
        onError: () => { onErrorCount += 1; },
      },
    );
    const [a, b] = await Promise.all([loader.ensure(), loader.ensure()]);
    expect(a).toBeNull();
    expect(b).toBeNull();
    expect(attempts).toBe(1);
    expect(onErrorCount).toBe(1);

    const retried = await loader.ensure();
    expect(retried).toBe(index);
    expect(loader.current()).toBe(index);
    expect(attempts).toBe(2);
    expect(onReadyCount).toBe(1);

    expect(await loader.ensure()).toBe(index);
    expect(attempts).toBe(2);
  });

  it('memoizes concurrent successful loads so load and onReady run once', async () => {
    let attempts = 0;
    let onReadyCount = 0;
    const loader = createCityLoader(
      async () => {
        attempts += 1;
        await Promise.resolve();
        return index;
      },
      { onReady: () => { onReadyCount += 1; } },
    );
    const [a, b, c] = await Promise.all([loader.ensure(), loader.ensure(), loader.ensure()]);
    expect(a).toBe(index);
    expect(b).toBe(index);
    expect(c).toBe(index);
    expect(attempts).toBe(1);
    expect(onReadyCount).toBe(1);
  });

  it('falls back to main-thread fetch when Worker is unavailable or errors', async () => {
    const fakeDoc = {
      retrieved: '2026-01-01',
      cities: [[1816670, 'Beijing', 'Beijing', 'CN', 39.9075, 116.39723, 18960744, 'Asia/Shanghai', 43, ['北京']]],
    };
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => fakeDoc })));
    vi.stubGlobal('Worker', undefined);
    const noWorker = await loadCityIndexInWorker('/data/cities.json');
    expect(resolveLocal(noWorker, '北京').chosen?.id).toBe(1816670);

    class BrokenWorker {
      onmessage: ((e: MessageEvent) => void) | null = null;
      onerror: ((e: ErrorEvent) => void) | null = null;
      postMessage() {
        queueMicrotask(() => this.onerror?.({ message: 'boom' } as ErrorEvent));
      }
      terminate() {}
    }
    vi.stubGlobal('Worker', BrokenWorker);
    const fallback = await loadCityIndexInWorker('/data/cities.json');
    expect(resolveLocal(fallback, 'Beijing').chosen?.id).toBe(1816670);

    let terminated = 0;
    class ReplyErrorWorker {
      onmessage: ((e: MessageEvent) => void) | null = null;
      onerror: ((e: ErrorEvent) => void) | null = null;
      postMessage() {
        queueMicrotask(() => this.onmessage?.({ data: { id: 1, ok: false, error: 'parse failed' } } as MessageEvent));
      }
      terminate() { terminated += 1; }
    }
    vi.stubGlobal('Worker', ReplyErrorWorker);
    const replyFallback = await loadCityIndexInWorker('/data/cities.json');
    expect(resolveLocal(replyFallback, '北京').chosen?.id).toBe(1816670);
    expect(terminated).toBe(1);

    class PostThrowWorker {
      postMessage() { throw new Error('post failed'); }
      terminate() { terminated += 1; }
    }
    vi.stubGlobal('Worker', PostThrowWorker);
    const postFallback = await loadCityIndexInWorker('/data/cities.json');
    expect(resolveLocal(postFallback, 'Beijing').chosen?.id).toBe(1816670);
    expect(terminated).toBe(2);

    class CtorThrowWorker {
      constructor() { throw new Error('ctor blocked'); }
    }
    vi.stubGlobal('Worker', CtorThrowWorker);
    const ctorFallback = await loadCityIndexInWorker('/data/cities.json');
    expect(resolveLocal(ctorFallback, '北京').chosen?.id).toBe(1816670);

    vi.stubGlobal('Worker', undefined);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503, json: async () => fakeDoc })));
    await expect(loadCityIndexInWorker('/data/cities.json')).rejects.toThrow('City catalog HTTP 503');
  });

  it('gates spacecraft model preloading until idle ready or highQuality', () => {
    expect(shouldLoadSpacecraftModel(false, false)).toBe(false);
    expect(shouldLoadSpacecraftModel(true, false)).toBe(true);
    expect(shouldLoadSpacecraftModel(false, true)).toBe(true);
    expect(shouldLoadSpacecraftModel(true, true)).toBe(true);
  });

  it('rejects null/empty/boolean IDs and out-of-range coordinates in city and Nominatim parsing', async () => {
    const parsed = citiesFromDocument({
      cities: [
        [1, 'Valid', 'Valid', 'US', 90, -180, 1000, 'UTC', 0, []],
        [null, 'NullId', 'NullId', 'US', 0, 0, 0, 'UTC', 0, []],
        ['', 'EmptyId', 'EmptyId', 'US', 0, 0, 0, 'UTC', 0, []],
        [2, 'BadLat', 'BadLat', 'US', 91, 0, 0, 'UTC', 0, []],
        [3, 'NullLon', 'NullLon', 'US', 10, null, 0, 'UTC', 0, []],
      ],
    });
    expect(parsed.cities.map((c) => c.id)).toEqual([1]);
    expect(citiesFromDocument({ cities: null as unknown as unknown[] }).cities).toEqual([]);

    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => [
        { display_name: 'OK', lat: '1.29', lon: '103.85', osm_id: 10 },
        { display_name: 'NullLat', lat: null, lon: '10', osm_id: 11 },
        { display_name: 'EmptyLon', lat: '10', lon: '', osm_id: 12 },
        { display_name: 'OutLat', lat: '95', lon: '10', osm_id: 13 },
        { display_name: 'OutLon', lat: '10', lon: '185', osm_id: 14 },
      ],
    })));
    const places = await searchNominatim('singapore');
    expect(places.map((p) => p.label)).toEqual(['OK']);
  });
});
