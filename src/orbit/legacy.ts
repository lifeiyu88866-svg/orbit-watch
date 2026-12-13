import legacyIndex from '../data/legacy-index.json';
import { propagate, twoline2satrec } from './sgp4';
import { isVec } from './propagate';

export interface LegacyIndexEntry {
  noradId: number;
  slug: string;
  name: string;
  url: string;
  file: string;
}

export interface TleSet {
  noradId: number;
  epochMs: number;
  line1: string;
  line2: string;
  inclinationDeg: number;
  eccentricity: number;
  meanMotion: number;
}

export interface LegacyLoad {
  noradId: number;
  available: boolean;
  origin: 'live' | 'bundled' | 'unavailable';
  source: string;
  url: string | null;
  name: string | null;
  sets: TleSet[];
  error: string | null;
  note: string;
}

const INDEX = legacyIndex.archives as LegacyIndexEntry[];

export function legacyEntry(noradId: number): LegacyIndexEntry | null {
  return INDEX.find((item) => item.noradId === noradId) ?? null;
}

/** Epoch in a two-line element. Year 00–56 is 2000–2056. Day 1 is January 1. */
export function tleEpochMs(line1: string): number {
  const yearTwo = Number(line1.slice(18, 20));
  const day = Number(line1.slice(20, 32));
  const year = yearTwo < 57 ? 2000 + yearTwo : 1900 + yearTwo;
  return Date.UTC(year, 0, 1) + (day - 1) * 86_400_000;
}

export function parseLegacyTle(text: string): TleSet[] {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const sets: TleSet[] = [];
  for (let i = 0; i < lines.length - 1; i += 1) {
    const line1 = lines[i];
    const line2 = lines[i + 1];
    if (!line1.startsWith('1 ') || !line2.startsWith('2 ') || line1.length < 63 || line2.length < 63) continue;
    const noradId = Number(line1.slice(2, 7));
    const epochMs = tleEpochMs(line1);
    const inclinationDeg = Number(line2.slice(8, 16));
    const eccentricity = Number(`0.${line2.slice(26, 33).replace(/\s/g, '0')}`);
    const meanMotion = Number(line2.slice(52, 63));
    if (!Number.isFinite(noradId) || !Number.isFinite(epochMs) || !Number.isFinite(inclinationDeg) || !Number.isFinite(meanMotion)) {
      continue;
    }
    sets.push({ noradId, epochMs, line1, line2, inclinationDeg, eccentricity, meanMotion });
    i += 1;
  }
  return sets;
}

export interface LegacyComparison {
  older: TleSet;
  newer: TleSet;
  dInclinationDeg: number;
  dEccentricity: number;
  dMeanMotion: number;
  separationKm: number | null;
  comparedAtMs: number;
}

/**
 * Propagate two archived sets at the newer epoch. Mean-element deltas are the
 * published numbers. The separation is the Euclidean distance between the two
 * SGP4 ECI positions, with no spherical-Earth conversion in between.
 */
export function compareLegacySets(older: TleSet, newer: TleSet): LegacyComparison {
  let gap: number | null = null;
  try {
    const when = new Date(newer.epochMs);
    const olderRec = twoline2satrec(older.line1, older.line2);
    const newerRec = twoline2satrec(newer.line1, newer.line2);
    const left = propagate(olderRec, when);
    const right = propagate(newerRec, when);
    if (!olderRec.error && !newerRec.error && left && right && isVec(left.position) && isVec(right.position)) {
      gap = Math.hypot(
        left.position.x - right.position.x,
        left.position.y - right.position.y,
        left.position.z - right.position.z,
      );
    }
  } catch {
    gap = null;
  }
  return {
    older,
    newer,
    dInclinationDeg: newer.inclinationDeg - older.inclinationDeg,
    dEccentricity: newer.eccentricity - older.eccentricity,
    dMeanMotion: newer.meanMotion - older.meanMotion,
    separationKm: gap,
    comparedAtMs: newer.epochMs,
  };
}

export interface LegacySummary {
  count: number;
  firstEpochMs: number;
  lastEpochMs: number;
  inclinationDeg: { min: number; max: number };
  meanMotion: { min: number; max: number };
  eccentricity: { min: number; max: number };
}

/** Ranges across the whole archive, from the published mean elements. */
export function summarizeLegacySets(sets: TleSet[]): LegacySummary | null {
  if (!sets.length) return null;
  const summary: LegacySummary = {
    count: sets.length,
    firstEpochMs: Number.POSITIVE_INFINITY,
    lastEpochMs: Number.NEGATIVE_INFINITY,
    inclinationDeg: { min: Number.POSITIVE_INFINITY, max: Number.NEGATIVE_INFINITY },
    meanMotion: { min: Number.POSITIVE_INFINITY, max: Number.NEGATIVE_INFINITY },
    eccentricity: { min: Number.POSITIVE_INFINITY, max: Number.NEGATIVE_INFINITY },
  };
  for (const set of sets) {
    summary.firstEpochMs = Math.min(summary.firstEpochMs, set.epochMs);
    summary.lastEpochMs = Math.max(summary.lastEpochMs, set.epochMs);
    summary.inclinationDeg.min = Math.min(summary.inclinationDeg.min, set.inclinationDeg);
    summary.inclinationDeg.max = Math.max(summary.inclinationDeg.max, set.inclinationDeg);
    summary.meanMotion.min = Math.min(summary.meanMotion.min, set.meanMotion);
    summary.meanMotion.max = Math.max(summary.meanMotion.max, set.meanMotion);
    summary.eccentricity.min = Math.min(summary.eccentricity.min, set.eccentricity);
    summary.eccentricity.max = Math.max(summary.eccentricity.max, set.eccentricity);
  }
  return summary;
}

/** First archived set of each UTC year, in epoch order. */
export function yearlyFirstSets(sets: TleSet[]): { year: number; set: TleSet }[] {
  const byYear = new Map<number, TleSet>();
  for (const set of sets) {
    const year = new Date(set.epochMs).getUTCFullYear();
    const existing = byYear.get(year);
    if (!existing || set.epochMs < existing.epochMs) byYear.set(year, set);
  }
  return [...byYear.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, set]) => ({ year, set }));
}

/** Evenly downsample archived sets for charting, keeping first and last. */
export function downsampleSets(sets: TleSet[], maxPoints: number): TleSet[] {
  if (maxPoints < 2 || sets.length <= maxPoints) return [...sets];
  const out: TleSet[] = [];
  for (let i = 0; i < maxPoints; i += 1) {
    out.push(sets[Math.round((i * (sets.length - 1)) / (maxPoints - 1))]);
  }
  return out;
}

const NO_ARCHIVE =
  'No public CelesTrak legacy archive is listed for this catalog number. The public legacy files generally end in 2004, and later history is not a direct download. No historical comparison is shown.';

export async function loadLegacyArchive(
  noradId: number,
  fetchImpl: typeof fetch = fetch,
): Promise<LegacyLoad> {
  const entry = legacyEntry(noradId);
  if (!entry) {
    return {
      noradId,
      available: false,
      origin: 'unavailable',
      source: 'CelesTrak legacy archives',
      url: 'https://celestrak.org/NORAD/archives/',
      name: null,
      sets: [],
      error: null,
      note: NO_ARCHIVE,
    };
  }
  const source = 'CelesTrak legacy TLE archive, generally through 2004';
  try {
    let text: string;
    try {
      const response = await fetchImpl(`/api/legacy/${entry.slug}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      text = await response.text();
    } catch {
      // No local server (Android app / static hosting): fetch and unzip directly.
      const response = await fetchImpl(entry.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { unzipSync, strFromU8 } = await import('fflate');
      const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
      const name = Object.keys(files).find((key) => key.toLowerCase().endsWith('.txt'));
      if (!name) throw new Error('The archive zip contained no text file');
      text = strFromU8(files[name]);
    }
    const sets = parseLegacyTle(text).filter((item) => item.noradId === noradId);
    if (sets.length < 2) throw new Error('The archive did not contain two element sets');
    return {
      noradId,
      available: true,
      origin: 'live',
      source,
      url: entry.url,
      name: entry.name,
      sets,
      error: null,
      note: 'Loaded from the live CelesTrak legacy zip. The public legacy archive ends around 2004.',
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'fetch failed';
    if (entry.slug !== 'zarya') {
      return {
        noradId,
        available: false,
        origin: 'unavailable',
        source,
        url: entry.url,
        name: entry.name,
        sets: [],
        error: message,
        note: `A legacy archive is listed (${entry.url}) but it could not be loaded (${message}). No historical comparison is shown.`,
      };
    }
    try {
      const response = await fetchImpl('/data/legacy/zarya.txt');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const sets = parseLegacyTle(await response.text()).filter((item) => item.noradId === noradId);
      if (sets.length < 2) throw new Error('The bundled archive did not contain two element sets');
      return {
        noradId,
        available: true,
        origin: 'bundled',
        source,
        url: entry.url,
        name: entry.name,
        sets,
        error: message,
        note: `Live fetch failed (${message}). Showing the bundled copy of the CelesTrak legacy archive ${entry.url}. The epochs are the archived epochs. The public legacy archive ends around 2004.`,
      };
    } catch (bundledError) {
      const bundled = bundledError instanceof Error ? bundledError.message : 'bundled read failed';
      return {
        noradId,
        available: false,
        origin: 'unavailable',
        source,
        url: entry.url,
        name: entry.name,
        sets: [],
        error: `${message}; ${bundled}`,
        note: 'The ISS legacy archive could not be loaded. No historical comparison is shown.',
      };
    }
  }
}
