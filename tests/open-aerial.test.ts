import {describe, expect, it} from 'vitest';
import {AERIAL, aerialPlan, regionalAerialAt} from '../src/scene/open-aerial';
import {mercatorPixel, TILE_SIZE} from '../src/scene/imagery-tiles';

function planAt(lat: number, lon: number, z: number) {
  const p = mercatorPixel(lat, lon, z);
  return aerialPlan(z, Math.floor(p.x / TILE_SIZE), Math.floor(p.y / TILE_SIZE));
}

describe('open regional aerial imagery', () => {
  it('prefers the free local sources only in matching regions', () => {
    expect(regionalAerialAt(52.3728, 4.8936)).toBe('nl');
    expect(regionalAerialAt(47.3712, 8.5423)).toBe('ch');
    expect(regionalAerialAt(40.4169, -3.7035)).toBe('es');
    expect(regionalAerialAt(1.2868, 103.8545)).toBeNull();
    expect(regionalAerialAt(40.7128, -74.006)).toBeNull();
    expect(planAt(1.2868, 103.8545, 19).every(({provider}) => provider === 'esri')).toBe(true);
  });

  it('uses each published tile matrix and retains correctly offset global fallback', () => {
    const nl = planAt(52.3728, 4.8936, 21);
    expect(nl[0].provider).toBe('nl');
    expect(new URL(nl[0].url).searchParams.get('TILEMATRIX')).toBe('EPSG:3857:21');
    const fallback = nl.find((candidate) => candidate.provider === 'esri');
    expect(fallback?.crop?.scale).toBe(4);
    expect(fallback?.crop?.z).toBe(19);

    const ch = planAt(47.3712, 8.5423, 20);
    expect(ch[0].url).toMatch(/swissimage\/default\/current\/3857\/20\/\d+\/\d+\.jpeg$/);
    const es = planAt(40.4169, -3.7035, 20);
    expect(new URL(es[0].url).searchParams.get('TILEMATRIXSET')).toBe('GoogleMapsCompatible');
    expect(Object.values(AERIAL).filter((source) => source.open)).toHaveLength(3);
  });

  it('does not request local high-resolution tiles at a country-scale zoom', () => {
    expect(planAt(52.37, 4.89, 13).every(({provider}) => provider === 'esri')).toBe(true);
  });
});
