import { sanitizeWatchlist } from './watchlist';

const PREFS_VERSION = 1;

export interface ExportedPrefs {
  app: 'orbit-watch';
  version: typeof PREFS_VERSION;
  watchlist: number[];
  pinned: number[];
  coords: { lat: number; lon: number; heightM: number } | null;
  visibleOnly: boolean;
  theme: 'glass' | 'solid';
}

export function serializePrefs(prefs: Omit<ExportedPrefs, 'app' | 'version'>): string {
  return JSON.stringify({ app: 'orbit-watch', version: PREFS_VERSION, ...prefs }, null, 2) + '\n';
}

/** Parse an exported prefs file; returns null for anything unrecognized. */
export function parsePrefs(text: string, onError?: (reason: 'file' | 'version') => void): ExportedPrefs | null {
  let doc: Partial<ExportedPrefs> | null;
  try {
    doc = JSON.parse(text);
  } catch {
    doc = null;
  }
  if (doc?.app !== 'orbit-watch') {
    onError?.('file');
    return null;
  }
  // Only legacy files may omit the version. Never normalize a different format as v1.
  if (Object.hasOwn(doc, 'version') && doc.version !== PREFS_VERSION) {
    onError?.('version');
    return null;
  }
  const coords = doc.coords
    && Number.isFinite(doc.coords.lat) && Math.abs(doc.coords.lat) <= 90
    && Number.isFinite(doc.coords.lon) && Math.abs(doc.coords.lon) <= 180
    ? { lat: doc.coords.lat, lon: doc.coords.lon, heightM: Number.isFinite(doc.coords.heightM) ? doc.coords.heightM : 0 }
    : null;
  return {
    app: 'orbit-watch',
    version: PREFS_VERSION,
    watchlist: sanitizeWatchlist(doc.watchlist),
    pinned: sanitizeWatchlist(doc.pinned).slice(-4),
    coords,
    visibleOnly: doc.visibleOnly === true,
    theme: doc.theme === 'solid' ? 'solid' : 'glass',
  };
}

export function formatPrefsError(reason: 'file' | 'version' | 'read', lang: string): string {
  const zh = lang === 'zh';
  if (reason === 'version') {
    return zh ? '导入失败：设置文件版本无效或不受支持。' : 'Import failed: invalid or unsupported settings version.';
  }
  if (reason === 'read') {
    return zh ? '导入失败：无法读取设置文件。' : 'Import failed: could not read the settings file.';
  }
  return zh ? '导入失败：不是 ORBIT WATCH 设置文件。' : 'Import failed: not an ORBIT WATCH settings file.';
}
