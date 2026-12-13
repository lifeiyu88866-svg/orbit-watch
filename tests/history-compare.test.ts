import { describe, expect, it } from 'vitest';
import { requestHistoricalElements, separationKm, singleElementDelta } from '../src/orbit/history-compare';
import type { StateVector } from '../src/orbit/propagate';

const state = (lat: number, lon: number, alt = 400): StateVector => ({
  latDeg: lat,
  lonDeg: lon,
  altKm: alt,
  speedKms: 7.6,
});

describe('historical element comparison', () => {
  it('does not invent elements when the public history URLs fail', async () => {
    const load = await requestHistoricalElements(25544, (async () =>
      new Response('<html>request form</html>', { status: 404 })) as typeof fetch);
    expect(load.elements).toHaveLength(0);
    expect(load.basis).toBe('current-element-set-only');
    expect(load.attempts.every((attempt) => attempt.ok === false)).toBe(true);
  });

  it('keeps element sets only when the response is a real list', async () => {
    const body = JSON.stringify([
      { OBJECT_NAME: 'ISS', NORAD_CAT_ID: 25544, EPOCH: '2026-01-01T00:00:00.000000' },
      { OBJECT_NAME: 'ISS', NORAD_CAT_ID: 25544, EPOCH: '2026-02-01T00:00:00.000000' },
    ]);
    let calls = 0;
    const load = await requestHistoricalElements(25544, (async () => {
      calls += 1;
      return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch);
    expect(calls).toBeGreaterThan(0);
    expect(load.basis).toBe('historical-element-sets');
    expect(load.elements).toHaveLength(4);
  });

  it('labels a one-set altitude change as the same element set', () => {
    const delta = singleElementDelta(state(0, 0, 400), { ...state(1, 2, 410), speedKms: 7.5 });
    expect(delta.basis).toBe('current-element-set-only');
    expect(delta.dAltKm).toBeCloseTo(10, 6);
    expect(delta.note).toMatch(/not a comparison of two published element sets/);
  });

  it('measures zero separation for the same state and about 111 km per degree of latitude', () => {
    expect(separationKm(state(0, 0, 0), state(0, 0, 0))).toBeCloseTo(0, 6);
    const km = separationKm(state(0, 0, 0), state(1, 0, 0));
    expect(km).toBeGreaterThan(110);
    expect(km).toBeLessThan(112);
  });
});
