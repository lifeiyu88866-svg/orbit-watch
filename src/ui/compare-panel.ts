import type { OrbitSnapshot } from '../orbit/compare';
import { asNumber, meanElements, periodMinutes } from '../orbit/metrics';
import type { SatEntry } from '../types';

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

export function hasCompareChartData(rows: readonly Pick<OrbitSnapshot, 'altKm'>[]): boolean {
  return rows.filter((row) => row.altKm != null).length >= 2;
}
