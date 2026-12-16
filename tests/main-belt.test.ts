import { expect, it } from 'vitest';
import { beltPosition, MAIN_BELT } from '../src/orbit/main-belt';
import { distanceAU } from '../src/orbit/solar-system';

// Independent numerical reference, Sun-centred type 2 SPK segments 2000001/2000004.
// https://ssd.jpl.nasa.gov/ftp/eph/small_bodies/asteroids_de441/sb441-n16.bsp
// UTC + 69.184 s ≈ TDB. Rotate J2000 equatorial XYZ by ε = 84381.448″ into ecliptic AU.
it('tracks JPL vectors near epoch and away from it, including ecliptic latitude', () => {
  for (const [utc, ceres, vesta, tolerance] of [
    ['2025-01-01T00:00Z', [2.17698159,-1.97632899,-.46359917], [-2.25058056,-.17567992,.27926415], .0013],
    ['2026-06-09T00:00Z', [1.41489811,2.36959897,-.18564057], [2.26903094,-.54404320,-.26014582], .000002],
    ['2026-12-14T09:02Z', [-.50128197,2.56563910,.17355946], [2.05188612,1.42368288,-.29211466], .00015],
    ['2027-12-31T00:00Z', [-2.45823504,-.72222239,.42955959], [-1.35676510,2.08743552,.10325796], .003],
  ] as const) {
    MAIN_BELT.forEach((b, j) => {
      const p = beltPosition(b, new Date(utc));
      const [x, y, z] = j ? vesta : ceres;
      expect(Math.hypot(p.x - x, -p.z - y, p.y - z)).toBeLessThan(tolerance);
    });
  }
});

it('stays within perihelion and aphelion even when extrapolating', () => {
  for (const b of MAIN_BELT) for (let year = 1957; year <= 2100; year++) {
    const r = distanceAU(beltPosition(b, new Date(Date.UTC(year, 0, 1))));
    expect(r).toBeGreaterThanOrEqual(b.a * (1 - b.e));
    expect(r).toBeLessThanOrEqual(b.a * (1 + b.e));
  }
});
