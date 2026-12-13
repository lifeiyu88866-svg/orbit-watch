import { describe, expect, it } from 'vitest';
import { assessVisibility, isSunlit, observerSunElevationDeg, sunDirectionEci } from '../src/orbit/visibility';

describe('visibility', () => {
  const sunDir = { x: 1, y: 0, z: 0 };

  it('cylindrical shadow: night side within Earth radius is eclipsed', () => {
    expect(isSunlit({ x: 7000, y: 0, z: 0 }, sunDir)).toBe(true); // day side
    expect(isSunlit({ x: -7000, y: 0, z: 0 }, sunDir)).toBe(false); // behind Earth
    expect(isSunlit({ x: -7000, y: 8000, z: 0 }, sunDir)).toBe(true); // beside the shadow
    expect(isSunlit({ x: -20000, y: 6000, z: 0 }, sunDir)).toBe(false); // far but inside cylinder
    expect(isSunlit({ x: 0, y: 7000, z: 0 }, sunDir)).toBe(true); // terminator plane
  });

  it('observer sun elevation: noon positive, midnight negative', () => {
    // 2026-06-21 ~04:00 UTC is local noon near lon 120E; 16:00 UTC is midnight.
    const noon = observerSunElevationDeg({ latDeg: 23.4, lonDeg: 120 }, new Date('2026-06-21T04:00:00Z'));
    const midnight = observerSunElevationDeg({ latDeg: 23.4, lonDeg: 120 }, new Date('2026-06-21T16:00:00Z'));
    expect(noon).toBeGreaterThan(60);
    expect(midnight).toBeLessThan(-40); // lat + declination - 90
  });

  it('sun direction is a unit vector and visibility combines both tests', () => {
    const date = new Date('2026-12-13T12:00:00Z');
    const dir = sunDirectionEci(date);
    expect(Math.hypot(dir.x, dir.y, dir.z)).toBeCloseTo(1, 6);
    const daySide = assessVisibility(
      { x: dir.x * 7000, y: dir.y * 7000, z: dir.z * 7000 },
      { latDeg: 0, lonDeg: 0 },
      date,
    );
    expect(daySide.sunlit).toBe(true);
    const eclipsed = assessVisibility(
      { x: -dir.x * 7000, y: -dir.y * 7000, z: -dir.z * 7000 },
      { latDeg: 0, lonDeg: 0 },
      date,
    );
    expect(eclipsed.sunlit).toBe(false);
    expect(eclipsed.visibleLikely).toBe(false);
  });
});
