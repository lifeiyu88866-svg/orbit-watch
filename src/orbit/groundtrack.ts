import type { SatRec } from './sgp4';
import type { GeoPoint } from '../types';
import { splitTrack } from './geo';
import { propagateState } from './propagate';

export interface GroundProjection {
  segments: GeoPoint[][];
  nadir: GeoPoint | null;
  centerMs: number;
  behindMin: number;
  aheadMin: number;
}

/** Subsatellite track around the simulation clock. Altitude is 0 because the point is on the surface. */
export function groundProjection(
  satrec: SatRec,
  when: Date,
  behindMin = 20,
  aheadMin = 70,
): GroundProjection {
  const behind = Math.max(0, behindMin);
  const ahead = Math.max(0, aheadMin);
  const start = when.getTime() - behind * 60_000;
  const end = when.getTime() + ahead * 60_000;
  const steps = Math.min(240, Math.max(24, Math.round(behind + ahead)));
  const points: GeoPoint[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const state = propagateState(satrec, new Date(start + ((end - start) * i) / steps));
    if (!state) continue;
    points.push({ lat: state.latDeg, lon: state.lonDeg, altKm: 0 });
  }
  const now = propagateState(satrec, when);
  return {
    segments: splitTrack(points, 25).map((segment) => segment.map((point) => ({ ...point, altKm: 0 }))),
    nadir: now ? { lat: now.latDeg, lon: now.lonDeg, altKm: 0 } : null,
    centerMs: when.getTime(),
    behindMin: behind,
    aheadMin: ahead,
  };
}
