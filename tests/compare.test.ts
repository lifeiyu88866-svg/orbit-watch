import { describe, expect, it } from 'vitest';
import { compareOrbits, type OrbitSnapshot } from '../src/orbit/compare';

function row(partial: Partial<OrbitSnapshot> & Pick<OrbitSnapshot, 'id' | 'name'>): OrbitSnapshot {
  return {
    inclinationDeg: 51.6,
    periodMin: 92,
    apoKm: 420,
    periKm: 415,
    eccentricity: 0.0004,
    altKm: 418,
    latDeg: 10,
    lonDeg: 20,
    epochMs: 1,
    origin: 'bundled',
    ...partial,
  };
}

describe('orbit comparison', () => {
  it('reports inclination, period, and altitude differences and leaves a missing altitude blank', () => {
    const result = compareOrbits([
      row({ id: 1, name: 'A', inclinationDeg: 51.6, periodMin: 92.8, altKm: 420 }),
      row({ id: 2, name: 'B', inclinationDeg: 98.7, periodMin: 100, altKm: null }),
    ]);
    expect(result.pairs).toHaveLength(1);
    expect(result.pairs[0].dInclinationDeg).toBeCloseTo(51.6 - 98.7, 6);
    expect(result.pairs[0].dPeriodMin).toBeCloseTo(92.8 - 100, 6);
    expect(result.pairs[0].dAltKm).toBeNull();
  });
});
