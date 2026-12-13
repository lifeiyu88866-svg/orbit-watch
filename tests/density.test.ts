import { describe, expect, it } from 'vitest';
import { binDensity } from '../src/orbit/density';

describe('satellite density bins', () => {
  it('counts positions that share a cell and drops empty or invalid ones', () => {
    const cells = binDensity(
      [
        { lat: 12, lon: 10 },
        { lat: 19, lon: 15 },
        { lat: -5, lon: 190 },
        { lat: Number.NaN, lon: 0 },
      ],
      10,
      10,
    );
    const tropic = cells.find((cell) => cell.lat0 === 10 && cell.lon0 === 10);
    expect(tropic?.count).toBe(2);
    const wrapped = cells.find((cell) => cell.lon0 === -170);
    expect(wrapped?.count).toBe(1);
    expect(cells.reduce((sum, cell) => sum + cell.count, 0)).toBe(3);
  });
});
