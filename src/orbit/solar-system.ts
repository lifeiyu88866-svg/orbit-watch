import { Body, HelioVector, PlanetOrbitalPeriod, RotateVector, Rotation_EQJ_ECL } from 'astronomy-engine';
import {
  SATURN_RING_INNER_KM,
  SATURN_RING_OUTER_KM,
  SOLAR_BODIES,
  SOLAR_DAY_MS,
  type SolarBody,
  type SolarId,
} from './solar-bodies';

export {
  SATURN_RING_INNER_KM,
  SATURN_RING_OUTER_KM,
  SOLAR_BODIES,
  SOLAR_DAY_MS,
  type SolarBody,
  type SolarId,
};

export interface SolarVec { x: number; y: number; z: number }
export type SolarScale = 'compact' | 'distance';

// JPL mean radius 1188.3 km (ssd.jpl.nasa.gov/planets/phys_par.html).
export const PLUTO = { id: 'pluto', engine: Body.Pluto, zh: '冥王星', en: 'Pluto', color: 0xe8ad9f,
  diameter: 2377, radius: 1188.3, polar: 1188.3, tilt: 0, days: PlanetOrbitalPeriod(Body.Pluto) } as const;

const ENGINE_BY_ID: Record<SolarId | 'pluto', Body> = {
  sun: Body.Sun,
  mercury: Body.Mercury,
  venus: Body.Venus,
  earth: Body.Earth,
  mars: Body.Mars,
  jupiter: Body.Jupiter,
  saturn: Body.Saturn,
  uranus: Body.Uranus,
  neptune: Body.Neptune,
  pluto: Body.Pluto,
};
const ECL = Rotation_EQJ_ECL();
const ZERO = { x: 0, y: 0, z: 0 };

/** Fixed J2000 ecliptic, Sun at origin. +Y is ecliptic north in the Three.js scene. */
export function heliocentricSceneAU(body: SolarBody | typeof PLUTO, date: Date): SolarVec {
  if (!Number.isFinite(date.getTime())) throw new RangeError('Invalid solar system date');
  if (body.id === 'sun') return { ...ZERO };
  const v = RotateVector(ECL, HelioVector(ENGINE_BY_ID[body.id], date));
  return { x: v.x, y: v.z, z: -v.y };
}

export function distanceAU(point: SolarVec): number {
  return Math.hypot(point.x, point.y, point.z);
}

/** Compacts outer distances while keeping the same angular direction. */
export function mapSolarPosition(point: SolarVec, scale: SolarScale): SolarVec {
  if (scale === 'distance') return { ...point };
  const r = distanceAU(point);
  if (!r) return { ...ZERO };
  const factor = 6 * Math.asinh(r / .85) / r;
  return { x: point.x * factor, y: point.y * factor, z: point.z * factor };
}

/** One representative sidereal period; this is a sampled path, not a permanently fixed ellipse. */
export function sampleSolarOrbit(body: SolarBody | typeof PLUTO, centre: Date, segments = 144): SolarVec[] {
  if (!Number.isFinite(centre.getTime()) || !Number.isInteger(segments) || segments < 8 || segments > 1024) {
    throw new RangeError('Invalid orbit sample parameters');
  }
  if (!body.days) return [];
  return Array.from({ length: segments + 1 }, (_, i) =>
    heliocentricSceneAU(body, new Date(centre.getTime() + (i / segments - .5) * body.days * SOLAR_DAY_MS)));
}
