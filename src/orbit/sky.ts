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

export interface SkyTrackPoint extends SkyPoint {
  favorable: boolean;
}
export interface SkyTrack {
  samples: (SkyTrackPoint | null)[];
  start: SkyTrackPoint;
  peak: SkyTrackPoint;
  end: SkyTrackPoint;
  startsAtThreshold: boolean;
  endsAtThreshold: boolean;
}

/** Sample just the part of an observed pass that falls within the guide's time window. */
export function sampleSkyTrack(
  satrec: SatRec,
  observer: ObserverSite,
  pass: Pick<import('../types').Pass, 'riseMs' | 'setMs' | 'culminationMs'>,
  window: { startMs: number; endMs: number },
  minElevationDeg = 10,
): SkyTrack | null {
  const from = Math.max(window.startMs, pass.riseMs ?? window.startMs);
  const until = Math.min(window.endMs, pass.setMs ?? window.endMs);
  if (!Number.isFinite(from) || !Number.isFinite(until) || until <= from) return null;
  const count = Math.max(24, Math.min(110, Math.ceil((until - from) / 2500) + 1));
  const times = Array.from({ length: count }, (_, i) => Math.round(from + (until - from) * i / (count - 1)));
  const peakTime = Math.round(pass.culminationMs);
  if (peakTime > from && peakTime < until) times.push(peakTime);
  const samples = [...new Set(times)].sort((a,b) => a - b).map((tMs): SkyTrackPoint | null => {
    const look = lookAt(satrec, new Date(tMs), observer);
    // Threshold crossing times are numerical estimates; permit a small
    // sub-degree tolerance without drawing genuinely sub-horizon samples.
    if (!look || look.elDeg < Math.max(0, minElevationDeg - .20)) return null;
    return { tMs, azDeg: look.azDeg, elDeg: look.elDeg,
      favorable: look.sunlit && look.observerSunElDeg < -6 };
  });
  const valid = samples.filter((point): point is SkyTrackPoint => point != null);
  if (valid.length < 2) return null;
  const start = valid[0], end = valid[valid.length - 1];
  return {
    samples, start, end,
    peak: valid.reduce((best, point) => point.elDeg > best.elDeg ? point : best),
    startsAtThreshold: pass.riseMs != null && Math.abs(start.tMs - pass.riseMs) < 1000,
    endsAtThreshold: pass.setMs != null && Math.abs(end.tMs - pass.setMs) < 1000,
  };
}

export interface SkySegment {
  from: SkyTrackPoint;
  to: SkyTrackPoint;
  favorable: boolean;
}

/** Never bridge a missing propagation sample or mark a mixed interval as favorable. */
export function skySegments(samples: readonly (SkyTrackPoint | null)[]): SkySegment[] {
  const segments: SkySegment[] = [];
  for (let i = 1; i < samples.length; i++) {
    const from = samples[i - 1], to = samples[i];
    if (from && to) segments.push({ from, to, favorable: from.favorable && to.favorable });
  }
  return segments;
}
