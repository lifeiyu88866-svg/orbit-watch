import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { groundProjection } from '../src/orbit/groundtrack';
import { propagateState, satrecFromOmm } from '../src/orbit/propagate';
import type { Omm } from '../src/types';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

describe('ground projection', () => {
  it('puts the ISS subsatellite point on the surface and moves it with the clock', () => {
    const doc = JSON.parse(readFileSync(resolve(root, 'public/data/fallback-omm.json'), 'utf8')) as {
      satellites: { omm: Omm }[];
    };
    const iss = doc.satellites.find((item) => Number(item.omm.NORAD_CAT_ID) === 25544)!.omm;
    const satrec = satrecFromOmm(iss);
    const when = new Date(Date.parse(`${iss.EPOCH}Z`));
    const projection = groundProjection(satrec, when, 10, 20);
    const state = propagateState(satrec, when);
    expect(projection.nadir).toBeTruthy();
    expect(projection.nadir!.altKm).toBe(0);
    expect(projection.nadir!.lat).toBeCloseTo(state!.latDeg, 6);
    expect(projection.nadir!.lon).toBeCloseTo(state!.lonDeg, 6);
    for (const segment of projection.segments) {
      for (const point of segment) expect(point.altKm).toBe(0);
    }
    const later = groundProjection(satrec, new Date(when.getTime() + 10 * 60_000), 10, 20);
    expect(later.nadir!.lon).not.toBeCloseTo(projection.nadir!.lon, 1);
  });
});
