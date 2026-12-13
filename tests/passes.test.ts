import { describe, expect, it } from 'vitest';
import { extractPasses, predictPasses } from '../src/orbit/passes';
import { asNumber, periodMinutes } from '../src/orbit/metrics';
import { satrecFromOmm } from '../src/orbit/propagate';
import type { LookSample } from '../src/types';
import { loadBundledEntries, loadCityIndex } from './helpers';
import { resolveLocal } from '../src/data/cities';

function sample(tMs: number, elDeg: number, groundKm: number): LookSample {
  return { tMs, elDeg, azDeg: 10, groundKm, rangeKm: groundKm, sunlit: true, observerSunElDeg: -12 };
}

function lerp(samples: LookSample[], t: number): LookSample {
  if (t <= samples[0].tMs) return { ...samples[0], tMs: t };
  for (let i = 1; i < samples.length; i += 1) {
    const a = samples[i - 1];
    const b = samples[i];
    if (t <= b.tMs) {
      const u = (t - a.tMs) / (b.tMs - a.tMs);
      return {
        tMs: t,
        elDeg: a.elDeg + (b.elDeg - a.elDeg) * u,
        azDeg: a.azDeg,
        groundKm: a.groundKm + (b.groundKm - a.groundKm) * u,
        rangeKm: a.rangeKm,
        sunlit: a.sunlit,
        observerSunElDeg: a.observerSunElDeg,
      };
    }
  }
  return { ...samples[samples.length - 1], tMs: t };
}

describe('pass geometry', () => {
  it('finds rise, culmination, and set from an elevation series', () => {
    const samples = [0, 10, 20, 30, 40, 50, 60].map((t, i) =>
      sample(t * 1000, [-20, -5, 15, 40, 18, -2, -15][i], 1000),
    );
    const passes = extractPasses(
      samples,
      {
        startMs: 0,
        endMs: 60_000,
        stepMs: 10_000,
        inside: (row) => row.elDeg >= 10,
        score: (row) => row.elDeg,
      },
      (t) => lerp(samples, t),
    );
    expect(passes).toHaveLength(1);
    const pass = passes[0];
    expect(pass.riseMs).toBeGreaterThan(17_000);
    expect(pass.riseMs).toBeLessThan(18_000);
    expect(pass.setMs).toBeGreaterThan(43_000);
    expect(pass.setMs).toBeLessThan(45_000);
    expect(pass.culminationMs).toBeGreaterThan(28_000);
    expect(pass.culminationMs).toBeLessThan(32_000);
    expect(pass.maxElevationDeg).toBeGreaterThan(35);
    expect(pass.durationSec).toBeGreaterThan(25);
    expect(pass.durationSec).toBeLessThan(28);
    expect(pass.riseMs!).toBeLessThan(pass.culminationMs);
    expect(pass.culminationMs).toBeLessThan(pass.setMs!);
  });

  it('does not invent rise and set when the satellite never drops below the mask', () => {
    const samples = [0, 30, 60].map((t) => sample(t * 1000, 25, 400));
    const passes = extractPasses(
      samples,
      {
        startMs: 0,
        endMs: 60_000,
        stepMs: 30_000,
        inside: (row) => row.elDeg >= 10,
        score: (row) => row.elDeg,
      },
      (t) => lerp(samples, t),
    );
    expect(passes).toHaveLength(1);
    expect(passes[0].kind).toBe('continuous');
    expect(passes[0].riseMs).toBeNull();
    expect(passes[0].setMs).toBeNull();
    expect(passes[0].durationSec).toBeNull();
  });

  it('returns no pass when the sky stays below the mask', () => {
    const samples = [0, 30, 60].map((t) => sample(t * 1000, -20, 2000));
    const passes = extractPasses(
      samples,
      {
        startMs: 0,
        endMs: 60_000,
        stepMs: 30_000,
        inside: (row) => row.elDeg >= 10,
        score: (row) => row.elDeg,
      },
      (t) => lerp(samples, t),
    );
    expect(passes).toHaveLength(0);
  });
});

describe('ISS passes over Beijing', () => {
  const iss = loadBundledEntries().find((entry) => entry.noradId === 25544);
  const beijing = resolveLocal(loadCityIndex(), '北京').chosen;

  it('lists real sky passes with ordered times', () => {
    if (!iss || !beijing) throw new Error('missing ISS or Beijing');
    const forecast = predictPasses({
      satrec: satrecFromOmm(iss.omm),
      observer: { latDeg: beijing.lat, lonDeg: beijing.lon, heightKm: beijing.elev / 1000 },
      start: new Date(iss.epochMs),
      windowHours: 48,
      mode: 'sky',
      minElevationDeg: 10,
      radiusKm: 800,
      periodMin: periodMinutes(asNumber(iss.omm.MEAN_MOTION)),
    });
    expect(forecast.ok).toBe(true);
    expect(forecast.passes.length).toBeGreaterThan(0);
    for (const pass of forecast.passes) {
      expect(pass.maxElevationDeg).toBeGreaterThanOrEqual(10);
      if (pass.riseMs != null && pass.setMs != null) {
        expect(pass.riseMs).toBeLessThan(pass.culminationMs);
        expect(pass.culminationMs).toBeLessThan(pass.setMs);
        expect(pass.durationSec).toBeCloseTo((pass.setMs - pass.riseMs) / 1000, 3);
      }
    }
  });

  it('lists a ground-region pass inside the requested radius', () => {
    if (!iss || !beijing) throw new Error('missing ISS or Beijing');
    const forecast = predictPasses({
      satrec: satrecFromOmm(iss.omm),
      observer: { latDeg: beijing.lat, lonDeg: beijing.lon, heightKm: beijing.elev / 1000 },
      start: new Date(iss.epochMs),
      windowHours: 48,
      mode: 'region',
      minElevationDeg: 0,
      radiusKm: 1500,
      periodMin: periodMinutes(asNumber(iss.omm.MEAN_MOTION)),
    });
    expect(forecast.ok).toBe(true);
    expect(forecast.passes.length).toBeGreaterThan(0);
    expect(Math.min(...forecast.passes.map((pass) => pass.minGroundKm))).toBeLessThanOrEqual(1500);
  });
});
