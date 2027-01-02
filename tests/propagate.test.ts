import { describe, expect, it } from 'vitest';
import { meanElements, periodMinutes } from '../src/orbit/metrics';
import { decayRisk } from '../src/orbit/metrics';
import { asNumber } from '../src/orbit/metrics';
import { propagateState, sampleOrbit, satrecFromOmm } from '../src/orbit/propagate';
import { gstime } from '../src/orbit/sgp4';
import { loadBundledEntries } from './helpers';

const entries = loadBundledEntries();
const iss = entries.find((entry) => entry.noradId === 25544);

describe('ISS propagation from the bundled CelesTrak snapshot', () => {
  it('includes NORAD 25544', () => {
    expect(iss).toBeTruthy();
    expect(iss?.name).toContain('ISS');
  });

  it('matches the mean-motion orbit and returns a LEO state', () => {
    if (!iss) throw new Error('missing ISS');
    const meanMotion = asNumber(iss.omm.MEAN_MOTION);
    const eccentricity = asNumber(iss.omm.ECCENTRICITY);
    const mean = meanElements(meanMotion, eccentricity);
    const satrec = satrecFromOmm(iss.omm);
    const epoch = new Date(iss.epochMs);
    const state = propagateState(satrec, epoch);
    expect(state).not.toBeNull();
    if (!state) return;
    const radius = 6378.137 + state.altKm;
    expect(Math.abs(radius - mean.semiMajorKm)).toBeLessThan(40);
    expect(state.altKm).toBeGreaterThan(300);
    expect(state.altKm).toBeLessThan(500);
    expect(state.speedKms).toBeGreaterThan(7.2);
    expect(state.speedKms).toBeLessThan(7.8);
    expect(asNumber(iss.omm.INCLINATION)).toBeCloseTo(51.631, 2);
    expect(periodMinutes(meanMotion)).toBeGreaterThan(90);
    expect(periodMinutes(meanMotion)).toBeLessThan(96);
    const again = propagateState(satrecFromOmm(iss.omm), epoch);
    expect(again?.latDeg).toBeCloseTo(state.latDeg, 6);
    expect(again?.lonDeg).toBeCloseTo(state.lonDeg, 6);
    const later = propagateState(satrecFromOmm(iss.omm), new Date(iss.epochMs + 45 * 60 * 1000));
    expect(later).not.toBeNull();
    expect(Math.abs((later?.latDeg ?? 0) - state.latDeg)).toBeGreaterThan(1);
  });

  it('builds an inertial ellipse and a ground track', () => {
    if (!iss) throw new Error('missing ISS');
    const paths = sampleOrbit(satrecFromOmm(iss.omm), new Date(iss.epochMs), periodMinutes(asNumber(iss.omm.MEAN_MOTION)));
    expect(paths).not.toBeNull();
    expect(paths && paths.ellipse.length).toBeGreaterThan(100);
    expect(paths && paths.ground.length).toBeGreaterThan(0);
    expect(paths && paths.footprintAltKm).toBeGreaterThan(300);
  });

  it('propagates the whole bundled catalog without freezing', () => {
    const started = performance.now();
    const when = new Date(iss?.epochMs ?? Date.now());
    let ok = 0;
    for (const entry of entries) {
      const state = propagateState(satrecFromOmm(entry.omm), when);
      if (state) ok += 1;
    }
    const elapsed = performance.now() - started;
    expect(ok).toBeGreaterThan(entries.length * 0.9);
    expect(elapsed).toBeLessThan(4000);
  });

  it('matches bit-for-bit when passed a precomputed gmst', () => {
    if (!iss) throw new Error('missing ISS');
    const epoch = new Date(iss.epochMs);
    const gmst = gstime(epoch);
    const direct = propagateState(satrecFromOmm(iss.omm), epoch);
    const cached = propagateState(satrecFromOmm(iss.omm), epoch, gmst);
    expect(cached).toEqual(direct);
  });
});

describe('decay risk band', () => {
  it('bands by perigee altitude', () => {
    expect(decayRisk(180)).toBe('high');
    expect(decayRisk(320)).toBe('elevated');
    expect(decayRisk(550)).toBe('low');
  });
});
