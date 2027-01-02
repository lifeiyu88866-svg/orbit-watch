import legacyIndex from '../data/legacy-index.json';
import { propagate, twoline2satrec } from './sgp4';
import { isVec } from './propagate';
import { createLazyLoader, createRetryGate } from '../ui/lazy-modules';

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

export interface LegacyReportOptions {
  load: LegacyLoad;
  ordered: TleSet[];
  lang: string;
  currentOrigin: string;
  currentEpochMs: number;
  currentInclinationDeg: number;
  formatUtc: (ms: number) => string;
  formatNumber: (value: number, digits: number) => string;
}

export type LegacyLocale = {
  meta: (name: string | null, url: string | null, origin: string) => string;
  count: (n: number, start: string, end: string) => string;
  archiveEnd: string;
  first: (ep: string, inc: string, ecc: string, mm: string) => string;
  middle: (ep: string, inc: string, mm: string) => string;
  last: (ep: string, inc: string, ecc: string, mm: string) => string;
  change: (dInc: string, dEcc: string, dMm: string) => string;
  ranges: (n: number, iMin: string, iMax: string, mMin: string, mMax: string, eMin: string, eMax: string) => string;
  yearlyHead: string;
  noSep: string;
  sep: (at: string, km: string) => string;
  current: (origin: string, ep: string, inc: string) => string;
};

type ExtraLegacyLang = 'ja' | 'ko' | 'ru' | 'es' | 'pt' | 'fr';

const enLocale: LegacyLocale = {
  meta: (n, u, o) => `Name: ${n}. Source: ${u}. Status: ${o}.`,
  count: (n, a, b) => `${n} element sets. Epochs ${a} through ${b}.`,
  archiveEnd: 'The public legacy archive ends around 2004. The current element set is not part of this archive.',
  first: (ep, i, e, m) => `First set ${ep}: inclination ${i}°, eccentricity ${e}, mean motion ${m} rev/day.`,
  middle: (ep, i, m) => `Middle set ${ep}: inclination ${i}°, mean motion ${m} rev/day.`,
  last: (ep, i, e, m) => `Last set ${ep}: inclination ${i}°, eccentricity ${e}, mean motion ${m} rev/day.`,
  change: (di, de, dm) => `Change, last minus first: inclination ${di}°, eccentricity ${de}, mean motion ${dm} rev/day.`,
  ranges: (n, i0, i1, m0, m1, e0, e1) => `Archive-wide ranges over ${n} sets: inclination ${i0}°–${i1}°, mean motion ${m0}–${m1} rev/day, eccentricity ${e0}–${e1}.`,
  yearlyHead: 'First set of each year (inclination / mean motion):',
  noSep: 'SGP4 could not propagate both sets at the later epoch, so no position separation is shown.',
  sep: (at, km) => `SGP4 ECI separation at the later epoch ${at}: ${km} km. The older set is propagated forward to that epoch; the newer set is at its own epoch. This is the distance between two historical element sets, not a collision miss distance.`,
  current: (o, ep, i) => `Current ${o} set epoch ${ep}, inclination ${i}°. That set is outside the legacy archive and is not used as a substitute history.`,
};

const zhLocale: LegacyLocale = {
  meta: (n, u, o) => `名称：${n}。来源：${u}。状态：${o}。`,
  count: (n, a, b) => `共 ${n} 套根数。历元 ${a} 至 ${b}。`,
  archiveEnd: '公开历史档案到 2004 年左右为止，当前根数不在档案内。',
  first: (ep, i, e, m) => `最早一套 ${ep}：倾角 ${i}°，偏心率 ${e}，平均运动 ${m} rev/day。`,
  middle: (ep, i, m) => `中间一套 ${ep}：倾角 ${i}°，平均运动 ${m} rev/day。`,
  last: (ep, i, e, m) => `最晚一套 ${ep}：倾角 ${i}°，偏心率 ${e}，平均运动 ${m} rev/day。`,
  change: (di, de, dm) => `变化（最晚减最早）：倾角 ${di}°，偏心率 ${de}，平均运动 ${dm} rev/day。`,
  ranges: (n, i0, i1, m0, m1, e0, e1) => `全档案 ${n} 套范围：倾角 ${i0}°–${i1}°，平均运动 ${m0}–${m1} rev/day，偏心率 ${e0}–${e1}。`,
  yearlyHead: '逐年首套（倾角 / 平均运动）：',
  noSep: 'SGP4 无法把两套根数都推算到较晚历元，因此不显示位置差。',
  sep: (at, km) => `SGP4 ECI 位置差（较晚历元 ${at}）：${km} km。较早一套向前推算到该历元，较晚一套取其自身历元。这是两套历史根数之间的距离，不是碰撞最近距离。`,
  current: (o, ep, i) => `当前 ${o} 根数历元 ${ep}，倾角 ${i}°。该套不在历史档案内，不用作替代历史。`,
};

const LEGACY_TABLES: Partial<Record<string, LegacyLocale>> = { en: enLocale, zh: zhLocale };
const IN_FLIGHT = new Map<string, Promise<boolean>>();
const RETRY_GATES = new Map<string, ReturnType<typeof createRetryGate>>();
let syncToken = 0;

const DEFAULT_LOADERS: Record<ExtraLegacyLang, () => Promise<{ default: LegacyLocale }>> = {
  ja: createLazyLoader(() => import('./legacy-locales/ja')),
  ko: createLazyLoader(() => import('./legacy-locales/ko')),
  ru: createLazyLoader(() => import('./legacy-locales/ru')),
  es: createLazyLoader(() => import('./legacy-locales/es')),
  pt: createLazyLoader(() => import('./legacy-locales/pt')),
  fr: createLazyLoader(() => import('./legacy-locales/fr')),
};

function getGate(lang: string) {
  let gate = RETRY_GATES.get(lang);
  if (!gate) {
    gate = createRetryGate();
    RETRY_GATES.set(lang, gate);
  }
  return gate;
}

export function isLegacyLanguageLoaded(lang: string): boolean {
  return Object.prototype.hasOwnProperty.call(LEGACY_TABLES, lang);
}

export function legacyLanguageFailed(lang: string): boolean {
  return RETRY_GATES.get(lang)?.failed ?? false;
}

/**
 * Lazily load a non-core legacy archive locale pack (ja/ko/ru/es/pt/fr).
 * Built-in en/zh resolve immediately with zero network requests.
 */
export function ensureLegacyLanguage(
  lang: string,
  options?: { retry?: boolean; loader?: () => Promise<{ default: LegacyLocale }> },
): Promise<boolean> {
  if (isLegacyLanguageLoaded(lang)) return Promise.resolve(true);
  const pending = IN_FLIGHT.get(lang);
  if (pending) return pending;
  const hasBuiltinLoader = Object.prototype.hasOwnProperty.call(DEFAULT_LOADERS, lang);
  const loader = options?.loader ?? (hasBuiltinLoader ? DEFAULT_LOADERS[lang as ExtraLegacyLang] : undefined);
  if (!loader) return Promise.resolve(false);
  const gate = getGate(lang);
  if (gate.skip(options?.retry)) return Promise.resolve(false);
  const promise = loader()
    .then((mod) => {
      LEGACY_TABLES[lang] = mod.default;
      gate.ok();
      return true;
    })
    .catch(() => {
      gate.fail();
      return false;
    })
    .finally(() => {
      IN_FLIGHT.delete(lang);
    });
  IN_FLIGHT.set(lang, promise);
  return promise;
}

export function syncLegacyLanguage(lang: string, retry: boolean, onReady: () => void, onState?: () => void): void {
  const token = ++syncToken;
  if (isLegacyLanguageLoaded(lang) || (!retry && legacyLanguageFailed(lang))) return;
  void ensureLegacyLanguage(lang, { retry }).then((ok) => {
    if (token !== syncToken) return;
    if (ok) onReady();
    onState?.();
  });
}

export function formatLegacyArchiveReport(options: LegacyReportOptions): string {
  const {
    load,
    ordered,
    lang,
    currentOrigin,
    currentEpochMs,
    currentInclinationDeg,
    formatUtc,
    formatNumber,
  } = options;
  const compared = compareLegacySets(ordered[0], ordered[ordered.length - 1]);
  const middle = ordered[Math.floor(ordered.length / 2)];
  const summary = summarizeLegacySets(ordered);
  const loc = (Object.prototype.hasOwnProperty.call(LEGACY_TABLES, lang) ? LEGACY_TABLES[lang] : undefined) ?? enLocale;
  const lines = [
    `${load.source}.`,
    load.note,
    loc.meta(load.name, load.url, load.origin),
    loc.count(ordered.length, formatUtc(ordered[0].epochMs), formatUtc(ordered[ordered.length - 1].epochMs)),
    loc.archiveEnd,
    loc.first(formatUtc(compared.older.epochMs), formatNumber(compared.older.inclinationDeg, 4), formatNumber(compared.older.eccentricity, 7), formatNumber(compared.older.meanMotion, 8)),
    loc.middle(formatUtc(middle.epochMs), formatNumber(middle.inclinationDeg, 4), formatNumber(middle.meanMotion, 8)),
    loc.last(formatUtc(compared.newer.epochMs), formatNumber(compared.newer.inclinationDeg, 4), formatNumber(compared.newer.eccentricity, 7), formatNumber(compared.newer.meanMotion, 8)),
    loc.change(formatNumber(compared.dInclinationDeg, 4), formatNumber(compared.dEccentricity, 7), formatNumber(compared.dMeanMotion, 8)),
    summary
      ? loc.ranges(summary.count, formatNumber(summary.inclinationDeg.min, 4), formatNumber(summary.inclinationDeg.max, 4), formatNumber(summary.meanMotion.min, 8), formatNumber(summary.meanMotion.max, 8), formatNumber(summary.eccentricity.min, 7), formatNumber(summary.eccentricity.max, 7))
      : '',
    loc.yearlyHead,
    ...yearlyFirstSets(ordered).map(({ year, set }) =>
      `${year}: ${formatNumber(set.inclinationDeg, 4)}° / ${formatNumber(set.meanMotion, 8)} rev/day (${formatUtc(set.epochMs)})`),
    compared.separationKm == null
      ? loc.noSep
      : loc.sep(formatUtc(compared.comparedAtMs), formatNumber(compared.separationKm, 1)),
    loc.current(currentOrigin, formatUtc(currentEpochMs), formatNumber(currentInclinationDeg, 4)),
  ];
  return lines.join('\n');
}
