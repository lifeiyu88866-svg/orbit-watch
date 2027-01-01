import type { OrbitSnapshot } from '../orbit/compare';
import { asNumber, meanElements, periodMinutes } from '../orbit/metrics';
import type { SatEntry } from '../types';
import { formatUtc } from '../data/status';
import { formatNumber } from './format';

export interface ComparePairDelta {
  aId: number;
  bId: number;
  dInclinationDeg: number;
  dPeriodMin: number;
  dAltKm: number | null;
}

export interface CompareStateInput {
  altKm: number;
  latDeg: number;
  lonDeg: number;
}

export function buildOrbitSnapshot(
  id: number,
  entry: Pick<SatEntry, 'name' | 'omm' | 'epochMs' | 'origin'>,
  state: CompareStateInput | null,
): OrbitSnapshot {
  const motion = asNumber(entry.omm.MEAN_MOTION);
  const ecc = asNumber(entry.omm.ECCENTRICITY);
  const mean = meanElements(motion, ecc);
  return {
    id,
    name: entry.name,
    inclinationDeg: asNumber(entry.omm.INCLINATION),
    periodMin: periodMinutes(motion),
    apoKm: mean.apoKm,
    periKm: mean.periKm,
    eccentricity: ecc,
    altKm: state?.altKm ?? null,
    latDeg: state?.latDeg ?? null,
    lonDeg: state?.lonDeg ?? null,
    epochMs: entry.epochMs,
    origin: entry.origin,
  };
}

export function formatCompareReport(
  rows: readonly OrbitSnapshot[],
  pairs: readonly ComparePairDelta[],
): string {
  const lines = rows.map(
    (row) =>
      `${row.name} · ${row.id} · ${row.origin} · epoch ${formatUtc(row.epochMs)} · inc ${formatNumber(row.inclinationDeg, 2)}° · period ${formatNumber(row.periodMin, 2)} min · alt ${row.altKm == null ? '—' : `${formatNumber(row.altKm, 1)} km`}`,
  );
  const diffs = pairs.map(
    (pair) =>
      `${pair.aId} − ${pair.bId}: Δinc ${formatNumber(pair.dInclinationDeg, 2)}° · Δperiod ${formatNumber(pair.dPeriodMin, 2)} min · Δalt ${pair.dAltKm == null ? '—' : `${formatNumber(pair.dAltKm, 1)} km`}`,
  );
  return [...lines, ...diffs].join('\n');
}

export function hasCompareChartData(rows: readonly Pick<OrbitSnapshot, 'altKm'>[]): boolean {
  return rows.filter((row) => row.altKm != null).length >= 2;
}
