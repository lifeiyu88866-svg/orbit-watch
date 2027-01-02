import type { Omm } from '../types';
import { classifyFailure, retryAsync, type GroupLoadStatus } from './retry';

export const CELESTRAK_GP = 'https://celestrak.org/NORAD/elements/gp.php';

export const DEFAULT_GROUPS = [
  'stations',
  'visual',
  'weather',
  'amateur',
  'science',
  'gps-ops',
  'galileo',
  'beidou',
  'glo-ops',
  'goes',
  'resource',
  'sarsat',
] as const;

export const EXTRA_GROUPS = [
  'starlink',
  'oneweb',
  'geo',
  'iridium-NEXT',
  'planet',
  'cubesat',
  'active',
  'satnogs',
] as const;

const GROUP_CACHE = 'orbit-watch-groups';

export async function rememberGroup(group: string, list: Omm[], retrieved: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(GROUP_CACHE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('groups');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('groups', 'readwrite');
      tx.objectStore('groups').put({ retrieved, list }, group);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  }).catch(() => undefined);
}

export async function recallGroup(group: string): Promise<{ retrieved: string; list: Omm[] } | null> {
  if (typeof indexedDB === 'undefined') return null;
  return new Promise((resolve) => {
    const request = indexedDB.open(GROUP_CACHE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('groups');
    request.onerror = () => resolve(null);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('groups', 'readonly');
      const get = tx.objectStore('groups').get(group);
      get.onsuccess = () => {
        const value = get.result as { retrieved?: string; list?: Omm[] } | undefined;
        resolve(value?.list?.length ? { retrieved: value.retrieved ?? '', list: value.list } : null);
      };
      get.onerror = () => resolve(null);
    };
  });
}

async function getJson(url: string, timeoutMs = 60000): Promise<Omm[]> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    const unchanged = /has not updated/i.test(body);
    throw Object.assign(new Error(unchanged ? `HTTP ${response.status}: CelesTrak says this group has not updated since the last download.` : `HTTP ${response.status}`), {
      status: response.status,
      body,
      retryable: !unchanged,
    });
  }
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('json') && !contentType.includes('text')) throw new Error('Response was not JSON');
  const data: unknown = JSON.parse(await response.text());
  if (!Array.isArray(data)) throw new Error('CelesTrak did not return a list');
  return data as Omm[];
}

export function groupUrl(group: string): string {
  return `${CELESTRAK_GP}?GROUP=${encodeURIComponent(group)}&FORMAT=JSON`;
}

export function catnrUrl(noradId: number): string {
  return `${CELESTRAK_GP}?CATNR=${noradId}&FORMAT=JSON`;
}

export function nameUrl(name: string): string {
  return `${CELESTRAK_GP}?NAME=${encodeURIComponent(name)}&FORMAT=JSON`;
}

export function fetchGroup(group: string): Promise<Omm[]> {
  return getJson(groupUrl(group));
}

export async function fetchGroupResilient(
  group: string,
  options: {
    tries?: number;
    baseMs?: number;
    sleep?: (ms: number) => Promise<void>;
    isOnline?: () => boolean;
    waitUntilOnline?: () => Promise<void>;
    fetchImpl?: (url: string, timeoutMs: number) => Promise<Omm[]>;
    readCache?: () => Promise<{ retrieved: string; list: Omm[] } | null>;
    writeCache?: (list: Omm[], retrieved: string) => Promise<void>;
    onStatus?: (status: GroupLoadStatus) => void;
  } = {},
): Promise<{ list: Omm[]; origin: 'live' | 'cached'; retrieved: string }> {
  const tries = options.tries ?? 4;
  const readCache = options.readCache ?? (() => recallGroup(group));
  const writeCache = options.writeCache ?? ((list: Omm[], retrieved: string) => rememberGroup(group, list, retrieved));
  try {
    const list = await retryAsync(
    async () => {
      try {
        const load = options.fetchImpl ?? ((url: string, timeoutMs: number) => getJson(url, timeoutMs));
        const list = await load(groupUrl(group), group === 'starlink' ? 90000 : 60000);
        const retrieved = new Date().toISOString();
        await writeCache(list, retrieved);
        return list;
      } catch (error) {
        const statusMatch = error instanceof Error ? /HTTP (\d+)/.exec(error.message) : null;
        const status = statusMatch ? Number(statusMatch[1]) : null;
        const kind = classifyFailure({
          status,
          name: error instanceof Error ? error.name : '',
          message: error instanceof Error ? error.message : String(error),
          offline: options.isOnline ? !options.isOnline() : false,
        });
        throw Object.assign(error instanceof Error ? error : new Error(String(error)), { status, kind });
      }
    },
    {
      tries,
      baseMs: options.baseMs,
      sleep: options.sleep,
      isOnline: options.isOnline,
      waitUntilOnline: options.waitUntilOnline,
      onStatus: options.onStatus,
      group,
    },
  );
    const retrieved = new Date().toISOString();
    return { list, origin: 'live', retrieved };
  } catch (error) {
    const cached = await readCache();
    const unchanged = error instanceof Error && /has not updated/i.test(error.message);
    if (cached && (unchanged || (typeof error === 'object' && error && 'retryable' in error && (error as { retryable?: boolean }).retryable === false))) {
      options.onStatus?.({
        phase: 'cached',
        attempt: 0,
        tries,
        waitMs: 0,
        kind: 'forbidden',
        status: 403,
        keptPrevious: true,
      });
      return { list: cached.list, origin: 'cached', retrieved: cached.retrieved };
    }
    throw error;
  }
}

export async function fetchCatnr(noradId: number): Promise<Omm | null> {
  const list = await getJson(catnrUrl(noradId));
  return list[0] ?? null;
}

export function fetchByName(name: string): Promise<Omm[]> {
  return getJson(nameUrl(name));
}

export interface OsmPlace {
  label: string;
  lat: number;
  lon: number;
  osmId: number;
}

export async function searchNominatim(query: string): Promise<OsmPlace[]> {
  const path = `/search?format=jsonv2&limit=5&addressdetails=1&q=${encodeURIComponent(query)}`;
  const urls = [`/api/nominatim${path}`, `https://nominatim.openstreetmap.org${path}`];
  let lastError = 'Nominatim request failed';
  for (const url of urls) {
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12000),
      });
      const contentType = response.headers.get('content-type') ?? '';
      if (!response.ok || !contentType.includes('json')) {
        lastError = `Nominatim HTTP ${response.status}`;
        continue;
      }
      const data: unknown = await response.json();
      if (!Array.isArray(data)) continue;
      const places: OsmPlace[] = [];
      for (const row of data) {
        if (!row || typeof row !== 'object') continue;
        const record = row as { display_name?: unknown; lat?: unknown; lon?: unknown; osm_id?: unknown };
        if (
          record.lat === null || record.lat === '' || typeof record.lat === 'boolean' ||
          record.lon === null || record.lon === '' || typeof record.lon === 'boolean'
        ) continue;
        const lat = Number(record.lat);
        const lon = Number(record.lon);
        if (
          typeof record.display_name !== 'string' ||
          !Number.isFinite(lat) || Math.abs(lat) > 90 ||
          !Number.isFinite(lon) || Math.abs(lon) > 180
        ) continue;
        places.push({
          label: record.display_name,
          lat,
          lon,
          osmId: Number(record.osm_id) || 0,
        });
      }
      return places;
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError;
    }
  }
  throw new Error(lastError);
}
