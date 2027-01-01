import {
  degreesLat,
  degreesLong,
  eciToGeodetic,
  gstime,
  json2satrec,
  propagate,
  type OMMJsonObject,
  type SatRec,
} from './sgp4';
import type { GeoPoint, Omm } from '../types';
import { splitTrack } from './geo';

export interface StateVector {
  latDeg: number;
  lonDeg: number;
  altKm: number;
  speedKms: number;
}

export function isVec(value: unknown): value is { x: number; y: number; z: number } {
  if (!value || typeof value !== 'object') return false;
  const vec = value as { x?: unknown; y?: unknown; z?: unknown };
  return (
    typeof vec.x === 'number' &&
    typeof vec.y === 'number' &&
    typeof vec.z === 'number' &&
    Number.isFinite(vec.x) &&
    Number.isFinite(vec.y) &&
    Number.isFinite(vec.z)
  );
}

export function satrecFromOmm(omm: Omm): SatRec {
  return json2satrec(omm as OMMJsonObject);
}

export function propagateState(satrec: SatRec, date: Date, gmst = gstime(date)): StateVector | null {
  const pv = propagate(satrec, date);
  if (!pv || !isVec(pv.position) || !isVec(pv.velocity)) return null;
  if (satrec.error) return null;
  const geo = eciToGeodetic(pv.position, gmst);
  const altKm = geo.height;
  if (!Number.isFinite(altKm) || altKm < -10) return null;
  return {
    latDeg: degreesLat(geo.latitude),
    lonDeg: degreesLong(geo.longitude),
    altKm,
    speedKms: Math.hypot(pv.velocity.x, pv.velocity.y, pv.velocity.z),
  };
}

export interface OrbitPaths {
  ellipse: GeoPoint[];
  ground: GeoPoint[][];
  footprintLat: number;
  footprintLon: number;
  footprintAltKm: number;
}

/** Inertial ellipse at the current GMST, plus the ground track over one revolution. */
export function sampleOrbit(satrec: SatRec, when: Date, periodMin: number): OrbitPaths | null {
  const steps = 180;
  const periodMs = periodMin * 60 * 1000;
  const gmstNow = gstime(when);
  const ellipse: GeoPoint[] = [];
  const ground: GeoPoint[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = new Date(when.getTime() - periodMs / 2 + (periodMs * i) / steps);
    const pv = propagate(satrec, t);
    if (!pv || !isVec(pv.position) || satrec.error) continue;
    const fixed = eciToGeodetic(pv.position, gmstNow);
    ellipse.push({
      lat: degreesLat(fixed.latitude),
      lon: degreesLong(fixed.longitude),
      altKm: fixed.height,
    });
    const own = eciToGeodetic(pv.position, gstime(t));
    ground.push({
      lat: degreesLat(own.latitude),
      lon: degreesLong(own.longitude),
      altKm: 0,
    });
  }
  const now = propagateState(satrec, when);
  if (ellipse.length < 10 || !now) return null;
  return {
    ellipse,
    ground: splitTrack(ground, 25).map((segment) => segment.map((point) => ({ ...point, altKm: 0 }))),
    footprintLat: now.latDeg,
    footprintLon: now.lonDeg,
    footprintAltKm: now.altKm,
  };
}
