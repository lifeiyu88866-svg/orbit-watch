import { expect, it } from 'vitest';
import { plutoCharon } from '../src/orbit/charon';

// Independent Horizons checkpoints, geometric ICRF XYZ in km, 999 then 901 relative to 9.
it('tracks both centers and their 3D separation at different phases of the 2026 fit', () => {
  for (const [time, ...v] of [
    ['2026-01-01T00:00Z', -1104.573, -784.181, 1645.406, 9050.159, 6424.815, -13483.211],
    ['2026-01-02T12:00Z', 1000.769, 1155.768, 1485.467, -8200.058, -9470.229, -12172.597],
    ['2026-02-03T18:00Z', 1319.851, 1374.241, 956.300, -10813.497, -11259.191, -7835.515],
    ['2026-03-06T06:00Z', -625.657, -281.680, 2018.145, 5127.409, 2309.147, -16534.455],
    ['2026-03-22T18:00Z', -174.885, -472.963, -2070.896, 1431.973, 3874.204, 16966.967],
    ['2026-06-23T18:00Z', 739.112, 952.494, 1758.192, -6055.911, -7804.150, -14404.973],
    ['2026-12-15T06:00Z', 934.472, 599.439, -1819.691, -7657.162, -4912.290, 14907.898],
    ['2026-12-31T23:59:59.999Z', 204.166, 499.028, 2062.549, -1672.185, -4087.982, -16898.167],
  ] as const) {
    const p = plutoCharon(Date.parse(time))!;
    const distance = (a: number[], offset: number) => Math.hypot(...a.map((n, i) => n - v[i + offset]));
    expect(distance(p.pluto, 0)).toBeLessThan(.9);
    expect(distance(p.charon, 3)).toBeLessThan(5.81);
    expect(Math.abs(p.separation - distance(v.slice(0, 3), 3))).toBeLessThan(3.17);
  }
});

it('limits the diagram to 2026 UTC', () => {
  for (const ms of [Date.UTC(2026, 0) - 1, Date.UTC(2027, 0), NaN]) expect(plutoCharon(ms)).toBeUndefined();
});
