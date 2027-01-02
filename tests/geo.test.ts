import { describe, expect, it } from 'vitest';
import { adaptivePixelRatio, centralAngleDeg, finiteLatLon, finiteNum, footprintRing, haversineKm, isVisibleFromCamera, latLonAltToScene, splitTrack } from '../src/orbit/geo';
import { solarDeclinationDeg } from '../src/orbit/sun';

describe('scene mapping', () => {
  it('puts longitude 0 on +X, the north pole on +Y, and longitude 90E on -Z', () => {
    const prime = latLonAltToScene(0, 0, 0);
    const north = latLonAltToScene(90, 0, 0);
    const east = latLonAltToScene(0, 90, 0);
    expect(prime.x).toBeCloseTo(1, 5);
    expect(prime.y).toBeCloseTo(0, 5);
    expect(prime.z).toBeCloseTo(0, 5);
    expect(north.y).toBeCloseTo(1, 5);
    expect(north.x).toBeCloseTo(0, 5);
    expect(east.z).toBeCloseTo(-1, 5);
    expect(east.x).toBeCloseTo(0, 5);
  });

  it('keeps a dateline-crossing track in one segment and splits a large gap', () => {
    const across = splitTrack([
      { lat: 0, lon: 170 },
      { lat: 0, lon: 179 },
      { lat: 0, lon: -179 },
      { lat: 0, lon: -170 },
    ]);
    expect(across).toHaveLength(1);
    expect(across[0]).toHaveLength(4);
    expect(centralAngleDeg(0, 179, 0, -179)).toBeLessThan(3);
    expect(splitTrack([{ lat: 0, lon: 0 }, { lat: 0, lon: 80 }])).toHaveLength(0);
  });

  it('measures about 111 km per degree of latitude', () => {
    const km = haversineKm(39.9075, 116.39723, 40.9075, 116.39723);
    expect(km).toBeGreaterThan(110);
    expect(km).toBeLessThan(112);
  });

  it('draws an ISS-altitude footprint near the geometric horizon', () => {
    const ring = footprintRing(0, 0, 420, 16);
    expect(ring.length).toBeGreaterThan(8);
    const arc = haversineKm(0, 0, ring[0].lat, ring[0].lon);
    const expected = 6371.0088 * Math.acos(6378.137 / (6378.137 + 420));
    expect(Math.abs(arc - expected)).toBeLessThan(40);
  });
});

describe('marker visibility', () => {
  it('rejects points on the far side of the globe', () => {
    const camera = { x: 0, y: 0, z: 2.4 };
    expect(isVisibleFromCamera({ x: 0, y: 0, z: 1.008 }, camera)).toBe(true);
    expect(isVisibleFromCamera({ x: 0, y: 0, z: -1.008 }, camera)).toBe(false);
    // A satellite past the limb at altitude is still visible if the line of
    // sight clears the sphere; a low one at the same angle is occluded.
    expect(isVisibleFromCamera({ x: 1.3, y: 0, z: -0.2 }, camera)).toBe(true);
    expect(isVisibleFromCamera({ x: 1.05, y: 0, z: -0.1 }, camera)).toBe(false);
    expect(isVisibleFromCamera({ x: 0.2, y: 0, z: -1.04 }, camera)).toBe(false);
  });
});

describe('adaptive pixel ratio', () => {
  it('drops under sustained slow frames and recovers with headroom', () => {
    expect(adaptivePixelRatio(1.75, 80, 1.75)).toBe(1.5);
    expect(adaptivePixelRatio(0.75, 80, 1.75)).toBe(0.6);
    expect(adaptivePixelRatio(0.6, 80, 1.75)).toBe(0.6);
    expect(adaptivePixelRatio(1, 16, 1.75)).toBe(1.25);
    expect(adaptivePixelRatio(1.75, 16, 1.75)).toBe(1.75);
    expect(adaptivePixelRatio(1.25, 33, 1.75)).toBe(1.25);
  });
});

describe('sun direction', () => {
  it('puts the sun south of the equator in December and north in June', () => {
    expect(solarDeclinationDeg(new Date('2026-12-12T12:00:00Z'))).toBeLessThan(-15);
    expect(solarDeclinationDeg(new Date('2026-06-21T12:00:00Z'))).toBeGreaterThan(15);
  });
});

describe('coordinate bounds helpers', () => {
  it('rejects null, empty, boolean, non-finite, and out-of-range values', () => {
    expect(finiteNum('42')).toBe(42);
    expect(finiteNum(0)).toBe(0);
    expect(finiteNum(null)).toBeNull();
    expect(finiteNum('')).toBeNull();
    expect(finiteNum(false)).toBeNull();
    expect(finiteNum(Number.POSITIVE_INFINITY)).toBeNull();
    expect(finiteNum(91, 90)).toBeNull();
    expect(finiteLatLon(90, -180)).toEqual([90, -180]);
    expect(finiteLatLon(-90.1, 0)).toBeNull();
    expect(finiteLatLon(0, 180.1)).toBeNull();
    expect(finiteLatLon('', 10)).toBeNull();
  });
});
