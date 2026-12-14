import { sanitizeWatchlist } from './watchlist';

export interface ExportedPrefs {
  app: 'orbit-watch';
  version: 1;
  watchlist: number[];
  pinned: number[];
  coords: { lat: number; lon: number; heightM: number } | null;
  visibleOnly: boolean;
  theme: 'glass' | 'solid';
}

export function serializePrefs(prefs: Omit<ExportedPrefs, 'app' | 'version'>): string {
  return JSON.stringify({ app: 'orbit-watch', version: 1, ...prefs }, null, 2) + '\n';
}

/** Parse an exported prefs file; returns null for anything unrecognized. */
export function parsePrefs(text: string): ExportedPrefs | null {
  try {
    const doc = JSON.parse(text) as Partial<ExportedPrefs>;
    if (doc.app !== 'orbit-watch') return null;
    const coords = doc.coords
      && Number.isFinite(doc.coords.lat) && Math.abs(doc.coords.lat) <= 90
      && Number.isFinite(doc.coords.lon) && Math.abs(doc.coords.lon) <= 180
      ? { lat: doc.coords.lat, lon: doc.coords.lon, heightM: Number.isFinite(doc.coords.heightM) ? doc.coords.heightM : 0 }
      : null;
    return {
      app: 'orbit-watch',
      version: 1,
      watchlist: sanitizeWatchlist(doc.watchlist),
      pinned: sanitizeWatchlist(doc.pinned).slice(-4),
      coords,
      visibleOnly: doc.visibleOnly === true,
      theme: doc.theme === 'solid' ? 'solid' : 'glass',
    };
  } catch {
    return null;
  }
}
