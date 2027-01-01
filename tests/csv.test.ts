import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalogToCsv, compareToCsv, formatExportFilename, planToCsv, screeningToCsv, triggerFileDownload } from '../src/orbit/csv';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('plan CSV export', () => {
  it('writes header, ISO UTC times and escaped names', () => {
    const csv = planToCsv([{
      noradId: 25544, name: 'ISS "ZARYA", test', origin: 'stations', epochMs: 0, ageHours: 1,
      riseMs: 60_000, culminationMs: 120_000, setMs: null, durationSec: 300.4,
      maxElevationDeg: 45.678, sunlit: true, observerSunElDeg: -12.345, visibleLikely: true,
    }]);
    const lines = csv.trimEnd().split('\n');
    expect(lines[0]).toContain('visible_likely_estimate');
    expect(lines[1]).toContain('"ISS ""ZARYA"", test"');
    expect(lines[1]).toContain('1970-01-01T00:01:00.000Z');
    expect(lines[1]).toContain(',300,45.68,true,-12.35,true');
  });
});

describe('screening CSV export', () => {
  it('writes miss distance and epochs', () => {
    const csv = screeningToCsv([{
      aId: 25544, bId: 25994, aName: 'ISS', bName: 'TERRA', tMs: 0, missKm: 12.3456,
      stepSec: 15, refined: true, aEpochMs: 0, bEpochMs: 60_000, aAgeHours: 1.234, bAgeHours: 2,
    }]);
    expect(csv).toContain('miss_km');
    expect(csv).toContain('25544,ISS,25994,TERRA,1970-01-01T00:00:00.000Z,12.346,15,true');
  });
});

describe('compare CSV export', () => {
  it('writes pinned orbit rows', () => {
    const csv = compareToCsv([{
      id: 25544, name: 'ISS (ZARYA)', inclinationDeg: 51.64, periodMin: 92.9,
      apoKm: 422, periKm: 415, eccentricity: 0.0005, altKm: 418,
      latDeg: 10.5, lonDeg: -20.25, epochMs: 0, origin: 'stations',
    }]);
    const lines = csv.trimEnd().split('\n');
    expect(lines[0]).toContain('inclination_deg');
    expect(lines[1]).toContain('ISS (ZARYA),25544,stations,1970-01-01T00:00:00.000Z,51.640,92.900');
  });
});

describe('catalog CSV export', () => {
  it('writes filtered entries with regime', async () => {
    const { loadBundledEntries } = await import('./helpers');
    const iss = loadBundledEntries().find((entry) => entry.noradId === 25544);
    expect(iss).toBeTruthy();
    const csv = catalogToCsv([iss!]);
    const lines = csv.trimEnd().split('\n');
    expect(lines[0]).toContain('regime');
    expect(lines[1]).toContain(',25544,');
    expect(lines[1].endsWith(',leo')).toBe(true);
  });
});

describe('formatExportFilename', () => {
  it('formats stamped text and csv filenames cleanly', () => {
    expect(formatExportFilename('screening', 'txt', 25544, Date.parse('2027-01-02T03:04:05Z')))
      .toBe('orbit-watch-screening-25544-2027-01-02-03-04-05.txt');
    expect(formatExportFilename('plan', 'csv', 48274)).toBe('orbit-watch-plan-48274.csv');
    expect(formatExportFilename('compare', 'csv')).toBe('orbit-watch-compare.csv');
  });
});

describe('triggerFileDownload', () => {
  it('delegates to blob download with exact MIME type, content, filename, and delayed revoke', async () => {
    vi.useFakeTimers();
    const created: Blob[] = [];
    const revoked: string[] = [];
    const anchor = { href: '', download: '', click: vi.fn() };
    vi.stubGlobal('URL', {
      createObjectURL: (blob: Blob) => {
        created.push(blob);
        return 'blob:csv-test';
      },
      revokeObjectURL: (url: string) => {
        revoked.push(url);
      },
    });
    vi.stubGlobal('document', { createElement: vi.fn(() => anchor) });
    vi.stubGlobal('window', { setTimeout: globalThis.setTimeout.bind(globalThis) });

    triggerFileDownload('a,b\n1,2\n', 'orbit-watch-catalog.csv', 'text/csv;charset=utf-8');

    expect(created).toHaveLength(1);
    expect(created[0].type).toBe('text/csv;charset=utf-8');
    expect(await created[0].text()).toBe('a,b\n1,2\n');
    expect(anchor.download).toBe('orbit-watch-catalog.csv');
    expect(anchor.click).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(revoked).toEqual(['blob:csv-test']);
  });
});
