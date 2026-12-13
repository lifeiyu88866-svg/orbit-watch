import { describe, expect, it } from 'vitest';
import { observationPlan } from '../src/orbit/plan';
import { runForecast, runPlan } from '../src/orbit/plan-run';
import fallback from '../public/data/fallback-omm.json';
import type { Pass } from '../src/types';

const pass: Pass = {
  kind: 'pass',
  riseMs: 1_000,
  riseExact: true,
  culminationMs: 2_000,
  setMs: 3_000,
  setExact: true,
  durationSec: 2,
  maxElevationDeg: 40,
  azimuthDeg: 180,
  minGroundKm: 100,
  inProgress: false,
  sunlit: true,
  observerSunElDeg: -12,
  visibleLikely: true,
};

describe('observation plan', () => {
  it('does not invent a plan when no observer is set', () => {
    const plan = observationPlan({
      observerLabel: null,
      nowMs: 0,
      windowHours: 24,
      minElevationDeg: 10,
      mode: 'sky',
      items: [{ noradId: 25544, name: 'ISS', origin: 'bundled', epochMs: 0, ageHours: 1, passes: [pass] }],
    });
    expect(plan.rows).toHaveLength(0);
    expect(plan.assumptions.join(' ')).toMatch(/not a guarantee/);
  });

  it('keeps the computed pass times and the element epoch', () => {
    const plan = observationPlan({
      observerLabel: '北京',
      nowMs: 500,
      windowHours: 24,
      minElevationDeg: 10,
      mode: 'sky',
      items: [{ noradId: 25544, name: 'ISS', origin: 'live', epochMs: 42, ageHours: 3.5, passes: [pass] }],
    });
    expect(plan.rows).toHaveLength(1);
    expect(plan.rows[0].riseMs).toBe(1_000);
    expect(plan.rows[0].maxElevationDeg).toBe(40);
    expect(plan.rows[0].epochMs).toBe(42);
    expect(plan.rows[0].origin).toBe('live');
  });
});

describe('runPlan pipeline', () => {
  it('predicts geometric passes from element sets (worker and fallback share it)', () => {
    const iss = fallback.satellites.find((row) => Number(row.omm.NORAD_CAT_ID) === 25544);
    if (!iss) throw new Error('ISS missing from fallback');
    const epochMs = Date.parse(`${iss.omm.EPOCH}Z`);
    const plan = runPlan(
      [{ noradId: 25544, name: 'ISS', origin: 'fallback', epochMs, omm: iss.omm as never }],
      {
        observer: { latDeg: 39.9, lonDeg: 116.4, heightKm: 0.05 },
        observerLabel: 'Beijing',
        startMs: epochMs,
        windowHours: 24,
        mode: 'sky',
        minElevationDeg: 10,
        radiusKm: 2000,
      },
    );
    expect(plan.assumptions.join(' ')).toMatch(/not a guarantee/);
    expect(plan.rows.length).toBeGreaterThan(0);
    expect(plan.rows[0].noradId).toBe(25544);
    expect(plan.rows[0].maxElevationDeg).toBeGreaterThanOrEqual(10);
  });
});

describe('runForecast pipeline', () => {
  it('forecasts passes for one satellite from its element set', () => {
    const iss = fallback.satellites.find((row) => Number(row.omm.NORAD_CAT_ID) === 25544);
    if (!iss) throw new Error('ISS missing from fallback');
    const epochMs = Date.parse(`${iss.omm.EPOCH}Z`);
    const forecast = runForecast(
      { noradId: 25544, name: 'ISS', origin: 'fallback', epochMs, omm: iss.omm as never },
      {
        observer: { latDeg: 39.9, lonDeg: 116.4, heightKm: 0.05 },
        observerLabel: 'Beijing',
        startMs: epochMs,
        windowHours: 72,
        mode: 'sky',
        minElevationDeg: 10,
        radiusKm: 2000,
      },
    );
    expect(forecast.ok).toBe(true);
    expect(forecast.passes.length).toBeGreaterThan(0);
    expect(forecast.stepSec).toBe(15);
  });
});

describe('plan assumptions language', () => {
  it('localizes the assumptions', () => {
    const plan = observationPlan({
      observerLabel: '北京',
      nowMs: 0,
      windowHours: 24,
      minElevationDeg: 10,
      mode: 'sky',
      items: [],
      lang: 'zh',
    });
    expect(plan.assumptions.join(' ')).toMatch(/不保证能看见/);
    expect(plan.assumptions.join(' ')).not.toMatch(/guarantee/);
  });
});
