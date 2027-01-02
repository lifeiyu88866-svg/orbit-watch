import { expect, it } from 'vitest';
import { cometPath, cometPosition } from '../src/orbit/comet67p';

// Separate Horizons UT vectors (ecliptic AU), including the fastest and worst sampled instants.
it('tracks 67P from aphelion through perihelion in the scene axes', () => {
  for (const [utc, x, y, z] of [
    ['2024-01-01T00:00Z', -3.96302398, -3.45847507, -.02966291],
    ['2025-01-20T00:00Z', -2.98375022, -4.86183095, -.14540425],
    ['2026-07-02T00:00Z', -.54064183, -4.81763803, -.24080118],
    ['2028-04-09T15:00Z', .63445122, 1.033612, .03094684],
    ['2030-05-18T13:45Z', -3.99509391, -3.36219384, -.02243885],
    ['2030-12-31T23:59:59.999Z', -3.55901757, -4.37649321, -.09278323],
  ] as const) {
    const p = cometPosition(Date.parse(utc))!;
    expect(Math.hypot(p.x - x, -p.z - y, p.y - z)).toBeLessThan(.00001);
  }
});

it('ends the arc at the UTC limits without repeating or extrapolating', () => {
  const a = Date.UTC(2024, 0), b = Date.UTC(2031, 0);
  for (const t of [a - 1, b, NaN]) expect(cometPosition(t)).toBeUndefined();
  const path = cometPath();
  expect(path[0]).toEqual(cometPosition(a));
  expect(path.at(-1)).toEqual(cometPosition(b - 1));
  expect(path.every(p => Number.isFinite(p.x + p.y + p.z))).toBe(true);
});
