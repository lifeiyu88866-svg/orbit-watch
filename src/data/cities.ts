import type { City } from '../types';
import { haversineKm } from '../orbit/geo';

export interface CityIndex {
  cities: City[];
  exact: Map<string, number[]>;
  keys: string[];
  retrieved: string;
  url: string;
}

export interface LocalResolution {
  status: 'none' | 'unique' | 'ambiguous';
  chosen: City | null;
  options: City[];
}

export interface CityFile {
  retrieved?: string;
  url?: string;
  fields?: string[];
  cities: unknown[];
}

const WS_RE = /\s+/g;
const COMPACT_RE = /[\s'’.\-_,]/g;

export function normalizePlace(raw: string): string {
  return raw.trim().toLowerCase().replace(WS_RE, ' ');
}

function compactFromNormal(normal: string): string {
  return normal.replace(COMPACT_RE, '');
}

export function compactPlace(raw: string): string {
  return compactFromNormal(normalizePlace(raw));
}

function cityFromRow(row: unknown): City | null {
  if (!Array.isArray(row) || row.length < 10) return null;
  const [id, name, ascii, country, lat, lon, pop, tz, elev, aliases] = row;
  if (typeof name !== 'string' || typeof country !== 'string' || typeof tz !== 'string') return null;
  if (
    id === null || id === '' || typeof id === 'boolean' ||
    lat === null || lat === '' || typeof lat === 'boolean' ||
    lon === null || lon === '' || typeof lon === 'boolean'
  ) return null;
  const latN = Number(lat);
  const lonN = Number(lon);
  if (
    !Number.isFinite(Number(id)) ||
    !Number.isFinite(latN) || Math.abs(latN) > 90 ||
    !Number.isFinite(lonN) || Math.abs(lonN) > 180
  ) return null;
  return {
    id: Number(id),
    name,
    ascii: typeof ascii === 'string' && ascii ? ascii : name,
    country,
    lat: latN,
    lon: lonN,
    pop: Number(pop) || 0,
    tz,
    elev: Number(elev) || 0,
    aliases: Array.isArray(aliases) ? aliases.filter((item): item is string => typeof item === 'string') : [],
  };
}

export function citiesFromDocument(doc: CityFile): { cities: City[]; retrieved: string; url: string } {
  const cities: City[] = [];
  for (const row of Array.isArray(doc.cities) ? doc.cities : []) {
    const city = cityFromRow(row);
    if (city) cities.push(city);
  }
  return {
    cities,
    retrieved: doc.retrieved ?? '',
    url: doc.url ?? 'https://download.geonames.org/export/dump/cities15000.zip',
  };
}

export function buildCityIndex(cities: City[], meta?: { retrieved?: string; url?: string }): CityIndex {
  const exact = new Map<string, number[]>();
  const addKey = (key: string, index: number) => {
    if (!key) return;
    const list = exact.get(key);
    if (list) {
      if (!list.includes(index)) list.push(index);
    } else exact.set(key, [index]);
  };
  const add = (label: string, index: number) => {
    const normal = normalizePlace(label);
    if (!normal) return;
    addKey(normal, index);
    const compact = compactFromNormal(normal);
    if (compact !== normal) addKey(compact, index);
  };
  for (let index = 0; index < cities.length; index += 1) {
    const city = cities[index];
    add(city.name, index);
    if (city.ascii !== city.name) add(city.ascii, index);
    for (const alias of city.aliases) add(alias, index);
  }
  const keys = Array.from(exact.keys()).sort();
  return {
    cities,
    exact,
    keys,
    retrieved: meta?.retrieved ?? '',
    url: meta?.url ?? 'https://download.geonames.org/export/dump/cities15000.zip',
  };
}

function lowerBound(keys: string[], query: string): number {
  let lo = 0;
  let hi = keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (keys[mid] < query) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function suggestCities(index: CityIndex, query: string, limit = 8): City[] {
  const normal = normalizePlace(query);
  if (normal.length === 0) return [];
  const compact = compactFromNormal(normal);
  const forms = normal === compact ? [normal] : [normal, compact];
  const seen = new Set<number>();
  const scored: { city: City; score: number }[] = [];
  const push = (cityIndex: number, score: number) => {
    if (seen.has(cityIndex)) return;
    seen.add(cityIndex);
    scored.push({ city: index.cities[cityIndex], score });
  };
  for (const form of forms) {
    for (const cityIndex of index.exact.get(form) ?? []) {
      push(cityIndex, 1000 + Math.log10((index.cities[cityIndex].pop || 0) + 1));
    }
    const start = lowerBound(index.keys, form);
    for (let i = start; i < index.keys.length && index.keys[i].startsWith(form); i += 1) {
      for (const cityIndex of index.exact.get(index.keys[i]) ?? []) {
        push(cityIndex, 700 + Math.log10((index.cities[cityIndex].pop || 0) + 1));
        if (scored.length > 48) break;
      }
      if (scored.length > 48) break;
    }
  }
  scored.sort((a, b) => b.score - a.score || b.city.pop - a.city.pop);
  return scored.slice(0, limit).map((item) => item.city);
}

export function resolveLocal(index: CityIndex, query: string): LocalResolution {
  const normal = normalizePlace(query);
  const compact = compactFromNormal(normal);
  const ids = new Set<number>([...(index.exact.get(normal) ?? [])]);
  if (compact !== normal) {
    for (const id of index.exact.get(compact) ?? []) ids.add(id);
  }
  const matches = [...ids].map((id) => index.cities[id]).sort((a, b) => b.pop - a.pop);
  if (matches.length === 0) return { status: 'none', chosen: null, options: [] };
  if (matches.length === 1) return { status: 'unique', chosen: matches[0], options: matches };
  const top = matches[0];
  const rivals = matches.filter((city) => city.pop >= top.pop * 0.1);
  if (rivals.length <= 1) return { status: 'unique', chosen: top, options: matches.slice(0, 6) };
  return { status: 'ambiguous', chosen: null, options: rivals.slice(0, 8) };
}

export function nearestCity(
  index: CityIndex,
  lat: number,
  lon: number,
  maxKm: number,
): { city: City; km: number } | null {
  let best: City | null = null;
  let bestKm = maxKm;
  for (const city of index.cities) {
    const km = haversineKm(lat, lon, city.lat, city.lon);
    if (km < bestKm) {
      bestKm = km;
      best = city;
    }
  }
  return best ? { city: best, km: bestKm } : null;
}

export async function loadCityIndex(url = '/data/cities.json'): Promise<CityIndex> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`City catalog HTTP ${response.status}`);
  const doc = (await response.json()) as CityFile;
  const parsed = citiesFromDocument(doc);
  return buildCityIndex(parsed.cities, { retrieved: parsed.retrieved, url: parsed.url });
}

interface CitiesWorkerReply {
  id: number;
  ok: boolean;
  index?: CityIndex;
  error?: string;
}

function buildCityIndexViaWorker(url: string): Promise<CityIndex> {
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./cities.worker.ts', import.meta.url), { type: 'module' });
    } catch (error) {
      reject(error);
      return;
    }
    let settled = false;
    const finish = (cb: () => void) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      cb();
    };
    worker.onmessage = (event: MessageEvent<CitiesWorkerReply>) => {
      const data = event.data;
      if (data?.ok && data.index) finish(() => resolve(data.index!));
      else finish(() => reject(new Error(data?.error || 'city worker failed')));
    };
    worker.onerror = (event) => {
      finish(() => reject(event.error instanceof Error ? event.error : new Error(event.message || 'city worker error')));
    };
    try {
      worker.postMessage({ id: 1, url });
    } catch (error) {
      finish(() => reject(error));
    }
  });
}

export async function loadCityIndexInWorker(url = '/data/cities.json'): Promise<CityIndex> {
  if (typeof Worker !== 'undefined') {
    try {
      return await buildCityIndexViaWorker(url);
    } catch {
      // Fall back to main-thread parsing if Worker creation or execution fails.
    }
  }
  return loadCityIndex(url);
}

export interface CityLoaderHooks {
  onReady?: (index: CityIndex) => void;
  onError?: (error: unknown) => void;
}

export function createCityLoader(
  load: () => Promise<CityIndex> = () => loadCityIndexInWorker(),
  hooks: CityLoaderHooks = {},
): { ensure: () => Promise<CityIndex | null>; current: () => CityIndex | null } {
  let resolved: CityIndex | null = null;
  let pending: Promise<CityIndex | null> | null = null;
  const ensure = (): Promise<CityIndex | null> => {
    if (resolved) return Promise.resolve(resolved);
    if (!pending) {
      pending = load()
        .then((index) => {
          resolved = index;
          hooks.onReady?.(index);
          return index;
        })
        .catch((error: unknown) => {
          pending = null;
          hooks.onError?.(error);
          return null;
        });
    }
    return pending;
  };
  return { ensure, current: () => resolved };
}
