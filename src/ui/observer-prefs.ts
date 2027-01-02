export const PREFS_KEY = 'orbit-watch-prefs';

export interface StoredCoords {
  lat: number;
  lon: number;
  heightM: number;
}

export interface StoredPrefs {
  coords: StoredCoords | null;
  visibleOnly: boolean;
  pinned: number[];
  watchlist: number[];
  theme: 'glass' | 'solid';
}

export type CoordErrorKey = 'invalidLat' | 'invalidLon';

export function isValidCoords(lat: unknown, lon: unknown): boolean {
  return typeof lat === 'number' && Number.isFinite(lat) && Math.abs(lat) <= 90
    && typeof lon === 'number' && Number.isFinite(lon) && Math.abs(lon) <= 180;
}

export function parseStoredPrefs(
  raw: string | null | undefined,
  sanitizeWatchlist: (input: unknown) => number[],
): StoredPrefs {
  const empty: StoredPrefs = { coords: null, visibleOnly: false, pinned: [], watchlist: [], theme: 'glass' };
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw) as {
      coords?: { lat?: unknown; lon?: unknown; heightM?: unknown } | null;
      visibleOnly?: unknown;
      pinned?: unknown;
      watchlist?: unknown;
      theme?: unknown;
    } | null;
    if (!parsed || typeof parsed !== 'object') return empty;
    const c = parsed.coords;
    const coords = c && typeof c === 'object'
      && isValidCoords(c.lat, c.lon)
      ? {
          lat: c.lat as number,
          lon: c.lon as number,
          heightM: typeof c.heightM === 'number' && Number.isFinite(c.heightM) ? c.heightM : 0,
        }
      : null;
    const pinned = Array.isArray(parsed.pinned)
      ? parsed.pinned.filter((id): id is number => typeof id === 'number' && Number.isInteger(id) && id > 0).slice(-4)
      : [];
    return {
      coords,
      visibleOnly: parsed.visibleOnly === true,
      pinned,
      watchlist: sanitizeWatchlist(parsed.watchlist),
      theme: parsed.theme === 'solid' ? 'solid' : 'glass',
    };
  } catch {
    return empty;
  }
}

export function serializePrefs(prefs: StoredPrefs): string {
  return JSON.stringify(prefs);
}

export interface CoordFieldInput {
  key: CoordErrorKey;
  rawValue: string;
  valueAsNumber: number;
  outOfRange: boolean;
}

export function invalidCoordKeys(fields: readonly CoordFieldInput[]): CoordErrorKey[] {
  return fields
    .filter((field) => !field.rawValue.trim() || !Number.isFinite(field.valueAsNumber) || field.outOfRange)
    .map((field) => field.key);
}
