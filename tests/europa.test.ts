import { expect, it } from 'vitest';
import { europaPath, europaPosition, projectEuropa } from '../src/orbit/europa';

// Horizons 502 relative to 500@599, geometric ICRF km. See docs/SOLAR_ATLAS.md.
it('tracks Europa in all four quadrants and at the largest sampled residuals', () => {
  for (const [utc, x, y, z] of [
    ['2020-01-01T00:00Z', -664997.592, -32985.903, -31567.028],
    ['2023-02-02T12:00Z', -181647.456, 579076.774, 271439.669],
    ['2026-01-01T00:00Z', 83487.239, -606582.232, -283767.232],
    ['2026-01-02T00:00Z', 629308.379, 189259.286, 103763.557],
    ['2026-01-03T00:00Z', -352459.965, 518450.345, 236003.842],
    ['2026-01-04T00:00Z', -502848.218, -406047.918, -202927.888],
    ['2032-10-31T00:00Z', -422076.508, 479146.836, 219387.136],
    ['2035-12-31T23:59:59.999Z', 357331.839, 518825.609, 248257.295],
  ] as const) {
    const p = europaPosition(Date.parse(utc))!;
    expect(Math.hypot(p.x - x, p.y - y, p.z - z)).toBeLessThan(225);
    expect(Math.abs(Math.hypot(p.x, p.y, p.z) - Math.hypot(x, y, z))).toBeLessThan(91);
  }
});

it('projects a linear, +Y-up XY chart and keeps edge samples in range', () => {
  expect(projectEuropa({ x: 200000, y: 80000 })).toEqual([25, -10]);
  const a = Date.UTC(2020, 0), b = Date.UTC(2036, 0) - 1;
  for (const t of [a - 1, b + 1, NaN]) {
    expect(europaPosition(t)).toBeUndefined();
    expect(europaPath(t)).toBe('');
  }
  expect(europaPath(a).split(' ')[0]).toBe(projectEuropa(europaPosition(a)!).join(','));
  expect(europaPath(b).split(' ').at(-1)).toBe(projectEuropa(europaPosition(b)!).join(','));
});
