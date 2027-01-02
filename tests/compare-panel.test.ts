import { describe, expect, it } from 'vitest';
import {
  buildOrbitSnapshot,
  hasCompareChartData,
} from '../src/ui/compare-panel';
import { formatCompareReport } from '../src/orbit/compare';

describe('compare-panel helpers', () => {
  it('builds an OrbitSnapshot with and without propagated state', () => {
    const entry = {
      name: 'ISS (ZARYA)',
      origin: 'live' as const,
      epochMs: Date.UTC(2026, 0, 1, 12, 0, 0),
      omm: {
        NORAD_CAT_ID: 25544,
        OBJECT_NAME: 'ISS (ZARYA)',
        OBJECT_ID: '1998-067A',
        EPOCH: '2026-01-01T12:00:00.000000',
        INCLINATION: 51.64,
        MEAN_MOTION: 15.5,
        ECCENTRICITY: 0.0005,
        RA_OF_ASC_NODE: 100,
        ARG_OF_PERICENTER: 50,
        MEAN_ANOMALY: 25,
        EPHEMERIS_TYPE: 0,
        CLASSIFICATION_TYPE: 'U',
        ELEMENT_SET_NO: 999,
        REV_AT_EPOCH: 10000,
        BSTAR: 0.0001,
        MEAN_MOTION_DOT: 0.00001,
        MEAN_MOTION_DDOT: 0,
      },
    };

    const withState = buildOrbitSnapshot(25544, entry, { altKm: 418.2, latDeg: 10, lonDeg: 20 });
    expect(withState.id).toBe(25544);
    expect(withState.inclinationDeg).toBeCloseTo(51.64, 2);
    expect(withState.periodMin).toBeCloseTo(1440 / 15.5, 2);
    expect(withState.altKm).toBe(418.2);
    expect(withState.apoKm).toBeGreaterThan(withState.periKm);

    const noState = buildOrbitSnapshot(25544, entry, null);
    expect(noState.altKm).toBeNull();
    expect(noState.latDeg).toBeNull();
    expect(noState.lonDeg).toBeNull();
  });

  it('formats compare report rows and delta lines including missing altitude', () => {
    const report = formatCompareReport(
      [
        {
          id: 25544,
          name: 'ISS',
          inclinationDeg: 51.64,
          periodMin: 92.9,
          apoKm: 420,
          periKm: 416,
          eccentricity: 0.0005,
          altKm: 418.24,
          latDeg: 0,
          lonDeg: 0,
          epochMs: Date.UTC(2026, 0, 1, 0, 0, 0),
          origin: 'live',
        },
        {
          id: 48274,
          name: 'CSS',
          inclinationDeg: 41.47,
          periodMin: 92.2,
          apoKm: 392,
          periKm: 388,
          eccentricity: 0.0004,
          altKm: null,
          latDeg: null,
          lonDeg: null,
          epochMs: Date.UTC(2026, 0, 1, 0, 0, 0),
          origin: 'cache',
        },
      ],
      [{ aId: 25544, bId: 48274, dInclinationDeg: 10.17, dPeriodMin: 0.7, dAltKm: null }],
    );

    const lines = report.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('ISS · 25544 · live');
    expect(lines[0]).toContain('418.2 km');
    expect(lines[1]).toContain('alt —');
    expect(lines[2]).toContain('25544 − 48274: Δinc 10.17° · Δperiod 0.70 min · Δalt —');
  });

  it('enables compare chart only when at least two rows have altitude', () => {
    expect(hasCompareChartData([])).toBe(false);
    expect(hasCompareChartData([{ altKm: 400 }, { altKm: null }])).toBe(false);
    expect(hasCompareChartData([{ altKm: 400 }, { altKm: 390 }])).toBe(true);
  });
});
