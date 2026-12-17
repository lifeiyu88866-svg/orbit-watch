import { AstroTime, JupiterMoons, KM_PER_AU } from 'astronomy-engine';

const start = Date.UTC(2020, 0, 1);
const end = Date.UTC(2036, 0, 1) - 1;
const day = 86_400_000;

// Geometric Jupiter-center EQJ (Earth equator at J2000), km.
// TT = UTC + 32.184 s + 37 s (TAI−UTC), held fixed as in Horizons UT~.
export function europaPosition(utc: number) {
  if (!(utc >= start && utc <= end)) return;
  const tt = (utc - Date.UTC(2000, 0, 1, 12) + 69_184) / day;
  const v = JupiterMoons(AstroTime.FromTerrestrialTime(tt)).europa;
  return { x: v.x * KM_PER_AU, y: v.y * KM_PER_AU, z: v.z * KM_PER_AU };
}

// Orthographic view from +Z. SVG y runs down. One diagram unit is 8000 km.
export function projectEuropa(p: { x: number; y: number }) {
  return [p.x / 8000, -p.y / 8000];
}

export function europaPath(utc: number) {
  if (!(utc >= start && utc <= end)) return '';
  // About one revolution, centered on UTC midnight except at the interval edges.
  const span = 3.55 * day;
  const first = Math.max(start, Math.min(end - span, Math.floor(utc / day) * day - span / 2));
  return Array.from({ length: 97 }, (_, i) =>
    projectEuropa(europaPosition(first + span * i / 96)!).join(',')).join(' ');
}
