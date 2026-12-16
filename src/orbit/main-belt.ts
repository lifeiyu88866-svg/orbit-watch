import { MakeTime } from 'astronomy-engine';
import type { SolarVec } from './solar-system';

// NASA/JPL SBDB API v1.3, solutions 48 and 36 (2021-04-13).
// https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=1&full-prec=true&phys-par=true (also sstr=4)
// Heliocentric J2000 ecliptic, osculating at JD 2461200.5 TDB.
// a in AU, angles in degrees, period in days, effective diameter in km.
export const MAIN_BELT = [
  { id: 'ceres', zh: '谷神星', en: 'Ceres', color: 0x70e1d5, diameter: 939.4,
    a: 2.765552595, e: .079692295, i: 10.588028, om: 80.248627, w: 73.294215, ma: 274.419346, days: 1679.85312 },
  { id: 'vesta', zh: '灶神星', en: 'Vesta', color: 0xffbd76, diameter: 522.77,
    a: 2.361365965, e: .090203744, i: 7.143926, om: 103.701293, w: 151.468648, ma: 81.190156, days: 1325.38904 },
] as const;

export type BeltBody = typeof MAIN_BELT[number];
const rad = Math.PI / 180;

// Two-body approximation for 2025–27. TT approximates TDB for this display.
// No planetary perturbations. Return the same (X, Z, -Y) axes as the planets.
export function beltPosition(b: BeltBody, date: Date): SolarVec {
  const elapsed = MakeTime(date).tt - (2461200.5 - 2451545);
  const mean = (b.ma + 360 * elapsed / b.days) * rad;
  let E = mean;
  for (let j = 0; j < 5; j++) E -= (E - b.e * Math.sin(E) - mean) / (1 - b.e * Math.cos(E));
  const x = b.a * (Math.cos(E) - b.e);
  const y = b.a * Math.sqrt(1 - b.e ** 2) * Math.sin(E);
  const w = b.w * rad, node = b.om * rad, tilt = b.i * rad;
  const u = x * Math.cos(w) - y * Math.sin(w);
  const v = x * Math.sin(w) + y * Math.cos(w);
  return {
    x: u * Math.cos(node) - v * Math.cos(tilt) * Math.sin(node),
    y: v * Math.sin(tilt),
    z: -u * Math.sin(node) - v * Math.cos(tilt) * Math.cos(node),
  };
}
