import {describe, expect, it} from 'vitest';
import { distanceAU, heliocentricSceneAU, mapSolarPosition, sampleSolarOrbit, PLUTO, SOLAR_BODIES, type SolarId } from '../src/orbit/solar-system';

const date = new Date('2026-12-14T09:00:00Z');
const get = (id: SolarId) => SOLAR_BODIES.find((b) => b.id === id)!;

describe('solar system scene data', () => {
  it('lists the Sun and eight planets in orbital order', () => {
    expect(SOLAR_BODIES.map((body) => body.id))
      .toEqual(['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']);
    expect(heliocentricSceneAU(get('sun'), date)).toEqual({x:0,y:0,z:0});
  });

  it('matches the JPL Pluto centre and samples its distant orbit throughout the UTC range', () => {
    // JPL DE440s (9 - 10) + PLU060 (999 relative to 9), J2000 ecliptic AU.
    const p = heliocentricSceneAU(PLUTO, new Date('2026-12-14T09:02Z'));
    expect(Math.hypot(p.x - 20.16321296, -p.z + 29.29064142, p.y + 2.69744975)).toBeLessThan(.002);
    for (const year of [1957, 2100]) {
      const path = sampleSolarOrbit(PLUTO, new Date(Date.UTC(year, 0))).map(distanceAU);
      expect(Math.min(...path)).toBeGreaterThan(29);
      expect(Math.max(...path)).toBeGreaterThan(49);
      expect(Math.max(...path)).toBeLessThan(50);
    }
  });

  it('computes finite heliocentric distances in AU in a solar-centred frame', () => {
    const radii = SOLAR_BODIES.slice(1).map((b) => distanceAU(heliocentricSceneAU(b, date)));
    expect(radii).toEqual([...radii].sort((a,b) => a-b));
    expect(radii[2]).toBeGreaterThan(.97);
    expect(radii[2]).toBeLessThan(1.03);
    expect(radii[7]).toBeGreaterThan(29);
    expect(radii[7]).toBeLessThan(31);
    const earth = heliocentricSceneAU(get('earth'), date);
    expect(Math.abs(earth.y)).toBeLessThan(.01);
  });

  it('moves planets with time, and puts the central ephemeris position on the sampled path', () => {
    const mercury = get('mercury');
    const start = heliocentricSceneAU(mercury, date);
    const later = heliocentricSceneAU(mercury, new Date(date.getTime()+86_400_000));
    expect(distanceAU({x:later.x-start.x,y:later.y-start.y,z:later.z-start.z})).toBeGreaterThan(.01);
    expect(sampleSolarOrbit(mercury, date, 64)[32]).toEqual(start);
    expect(sampleSolarOrbit(get('sun'), date)).toEqual([]);
  });

  it('separates linear AU positions from a compressed radial display without changing bearing', () => {
    const pos = {x:10,y:3,z:-8};
    const mapped = mapSolarPosition(pos, 'compact');
    const farther = mapSolarPosition({x:30,y:9,z:-24}, 'compact');
    expect(mapSolarPosition(pos,'distance')).toEqual(pos);
    expect(mapped.y/mapped.x).toBeCloseTo(.3);
    expect(mapped.z/mapped.x).toBeCloseTo(-.8);
    expect(distanceAU(farther)/distanceAU(mapped)).toBeLessThan(3);
    expect(mapSolarPosition({x:0,y:0,z:0},'compact')).toEqual({x:0,y:0,z:0});
  });
});
