import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { satrecFromOmm } from '../src/orbit/propagate';
import { runScreening, screenApproaches, selectScreenCandidates } from '../src/orbit/screening';
import type { Omm } from '../src/types';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function omm(id: number): Omm {
  const doc = JSON.parse(readFileSync(resolve(root, 'public/data/fallback-omm.json'), 'utf8')) as {
    satellites: { omm: Omm }[];
  };
  const found = doc.satellites.find((item) => Number(item.omm.NORAD_CAT_ID) === id);
  if (!found) throw new Error(`missing ${id}`);
  return found.omm;
}

describe('approach screening', () => {
  it('flags identical elements as a close approach and states it is not a warning', () => {
    const iss = omm(25544);
    const epoch = Date.parse(`${iss.EPOCH}Z`);
    const report = screenApproaches(
      { id: 25544, name: 'ISS', satrec: satrecFromOmm(iss), epochMs: epoch },
      [{ id: 25545, name: 'ISS copy', satrec: satrecFromOmm(iss), epochMs: epoch }],
      { startMs: epoch, windowMinutes: 30, stepSec: 60, thresholdKm: 1, refineStepSec: 15 },
    );
    expect(report.kind).toBe('screening');
    expect(report.notAWarning).toBe(true);
    expect(report.notes.join(' ')).toMatch(/not a precise collision warning/);
    expect(report.notes.join(' ')).toMatch(/no covariance/);
    expect(report.events).toHaveLength(1);
    expect(report.events[0].missKm).toBeLessThan(0.01);
    expect(report.events[0].aEpochMs).toBe(epoch);
  });

  it('does not report a distant pair inside a 1 km threshold', () => {
    const iss = omm(25544);
    const other = omm(28912);
    const epoch = Date.parse(`${iss.EPOCH}Z`);
    const report = screenApproaches(
      { id: 25544, name: String(iss.OBJECT_NAME), satrec: satrecFromOmm(iss), epochMs: epoch },
      [{ id: 28912, name: String(other.OBJECT_NAME), satrec: satrecFromOmm(other), epochMs: Date.parse(`${other.EPOCH}Z`) }],
      { startMs: epoch, windowMinutes: 20, stepSec: 120, thresholdKm: 1 },
    );
    expect(report.events).toHaveLength(0);
    expect(report.compared).toBe(1);
    expect(report.thresholdKm).toBe(1);
  });

  it('selects the closest candidates over the window, not the first in catalog order', () => {
    const iss = omm(25544);
    const distant = omm(28912);
    const epoch = Date.parse(`${iss.EPOCH}Z`);
    const primary = { id: 25544, name: 'ISS', satrec: satrecFromOmm(iss), epochMs: epoch };
    // Distant object listed first, identical-elements copy second.
    const pool = [
      { id: 28912, name: String(distant.OBJECT_NAME), satrec: satrecFromOmm(distant), epochMs: Date.parse(`${distant.EPOCH}Z`) },
      { id: 25545, name: 'ISS copy', satrec: satrecFromOmm(iss), epochMs: epoch },
    ];
    const picked = selectScreenCandidates(primary, pool, {
      startMs: epoch,
      windowMinutes: 180,
      coarseStepSec: 600,
      limit: 1,
    });
    expect(picked.map((item) => item.id)).toEqual([25545]);
    const both = selectScreenCandidates(primary, pool, {
      startMs: epoch,
      windowMinutes: 180,
      coarseStepSec: 600,
      limit: 40,
    });
    expect(both.map((item) => item.id)).toEqual([25545, 28912]);
  });

  it('runs the full pipeline from element sets (worker and fallback share it)', () => {
    const iss = omm(25544);
    const distant = omm(28912);
    const epoch = Date.parse(`${iss.EPOCH}Z`);
    const { report, poolLength } = runScreening(
      { id: 25544, name: 'ISS', omm: iss, epochMs: epoch },
      [
        { id: 28912, name: String(distant.OBJECT_NAME), omm: distant, epochMs: Date.parse(`${distant.EPOCH}Z`) },
        { id: 25545, name: 'ISS copy', omm: iss, epochMs: epoch },
      ],
      { startMs: epoch, windowMinutes: 180, coarseStepSec: 600, thresholdKm: 50, limit: 1 },
    );
    expect(poolLength).toBe(2);
    expect(report.compared).toBe(1);
    expect(report.events).toHaveLength(1);
    expect(report.events[0].bId).toBe(25545);
  });
});

describe('screening notes language', () => {
  it('localizes the disclaimer notes', () => {
    const iss = omm(25544);
    const epoch = Date.parse(`${iss.EPOCH}Z`);
    const { report } = runScreening(
      { id: 25544, name: 'ISS', omm: iss, epochMs: epoch },
      [],
      { startMs: epoch, windowMinutes: 60, coarseStepSec: 600, thresholdKm: 50, lang: 'zh' },
    );
    expect(report.notes.join(' ')).toMatch(/不是精确碰撞预警/);
    expect(report.notes.join(' ')).not.toMatch(/collision warning/);
  });
});

describe('separationSeries', () => {
  it('is zero for identical elements and grows for a different orbit', async () => {
    const { separationSeries } = await import('../src/orbit/screening');
    const { satrecFromOmm } = await import('../src/orbit/propagate');
    const { loadBundledEntries } = await import('./helpers');
    const entries = loadBundledEntries();
    const iss = entries.find((entry) => entry.noradId === 25544)!;
    const terra = entries.find((entry) => entry.noradId === 25994)!;
    const same = separationSeries(satrecFromOmm(iss.omm), satrecFromOmm(iss.omm), iss.epochMs, 180);
    expect(same.length).toBeGreaterThan(100);
    expect(Math.max(...same.map((point) => point.km))).toBeLessThan(0.001);
    const diff = separationSeries(satrecFromOmm(iss.omm), satrecFromOmm(terra.omm), iss.epochMs, 180);
    expect(Math.max(...diff.map((point) => point.km))).toBeGreaterThan(1000);
  });
});

describe('formatScreeningReport', () => {
  it('formats localized header, event cap, empty text, and clickable rows', async () => {
    const { formatScreeningReport } = await import('../src/orbit/screening');
    const iss = omm(25544);
    const epoch = Date.parse(`${iss.EPOCH}Z`);
    const { report } = runScreening(
      { id: 25544, name: 'ISS', omm: iss, epochMs: epoch },
      [{ id: 25545, name: 'ISS copy', omm: iss, epochMs: epoch }],
      { startMs: epoch, windowMinutes: 60, coarseStepSec: 600, thresholdKm: 50, lang: 'zh' },
    );
    const formatted = formatScreeningReport({
      report,
      poolLength: 10,
      coarseStepSec: 600,
      elapsedMs: 12.4,
      viaWorker: true,
      lang: 'zh',
      formatUtc: (ms) => `T${ms}`,
      formatNumber: (v, d) => v.toFixed(d),
    });
    expect(formatted.header).toContain('10 个非 Starlink 目标');
    expect(formatted.header).toContain('12 ms（Worker）');
    expect(formatted.emptyText).toBe('这个阈值内没有接近。');
    expect(formatted.rows).toHaveLength(1);
    expect(formatted.rows[0].bId).toBe(25545);
    expect(formatted.rows[0].text).toContain('ISS copy · 25545');
  });
});
