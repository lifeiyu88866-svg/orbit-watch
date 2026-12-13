import { eciToEcf, gstime, jday, sunPos } from './sgp4';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Visibility {
  /** Satellite is outside Earth's cylindrical shadow. */
  sunlit: boolean;
  /** Sun elevation at the observer, degrees (negative = below horizon). */
  observerSunElDeg: number;
  /** Sunlit satellite while the observer is in civil twilight or darker. */
  visibleLikely: boolean;
}

const EARTH_RADIUS_KM = 6378.137;
const sunCache = new Map<number, Vec3>();

/** Unit vector toward the Sun in ECI, cached per minute. */
export function sunDirectionEci(date: Date): Vec3 {
  const key = Math.floor(date.getTime() / 60_000);
  const cached = sunCache.get(key);
  if (cached) return cached;
  const { rsun } = sunPos(jday(date));
  const len = Math.hypot(rsun.x, rsun.y, rsun.z) || 1;
  const dir = { x: rsun.x / len, y: rsun.y / len, z: rsun.z / len };
  if (sunCache.size > 4096) sunCache.clear();
  sunCache.set(key, dir);
  return dir;
}

/**
 * Cylindrical-shadow eclipse test: the satellite is eclipsed when it is on
 * the night side of Earth and its perpendicular distance from the Sun-Earth
 * line is within Earth's radius. Penumbra and atmospheric refraction are
 * not modelled.
 */
export function isSunlit(positionEciKm: Vec3, sunDir: Vec3): boolean {
  const along = positionEciKm.x * sunDir.x + positionEciKm.y * sunDir.y + positionEciKm.z * sunDir.z;
  if (along >= 0) return true;
  const px = positionEciKm.x - along * sunDir.x;
  const py = positionEciKm.y - along * sunDir.y;
  const pz = positionEciKm.z - along * sunDir.z;
  return Math.hypot(px, py, pz) > EARTH_RADIUS_KM;
}

/** Sun elevation in degrees at a ground observer. */
export function observerSunElevationDeg(
  observer: { latDeg: number; lonDeg: number },
  date: Date,
  sunDirEci: Vec3 = sunDirectionEci(date),
): number {
  const ecf = eciToEcf(sunDirEci, gstime(date));
  const lat = (observer.latDeg * Math.PI) / 180;
  const lon = (observer.lonDeg * Math.PI) / 180;
  const up = {
    x: Math.cos(lat) * Math.cos(lon),
    y: Math.cos(lat) * Math.sin(lon),
    z: Math.sin(lat),
  };
  const dot = Math.max(-1, Math.min(1, ecf.x * up.x + ecf.y * up.y + ecf.z * up.z));
  return (Math.asin(dot) * 180) / Math.PI;
}

export function assessVisibility(
  positionEciKm: Vec3,
  observer: { latDeg: number; lonDeg: number },
  date: Date,
): Visibility {
  const sunDir = sunDirectionEci(date);
  const sunlit = isSunlit(positionEciKm, sunDir);
  const observerSunElDeg = observerSunElevationDeg(observer, date, sunDir);
  return {
    sunlit,
    observerSunElDeg,
    visibleLikely: sunlit && observerSunElDeg < -6,
  };
}
