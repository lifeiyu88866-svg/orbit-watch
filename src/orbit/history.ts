import type { SatRec } from './sgp4';
import type { GeoPoint } from '../types';
import { propagateState } from './propagate';

/** Past positions from SGP4, oldest first. Gaps are left for the track splitter. */
export function sampleHistory(satrec: SatRec, end: Date, minutes: number): GeoPoint[] {
  const span = Math.max(1, minutes);
  const steps = Math.min(480, Math.max(48, Math.round(span / 0.5)));
  const startMs = end.getTime() - span * 60_000;
  const points: GeoPoint[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const state = propagateState(satrec, new Date(startMs + ((end.getTime() - startMs) * i) / steps));
    if (!state) continue;
    points.push({ lat: state.latDeg, lon: state.lonDeg, altKm: state.altKm });
  }
  return points;
}
