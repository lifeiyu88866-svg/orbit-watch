import type { SatRec } from '../orbit/sgp4';
import type { ElementOrigin, Omm, SatEntry } from '../types';
import { asNumber, meanElements, parseEpochMs } from '../orbit/metrics';
import { satrecFromOmm } from '../orbit/propagate';
import {
  CELESTRAK_GP,
  DEFAULT_GROUPS,
  fetchByName,
  fetchCatnr,
  fetchGroup,
  fetchGroupResilient,
} from './celestrak';
import type { GroupLoadStatus } from './retry';

export interface RawSat {
  group: string;
  omm: Omm;
}

export interface BundleFile {
  retrieved?: string;
  url?: string;
  satellites?: { group?: string; omm?: Omm; retrieved?: string }[];
}

const CACHE_KEY = 'orbit-watch-catalog-v1';

export function entryFromOmm(
  omm: Omm,
  group: string,
  origin: ElementOrigin,
  fetchedAt: string | null,
): SatEntry | null {
  const noradId = asNumber(omm.NORAD_CAT_ID);
  const epochMs = parseEpochMs(String(omm.EPOCH ?? ''));
  if (!Number.isFinite(noradId) || !Number.isFinite(epochMs) || typeof omm.OBJECT_NAME !== 'string') return null;
  return {
    noradId,
    name: omm.OBJECT_NAME,
    objectId: typeof omm.OBJECT_ID === 'string' ? omm.OBJECT_ID : '',
    group,
    omm,
    epochMs,
    origin,
    fetchedAt,
    sourceUrl: CELESTRAK_GP,
  };
}

export function entriesFromBundle(doc: BundleFile, origin: ElementOrigin): SatEntry[] {
  const fetchedAt = doc.retrieved ?? null;
  const out: SatEntry[] = [];
  for (const row of doc.satellites ?? []) {
    if (!row.omm) continue;
    const entry = entryFromOmm(row.omm, row.group || 'unknown', origin, row.retrieved ?? fetchedAt);
    if (entry) out.push(entry);
  }
  return dedupeEntries(out);
}

export function dedupeEntries(entries: SatEntry[]): SatEntry[] {
  const byId = new Map<number, SatEntry>();
  for (const entry of entries) {
    const prev = byId.get(entry.noradId);
    if (!prev || entry.epochMs > prev.epochMs) byId.set(entry.noradId, entry);
  }
  return [...byId.values()];
}

export function issEpoch(entries: SatEntry[]): number {
  return entries.find((entry) => entry.noradId === 25544)?.epochMs ?? 0;
}

export function chooseFallback(
  cache: SatEntry[] | null,
  bundled: SatEntry[],
): { origin: ElementOrigin; entries: SatEntry[] } {
  // A partial refresh can leave a mix of sources. Compare each NORAD ID
  // separately and keep the actual retrieval time and origin on each row.
  const entries = dedupeEntries([...bundled, ...(cache ?? [])]);
  return { origin: issEpoch(cache ?? []) > issEpoch(bundled) ? 'cached' : 'bundled', entries };
}

export interface OrbitRanges {
  altMinKm?: number | null;
  altMaxKm?: number | null;
  incMinDeg?: number | null;
  incMaxDeg?: number | null;
}

export type CatalogSort = 'name' | 'norad' | 'alt' | 'inc' | 'epoch';
export type OrbitRegime = 'all' | 'leo' | 'meo' | 'geo' | 'heo';

/** Rough orbit regime from mean motion and eccentricity. */
export function classifyRegime(meanMotionRevPerDay: number, eccentricity: number): Exclude<OrbitRegime, 'all'> {
  if (eccentricity >= 0.25) return 'heo';
  const periodMin = 1440 / meanMotionRevPerDay;
  if (Math.abs(periodMin - 1436) <= 60) return 'geo';
  const mean = meanElements(meanMotionRevPerDay, eccentricity);
  const meanAltKm = (mean.apoKm + mean.periKm) / 2;
  return meanAltKm < 2000 ? 'leo' : 'meo';
}

export function filterSatellites(
  entries: SatEntry[],
  query: string,
  enabled: Set<string>,
  ranges: OrbitRanges = {},
  sort: CatalogSort = 'name',
  regime: OrbitRegime = 'all',
): SatEntry[] {
  const q = query.trim().toLowerCase();
  const out: SatEntry[] = [];
  for (const entry of entries) {
    const matches =
      q.length === 0 ||
      entry.name.toLowerCase().includes(q) ||
      entry.objectId.toLowerCase().includes(q) ||
      String(entry.noradId).includes(q);
    if (!matches) continue;
    if (q.length === 0 && !enabled.has(entry.group)) continue;
    if (regime !== 'all'
      && classifyRegime(asNumber(entry.omm.MEAN_MOTION), asNumber(entry.omm.ECCENTRICITY)) !== regime) continue;
    const inc = asNumber(entry.omm.INCLINATION);
    if (ranges.incMinDeg != null && !(inc >= ranges.incMinDeg)) continue;
    if (ranges.incMaxDeg != null && !(inc <= ranges.incMaxDeg)) continue;
    if (ranges.altMinKm != null || ranges.altMaxKm != null) {
      const mean = meanElements(asNumber(entry.omm.MEAN_MOTION), asNumber(entry.omm.ECCENTRICITY));
      const altKm = (mean.apoKm + mean.periKm) / 2;
      if (ranges.altMinKm != null && !(altKm >= ranges.altMinKm)) continue;
      if (ranges.altMaxKm != null && !(altKm <= ranges.altMaxKm)) continue;
    }
    out.push(entry);
  }
  const meanAlt = (entry: SatEntry) => {
    const mean = meanElements(asNumber(entry.omm.MEAN_MOTION), asNumber(entry.omm.ECCENTRICITY));
    return (mean.apoKm + mean.periKm) / 2;
  };
  out.sort((a, b) => {
    if (sort === 'norad') return a.noradId - b.noradId;
    if (sort === 'alt') return meanAlt(a) - meanAlt(b) || a.name.localeCompare(b.name);
    if (sort === 'inc') return asNumber(a.omm.INCLINATION) - asNumber(b.omm.INCLINATION) || a.name.localeCompare(b.name);
    if (sort === 'epoch') return b.epochMs - a.epochMs || a.name.localeCompare(b.name);
    if (a.noradId === 25544) return -1;
    if (b.noradId === 25544) return 1;
    return a.name.localeCompare(b.name);
  });
  return out;
}

function groupRank(group: string): number {
  const index = (DEFAULT_GROUPS as readonly string[]).indexOf(group);
  return index === -1 ? 100 : index;
}

function readCache(): SatEntry[] | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const doc = JSON.parse(raw) as BundleFile;
    const entries = entriesFromBundle(doc, 'cached');
    return entries.length ? entries : null;
  } catch {
    return null;
  }
}

function writeCache(entries: SatEntry[], retrieved: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const satellites = entries
      .filter(entry => entry.origin !== 'bundled' && (DEFAULT_GROUPS as readonly string[]).includes(entry.group))
      .map(entry => ({ group: entry.group, omm: entry.omm, retrieved: entry.fetchedAt }));
    const payload = JSON.stringify({ retrieved, url: CELESTRAK_GP, satellites });
    if (payload.length > 4_500_000) return 'Catalog is too large for browser cache';
    localStorage.setItem(CACHE_KEY, payload);
    return null;
  } catch {
    return 'Browser cache rejected the catalog';
  }
}

async function mapPool(groups: readonly string[], limit: number, fn: (group: string) => Promise<void>) {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, groups.length) }, async () => {
    while (cursor < groups.length) {
      const index = cursor;
      cursor += 1;
      await fn(groups[index]);
    }
  });
  await Promise.all(workers);
}

export class Catalog {
  entries: SatEntry[] = [];
  byId = new Map<number, SatEntry>();
  private satrecs = new Map<number, SatRec | null>();
  groupErrors: string[] = [];
  pendingLive = false;
  cacheNote: string | null = null;
  private listeners = new Set<() => void>();

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  private adopt(entries: SatEntry[]): void {
    this.entries = dedupeEntries(entries);
    this.byId = new Map(this.entries.map((entry) => [entry.noradId, entry]));
    this.satrecs.clear();
  }

  satrecFor(noradId: number): SatRec | null {
    if (this.satrecs.has(noradId)) return this.satrecs.get(noradId) ?? null;
    const entry = this.byId.get(noradId);
    if (!entry) return null;
    try {
      const satrec = satrecFromOmm(entry.omm);
      this.satrecs.set(noradId, satrec);
      return satrec;
    } catch {
      this.satrecs.set(noradId, null);
      return null;
    }
  }

  async loadBundled(): Promise<SatEntry[]> {
    const response = await fetch('/data/fallback-omm.json');
    if (!response.ok) throw new Error(`Bundled elements HTTP ${response.status}`);
    const doc = (await response.json()) as BundleFile;
    return entriesFromBundle(doc, 'bundled');
  }

  async init(): Promise<void> {
    const bundled = await this.loadBundled().catch(() => []);
    this.adopt(chooseFallback(readCache(), bundled).entries);
    this.pendingLive = true;
    this.emit();
    await this.refresh();
  }

  async refresh(): Promise<void> {
    this.pendingLive = true;
    this.emit();
    const found: SatEntry[] = [];
    const errors: string[] = [];
    const fetchedAt = new Date().toISOString();
    await mapPool(DEFAULT_GROUPS, 3, async (group) => {
      try {
        const list = await fetchGroup(group);
        for (const omm of list) {
          const entry = entryFromOmm(omm, group, 'live', fetchedAt);
          if (entry) found.push(entry);
        }
      } catch (error) {
        errors.push(`${group}: ${error instanceof Error ? error.message : 'fetch failed'}`);
      }
    });
    if (!found.some((entry) => entry.noradId === 25544)) {
      try {
        const iss = await fetchCatnr(25544);
        const entry = iss ? entryFromOmm(iss, 'stations', 'live', fetchedAt) : null;
        if (entry) found.push(entry);
        else errors.push('ISS 25544: empty response');
      } catch (error) {
        errors.push(`ISS 25544: ${error instanceof Error ? error.message : 'fetch failed'}`);
      }
    }
    const hasLive = found.length > 0;
    if (errors.length) {
      const bundled = await this.loadBundled().catch(() => [] as SatEntry[]);
      const failedGroups = new Set(errors.map((line) => line.split(':')[0]?.trim()).filter(Boolean));
      const have = new Set(found.map((entry) => entry.noradId));
      // Only fill failed groups. A previous live row is now a cached observation.
      const previous = this.entries.filter(entry => failedGroups.has(entry.group));
      for (const entry of dedupeEntries([...bundled, ...previous])) {
        if (!failedGroups.has(entry.group) || have.has(entry.noradId)) continue;
        found.push(entry.origin === 'live' ? { ...entry, origin: 'cached' } : entry);
      }
    }
    this.groupErrors = errors;
    if (found.length) {
      found.sort((a, b) => groupRank(a.group) - groupRank(b.group) || b.epochMs - a.epochMs);
      const extras = this.entries.filter((entry) => !(DEFAULT_GROUPS as readonly string[]).includes(entry.group));
      this.adopt(dedupeEntries([...found, ...extras]));
      if (hasLive) this.cacheNote = writeCache(this.entries, fetchedAt);
      this.pendingLive = false;
      this.emit();
      return;
    }
    const bundled = await this.loadBundled().catch(() => [] as SatEntry[]);
    const chosen = chooseFallback(readCache(), bundled);
    const extras = this.entries.filter((entry) => !(DEFAULT_GROUPS as readonly string[]).includes(entry.group));
    this.adopt([...chosen.entries, ...extras]);
    this.pendingLive = false;
    this.emit();
  }

  async addGroup(group: string, hooks?: { onStatus?: (status: GroupLoadStatus) => void }): Promise<void> {
    const result = await fetchGroupResilient(group, {
      tries: group === 'starlink' ? 4 : 2,
      onStatus: hooks?.onStatus,
      isOnline: () => (typeof navigator === 'undefined' ? true : navigator.onLine),
      waitUntilOnline:
        typeof window === 'undefined'
          ? undefined
          : () =>
              new Promise((resolve) => {
                if (navigator.onLine) {
                  resolve();
                  return;
                }
                window.addEventListener('online', () => resolve(), { once: true });
              }),
    });
    const entries: SatEntry[] = [];
    for (const omm of result.list) {
      const entry = entryFromOmm(omm, group, result.origin, result.retrieved);
      if (entry) entries.push(entry);
    }
    this.adopt(dedupeEntries([...this.entries, ...entries]));
    this.emit();
  }

  async searchRemote(query: string): Promise<number> {
    const trimmed = query.trim();
    const fetchedAt = new Date().toISOString();
    let omms: Omm[] = [];
    let group = 'search';
    if (/^\d{1,9}$/.test(trimmed)) {
      const one = await fetchCatnr(Number(trimmed));
      omms = one ? [one] : [];
    } else {
      omms = (await fetchByName(trimmed)).slice(0, 40);
    }
    const entries: SatEntry[] = [];
    for (const omm of omms) {
      const entry = entryFromOmm(omm, group, 'live', fetchedAt);
      if (entry) entries.push(entry);
    }
    if (!entries.length) return 0;
    this.adopt(dedupeEntries([...this.entries, ...entries]));
    this.emit();
    return entries.length;
  }
}
