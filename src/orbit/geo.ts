import type { GeoPoint } from '../types';

export const EARTH_RADIUS_KM = 6378.137;
export const MEAN_RADIUS_KM = 6371.0088;

export interface SceneVec {
  x: number;
  y: number;
  z: number;
}

/** Equirectangular sphere: +X lon 0, +Y north, −Z lon 90° E. */
export function latLonAltToScene(latDeg: number, lonDeg: number, altKm = 0, surface = 1): SceneVec {
  const radius = surface * ((EARTH_RADIUS_KM + altKm) / EARTH_RADIUS_KM);
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const cosLat = Math.cos(lat);
  return {
    x: cosLat * Math.cos(lon) * radius,
    y: Math.sin(lat) * radius,
    z: -cosLat * Math.sin(lon) * radius,
  };
}

/**
 * Whether a scene point can be seen from the camera without the Earth
 * (unit sphere at the origin) blocking the line of sight. Used when picking
 * markers so a click cannot select a satellite or station on the far side
 * of the globe through the planet.
 */
export function isVisibleFromCamera(point: SceneVec, camera: SceneVec, occluderRadius = 1): boolean {
  const dx = point.x - camera.x;
  const dy = point.y - camera.y;
  const dz = point.z - camera.z;
  const lengthSq = dx * dx + dy * dy + dz * dz;
  if (lengthSq === 0) return false;
  const t = Math.max(0, Math.min(1, -(camera.x * dx + camera.y * dy + camera.z * dz) / lengthSq));
  if (t >= 1) return true;
  const cx = camera.x + dx * t;
  const cy = camera.y + dy * t;
  const cz = camera.z + dz * t;
  return Math.hypot(cx, cy, cz) >= occluderRadius * 0.999;
}

/**
 * Next renderer pixel ratio given the recent average frame time. Drops in
 * steps when frames stay slow (fill-rate bound), recovers slowly when there
 * is clear headroom, and never exceeds the display ratio cap.
 */
export function adaptivePixelRatio(current: number, frameMs: number, maxRatio: number): number {
  if (frameMs > 34 && current > 0.6) return Math.max(0.6, current - 0.25);
  if (frameMs < 17 && current < maxRatio) return Math.min(maxRatio, current + 0.25);
  return current;
}

export function wrapLon(lonDeg: number): number {
  let lon = lonDeg;
  while (lon > 180) lon -= 360;
  while (lon < -180) lon += 360;
  return lon;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * MEAN_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function centralAngleDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  return (haversineKm(lat1, lon1, lat2, lon2) / MEAN_RADIUS_KM) * (180 / Math.PI);
}

/** Split a track where consecutive samples are too far apart to be one line segment. */
export function splitTrack(points: { lat: number; lon: number }[], maxAngleDeg = 25): { lat: number; lon: number }[][] {
  if (points.length === 0) return [];
  const segs: { lat: number; lon: number }[][] = [[points[0]]];
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const next = points[i];
    if (centralAngleDeg(prev.lat, prev.lon, next.lat, next.lon) > maxAngleDeg) segs.push([next]);
    else segs[segs.length - 1].push(next);
  }
  return segs.filter((segment) => segment.length >= 2);
}

export function groundCircle(latDeg: number, lonDeg: number, radiusKm: number, segments = 96): GeoPoint[] {
  const ang = radiusKm / MEAN_RADIUS_KM;
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const points: GeoPoint[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const bearing = (i / segments) * Math.PI * 2;
    const lat2 = Math.asin(
      Math.sin(lat) * Math.cos(ang) + Math.cos(lat) * Math.sin(ang) * Math.cos(bearing),
    );
    const lon2 =
      lon +
      Math.atan2(
        Math.sin(bearing) * Math.sin(ang) * Math.cos(lat),
        Math.cos(ang) - Math.sin(lat) * Math.sin(lat2),
      );
    points.push({ lat: (lat2 * 180) / Math.PI, lon: wrapLon((lon2 * 180) / Math.PI), altKm: 0 });
  }
  return points;
}

export function footprintRing(latDeg: number, lonDeg: number, altKm: number, segments = 96): GeoPoint[] {
  if (altKm <= 1) return [];
  const ratio = EARTH_RADIUS_KM / (EARTH_RADIUS_KM + altKm);
  if (ratio >= 1) return [];
  const rho = Math.acos(ratio);
  const arcKm = MEAN_RADIUS_KM * rho;
  return groundCircle(latDeg, lonDeg, arcKm, segments);
}

export function finiteNum(raw: unknown, maxAbs = Infinity): number | null {
  if (raw === null || raw === '' || typeof raw === 'boolean') return null;
  const n = Number(raw);
  return Number.isFinite(n) && Math.abs(n) <= maxAbs ? n : null;
}

export function finiteLatLon(rawLat: unknown, rawLon: unknown): [number, number] | null {
  const lat = finiteNum(rawLat, 90);
  const lon = finiteNum(rawLon, 180);
  return lat !== null && lon !== null ? [lat, lon] : null;
}
