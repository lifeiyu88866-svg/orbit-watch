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

  it('localizes screening notes and formatted report across all 8 locales with en fallback', async () => {
    const { formatScreeningReport } = await import('../src/orbit/screening');
    const iss = omm(25544);
    const epoch = Date.parse(`${iss.EPOCH}Z`);
    const make = (lang: string) => {
      const { report } = runScreening(
        { id: 25544, name: 'ISS', omm: iss, epochMs: epoch },
        [],
        { startMs: epoch, windowMinutes: 60, coarseStepSec: 600, thresholdKm: 50, lang },
      );
      const events = Array.from({ length: 13 }, (_, idx) => ({
        aId: 25544, bId: 40000 + idx, aName: 'ISS', bName: `OBJ-${idx}`,
        tMs: epoch + idx * 1000, missKm: idx, stepSec: 15, refined: true,
        aEpochMs: epoch, bEpochMs: epoch, aAgeHours: 0, bAgeHours: 0,
      }));
      return {
        notes: report.notes,
        formatted: formatScreeningReport({
          report: { ...report, compared: 13, events },
          poolLength: 20, coarseStepSec: 600, elapsedMs: 5, viaWorker: false,
          lang, formatUtc: (ms) => `T${ms}`, formatNumber: (v, d) => v.toFixed(d),
        }),
      };
    };
    const en = make('en');
    expect(make('xx').formatted.emptyText).toBe(en.formatted.emptyText);
    expect(make('xx').notes).toEqual(en.notes);
    for (const lang of ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const) {
      const out = make(lang);
      const all = [...out.notes, out.formatted.header, out.formatted.emptyText, out.formatted.rows[0].title].join('\n');
      expect(all.trim().length).toBeGreaterThan(0);
      expect(all).not.toMatch(/  /);
      if (lang !== 'en') {
        expect(out.notes[0]).not.toBe(en.notes[0]);
        expect(out.formatted.emptyText).not.toBe(en.formatted.emptyText);
        expect(out.formatted.rows[0].title).not.toBe(en.formatted.rows[0].title);
      }
      if (lang !== 'zh' && lang !== 'ja') expect(all).not.toMatch(/\p{Script=Han}/u);
    }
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

  it('handles empty events, cap > 12, long unspaced names/URLs, special chars, and invalid limits', async () => {
    const { formatScreeningReport, separationSeries } = await import('../src/orbit/screening');
    const iss = omm(25544);
    const epoch = Date.parse(`${iss.EPOCH}Z`);
    const primary = { id: 25544, name: 'ISS', satrec: satrecFromOmm(iss), epochMs: epoch };

    expect(selectScreenCandidates(primary, [primary], { startMs: epoch, windowMinutes: 30, limit: 0 })).toEqual([]);
    expect(separationSeries(satrecFromOmm(iss), satrecFromOmm(iss), epoch, 0)).toEqual([]);
    expect(separationSeries(satrecFromOmm(iss), satrecFromOmm(iss), epoch, 30, 1)).toEqual([]);

    const empty = formatScreeningReport({
      report: {
        kind: 'screening',
        notAWarning: true,
        thresholdKm: 10,
        windowMinutes: 60,
        stepSec: 60,
        refineStepSec: 15,
        startMs: epoch,
        primaryId: 25544,
        compared: 0,
        events: [],
        notes: ['note'],
      },
      poolLength: 0,
      coarseStepSec: 600,
      elapsedMs: 1,
      viaWorker: false,
      lang: 'en',
      formatUtc: (ms) => `T${ms}`,
      formatNumber: (v, d) => v.toFixed(d),
    });
    expect(empty.rows).toEqual([]);
    expect(empty.emptyText).toBe('No approach inside this threshold.');
    expect(empty.header).toContain('main-thread fallback');

    const longName = `SAT_${'X'.repeat(80)}_https://example.org/${'seg/'.repeat(6)}<img src=x onerror=alert(1)> & "q"`;
    const events = Array.from({ length: 14 }, (_, idx) => ({
      aId: 25544,
      bId: 50000 + idx,
      aName: 'ISS',
      bName: idx === 0 ? longName : `OBJ-${idx}`,
      tMs: epoch + idx * 1000,
      missKm: idx * 0.5,
      stepSec: 15,
      refined: true,
      aEpochMs: epoch,
      bEpochMs: epoch,
      aAgeHours: 0,
      bAgeHours: 0,
    }));
    const capped = formatScreeningReport({
      report: {
        kind: 'screening',
        notAWarning: true,
        thresholdKm: 20,
        windowMinutes: 60,
        stepSec: 60,
        refineStepSec: 15,
        startMs: epoch,
        primaryId: 25544,
        compared: 14,
        events,
        notes: ['note'],
      },
      poolLength: 14,
      coarseStepSec: 600,
      elapsedMs: 3.4,
      viaWorker: true,
      lang: 'zh',
      formatUtc: (ms) => `T${ms}`,
      formatNumber: (v, d) => v.toFixed(d),
    });
    expect(capped.rows).toHaveLength(12);
    expect(capped.header).toContain('共 14 条接近记录，下面只显示最近的 12 条。');
    expect(capped.rows[0].text).toContain(longName);
    expect(capped.rows[0].text).toContain('50000');
    expect(capped.rows[0].text).toContain('miss 0.00 km');
  });

  it('re-translates report notes when formatted in a different locale than compute time', async () => {
    const { formatScreeningReport } = await import('../src/orbit/screening');
    const iss = omm(25544);
    const epoch = Date.parse(`${iss.EPOCH}Z`);
    const { report } = runScreening(
      { id: 25544, name: 'ISS', omm: iss, epochMs: epoch },
      [{ id: 25545, name: 'ISS copy', omm: iss, epochMs: epoch }],
      { startMs: epoch, windowMinutes: 60, coarseStepSec: 600, thresholdKm: 50, lang: 'en' },
    );
    const enHead = formatScreeningReport({
      report, poolLength: 1, coarseStepSec: 600, elapsedMs: 5, viaWorker: true,
      lang: 'en', formatUtc: (ms) => `T${ms}`, formatNumber: (v, d) => v.toFixed(d),
    }).header.split('\n')[0];
    for (const l of ['zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr']) {
      const head = formatScreeningReport({
        report, poolLength: 1, coarseStepSec: 600, elapsedMs: 5, viaWorker: true,
        lang: l, formatUtc: (ms) => `T${ms}`, formatNumber: (v, d) => v.toFixed(d),
      }).header.split('\n')[0];
      expect(head).not.toBe(enHead);
      if (l !== 'zh' && l !== 'ja') expect(head).not.toMatch(/\p{Script=Han}/u);
    }
  });
});
