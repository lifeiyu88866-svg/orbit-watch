/**
 * Geocentric ephemeris, not live telemetry. See Astronomy Engine's JS reference:
 * https://github.com/cosinekitty/astronomy/blob/master/source/js/README.md
 *
 * GeoMoon and GeoVector use the J2000 mean equator (EQJ). Transform them to
 * the true equator of date (EQD) before applying Greenwich apparent sidereal
 * time. Mixing J2000 with sidereal time directly would displace the surface
 * longitudes. This display is for visualization, not precision navigation.
 */
import {
  Body, GeoMoon, GeoVector, Illumination, KM_PER_AU, MakeTime, MoonPhase,
  RotateVector, RotationAxis, Rotation_EQJ_EQD, SearchMoonPhase, SiderealTime,
  Vector, type AstroTime,
} from 'astronomy-engine';
import { EARTH_RADIUS_KM, type SceneVec } from './geo';

const DAY_MS = 86_400_000;
const SIDEREAL_MONTH_DAYS = 27.321661;
const DEG = Math.PI / 180;

export interface LunarSystem {
  /** Geocentric vector, scaled so Earth's equatorial radius is one. */
  moon: SceneVec;
  /** Unit direction from Earth toward the Sun. */
  sunDirection: SceneVec;
  /** Unit vectors for the Moon's IAU north pole and lat/lon 0°,0°. */
  moonNorth: SceneVec;
  moonPrime: SceneVec;
  moonDistanceKm: number;
  /** Fraction of the geocentric disc illuminated; excludes eclipses. */
  illumination: number;
  /** Elapsed days since the preceding new Moon, not a scaled phase angle. */
  ageDays: number;
  /** Relative ecliptic longitude in [0, 360): 0 new, 90 first quarter, 180 full. */
  elongationDeg: number;
}

function timeAt(date: Date): AstroTime {
  if (!Number.isFinite(date.getTime())) throw new RangeError('Expected a valid lunar ephemeris date');
  return MakeTime(date);
}

/** Greenwich apparent sidereal angle in radians, positive eastward. */
export function lunarFrameRotation(date: Date): number {
  return SiderealTime(timeAt(date)) * 15 * DEG;
}

function fixedFrame(time: AstroTime) {
  const eqd = Rotation_EQJ_EQD(time);
  const theta = SiderealTime(time) * 15 * DEG;
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return (value: Vector, factor = 1): SceneVec => {
    const v = RotateVector(eqd, value);
    return {
      x: (c * v.x + s * v.y) * factor,
      y: v.z * factor,
      z: (s * v.x - c * v.y) * factor,
    };
  };
}

// The current lunation is normally reused for many simulation frames. Both
// boundaries are checked so backward playback and jumps across new Moon work.
let lunation: { start: number; end: number } | undefined;

function lunarAge(time: AstroTime): number {
  if (!lunation || time.ut < lunation.start || time.ut >= lunation.end) {
    const prev = SearchMoonPhase(0, time, -32);
    if (prev == null) throw new RangeError('No preceding new Moon');
    const next = SearchMoonPhase(0, prev.AddDays(1), 32);
    if (next == null) throw new RangeError('No following new Moon');
    lunation = { start: prev.ut, end: next.ut };
  }
  return Math.max(0, time.ut - lunation.start);
}

export function lunarSystemAt(date: Date): LunarSystem {
  const time = timeAt(date);
  const fixed = fixedFrame(time);
  const moon = GeoMoon(time);
  const sun = GeoVector(Body.Sun, time, true);
  const axis = RotationAxis(Body.Moon, time);
  const ra = axis.ra * 15 * DEG;
  const dec = axis.dec * DEG;
  const w = (axis.spin % 360) * DEG;
  // The IAU spin W is measured from the ascending node of the lunar equator
  // on the J2000 equator. Its unit vector is (-sin RA, cos RA, 0). Rotate
  // that vector around the north pole by W to recover the prime meridian.
  const prime = new Vector(
    -Math.sin(ra) * Math.cos(w) - Math.cos(ra) * Math.sin(dec) * Math.sin(w),
    Math.cos(ra) * Math.cos(w) - Math.sin(ra) * Math.sin(dec) * Math.sin(w),
    Math.cos(dec) * Math.sin(w),
    time,
  );
  return {
    moon: fixed(moon, KM_PER_AU / EARTH_RADIUS_KM),
    sunDirection: fixed(sun, 1 / sun.Length()),
    moonNorth: fixed(axis.north),
    moonPrime: fixed(prime),
    moonDistanceKm: moon.Length() * KM_PER_AU,
    illumination: Illumination(Body.Moon, time).phase_fraction,
    elongationDeg: MoonPhase(time),
    ageDays: lunarAge(time),
  };
}

/**
 * Trace one sidereal month, centered on the requested instant. All samples
 * are expressed in the SAME Earth-fixed basis, frozen at that instant.
 * This is a path, not a closed Kepler ellipse; use a Line, not LineLoop.
 * Between resamples rotate it about scene +Y by GAST(sample) - GAST(now).
 */
export function lunarOrbitAt(date: Date, segments = 128): SceneVec[] {
  if (!Number.isInteger(segments) || segments < 2 || segments > 4096) {
    throw new RangeError('Expected 2–4096 lunar orbit segments');
  }
  const fixed = fixedFrame(timeAt(date));
  return Array.from({ length: segments + 1 }, (_, index) => {
    const deltaMs = SIDEREAL_MONTH_DAYS * DAY_MS * (index / segments - 0.5);
    return fixed(GeoMoon(new Date(date.getTime() + deltaMs)), KM_PER_AU / EARTH_RADIUS_KM);
  });
}
