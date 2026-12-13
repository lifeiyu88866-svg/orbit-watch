import { lookAt, type ObserverSite } from './passes';
import type { SatRec } from './sgp4';

export interface SkyPoint {
  tMs: number;
  azDeg: number;
  elDeg: number;
}

/**
 * Sample azimuth/elevation along a pass for a polar sky chart.
 * North is up, east is right (map convention, stated in the UI legend).
 */
export function sampleSkyPath(
  satrec: SatRec,
  observer: ObserverSite,
  startMs: number,
  endMs: number,
  maxPoints = 160,
): SkyPoint[] {
  if (!(endMs > startMs) || maxPoints < 2) return [];
  const points: SkyPoint[] = [];
  for (let i = 0; i < maxPoints; i += 1) {
    const tMs = startMs + ((endMs - startMs) * i) / (maxPoints - 1);
    const look = lookAt(satrec, new Date(tMs), observer);
    if (look) points.push({ tMs, azDeg: look.azDeg, elDeg: look.elDeg });
  }
  return points;
}

/** Polar sky-chart coordinates: elevation 90 at centre, 0 at the rim. */
export function skyPointXY(
  azDeg: number,
  elDeg: number,
  cx: number,
  cy: number,
  radius: number,
): { x: number; y: number } {
  const r = radius * (1 - Math.min(90, Math.max(0, elDeg)) / 90);
  const az = (azDeg * Math.PI) / 180;
  return { x: cx + r * Math.sin(az), y: cy - r * Math.cos(az) };
}
