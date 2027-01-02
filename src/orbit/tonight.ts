import type { Pass } from '../types';

const HOUR = 3_600_000;

function clockInZone(timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone, calendar: 'gregory', numberingSystem: 'latn', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });
  // Treat the wall-clock parts as UTC solely to compare calendar dates and offsets.
  return (ms: number) => {
    const p = Object.fromEntries(formatter.formatToParts(ms).map(({ type, value }) => [type, Number(value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  };
}

/** The 18:00–06:00 local observing window, or what remains if it has started. */
export function tonightWindow(nowMs: number, timeZone: string): { startMs: number; endMs: number } {
  const wall = clockInZone(timeZone);
  const local = new Date(wall(nowMs));
  const day = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()
    - (local.getUTCHours() < 6 ? 1 : 0));
  const instantFor = (target: number) => {
    let guess = target;
    for (let i = 0; i < 5; i += 1) {
      const delta = target - wall(guess);
      if (!delta) return guess;
      guess += delta;
    }
    throw new RangeError('Observing window is not representable in this time zone');
  };
  return { startMs: Math.max(nowMs, instantFor(day + 18 * HOUR)), endMs: instantFor(day + 30 * HOUR) };
}

export interface TonightPass {
  noradId: number;
  name: string;
  epochMs: number;
  origin: string;
  pass: Pass;
}

export function tonightRows(
  rows: TonightPass[],
  { startMs, endMs }: { startMs: number; endMs: number },
  visibleOnly: boolean,
): TonightPass[] {
  return rows.filter(({ pass }) =>
    pass.culminationMs < endMs && (pass.culminationMs >= startMs ||
      (pass.setMs != null && pass.setMs > startMs && pass.kind !== 'continuous'))
    && (!visibleOnly || pass.visibleLikely))
    .sort((a, b) => a.pass.culminationMs - b.pass.culminationMs || a.noradId - b.noradId);
}

export function compassIndex(azimuthDeg: number): number {
  return ((Math.round(azimuthDeg / 45) % 8) + 8) % 8;
}

const TARGET_ALIASES: Readonly<Record<number, readonly string[]>> = {
  25544: ['ISS', 'ZARYA', 'International Space Station', '国际空间站'],
  48274: ['CSS', 'Tiangong', 'Tianhe', '天宫', '天和', '中国空间站'],
  20580: ['HST', 'Hubble', '哈勃'],
};

export function matchTonightTargets<T extends { name: string; noradId: number }>(entries: readonly T[], query: string, limit = 8): T[] {
  const normal = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const q = normal(query.trim().replace(/^norad\s*#?\s*/i, ''));
  if (!q) return [];
  const numeric = /^\d+$/.test(q);
  return entries.flatMap((entry) => {
    if (numeric) return String(entry.noradId) === q ? [{ entry, rank: 0 }] : [];
    const terms = [entry.name, ...(TARGET_ALIASES[entry.noradId] ?? [])].map(normal);
    const rank = terms.includes(q) ? 0 : terms.some((name) => name.startsWith(q)) ? 1 : terms.some((name) => name.includes(q)) ? 2 : -1;
    return rank < 0 ? [] : [{ entry, rank }];
  }).sort((a, b) => a.rank - b.rank || a.entry.noradId - b.entry.noradId).slice(0, limit).map(({ entry }) => entry);
}
