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

  it('localizes plan assumptions and report across all 8 locales with en fallback', async () => {
    const { formatPlanReport } = await import('../src/orbit/plan-run');
    const make = (lang: string) => {
      const nullObs = observationPlan({
        observerLabel: null, nowMs: 0, windowHours: 24, minElevationDeg: 10, mode: 'sky', items: [], lang,
      });
      const items = Array.from({ length: 13 }, (_, idx) => ({
        noradId: 40000 + idx, name: `SAT-${idx}`, origin: 'live', epochMs: 100, ageHours: 1, passes: [pass],
      }));
      const plan = observationPlan({
        observerLabel: 'Tokyo', nowMs: 0, windowHours: 24, minElevationDeg: 10, mode: 'sky', items, lang,
      });
      const empty = formatPlanReport({
        plan: nullObs, visibleOnly: true, requestedCount: 25, computedCount: 20, elapsedMs: 3, viaWorker: false,
        lang, timeZone: null, labels: { visibleLikely: 'V', eclipsed: 'E', daylight: 'D' },
        formatUtc: (ms) => `U${ms}`, formatInstant: (ms) => ({ utc: `U${ms}`, local: null }),
        formatNumber: (v, d) => v.toFixed(d), formatDuration: (s) => `${s}s`,
      });
      const full = formatPlanReport({
        plan, visibleOnly: true, requestedCount: 25, computedCount: 20, elapsedMs: 7, viaWorker: true,
        lang, timeZone: null, labels: { visibleLikely: 'V', eclipsed: 'E', daylight: 'D' },
        formatUtc: (ms) => `U${ms}`, formatInstant: (ms) => ({ utc: `U${ms}`, local: null }),
        formatNumber: (v, d) => v.toFixed(d), formatDuration: (s) => `${s}s`,
      });
      return { nullObs, empty, full };
    };
    const en = make('en');
    expect(make('xx').nullObs.assumptions).toEqual(en.nullObs.assumptions);
    expect(make('xx').empty.text).toBe(en.empty.text);
    for (const lang of ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const) {
      const out = make(lang);
      const headLines = [
        ...out.nullObs.assumptions,
        ...out.empty.text.split('\n'),
        ...out.full.text.split('\n').slice(0, 7),
      ].join('\n');
      expect(headLines.trim().length).toBeGreaterThan(0);
      expect(headLines).not.toMatch(/  /);
      if (lang !== 'en') {
        expect(out.nullObs.assumptions[0]).not.toBe(en.nullObs.assumptions[0]);
        expect(out.nullObs.assumptions[2]).not.toBe(en.nullObs.assumptions[2]);
        expect(out.empty.text.split('\n').at(-1)).not.toBe(en.empty.text.split('\n').at(-1));
      }
      if (lang !== 'zh' && lang !== 'ja') expect(headLines).not.toMatch(/\p{Script=Han}/u);
    }
  });
});

describe('formatPlanReport', () => {
  it('filters likely-visible rows and formats watch-cap and worker notes', async () => {
    const { formatPlanReport } = await import('../src/orbit/plan-run');
    const plan = observationPlan({
      observerLabel: 'Beijing',
      nowMs: 0,
      windowHours: 24,
      minElevationDeg: 10,
      mode: 'sky',
      items: [
        { noradId: 25544, name: 'ISS', origin: 'live', epochMs: 10, ageHours: 1, passes: [pass] },
        { noradId: 48274, name: 'CSS', origin: 'bundled', epochMs: 20, ageHours: 2, passes: [{ ...pass, visibleLikely: false, sunlit: false }] },
      ],
      lang: 'en',
    });
    const formatted = formatPlanReport({
      plan,
      visibleOnly: true,
      requestedCount: 25,
      computedCount: 20,
      elapsedMs: 42.1,
      viaWorker: false,
      lang: 'en',
      timeZone: null,
      labels: { visibleLikely: 'visible', eclipsed: 'eclipsed', daylight: 'daylight' },
      formatUtc: (ms) => `U${ms}`,
      formatInstant: (ms) => ({ utc: `U${ms}`, local: `L${ms}` }),
      formatNumber: (v, d) => v.toFixed(d),
      formatDuration: (s) => `${s}s`,
    });
    expect(formatted.visibleRows).toHaveLength(1);
    expect(formatted.visibleRows[0].noradId).toBe(25544);
    expect(formatted.text).toContain('Likely visible only: 1 of 2 passes.');
    expect(formatted.text).toContain('25 watched; computing the first 20.');
    expect(formatted.text).toContain('main-thread fallback');
    expect(formatted.text).toContain('ISS · 25544 · live');
  });

  it('handles empty rows, cap > 12, null rise/duration, long unspaced names/URLs, and special chars', async () => {
    const { formatPlanReport } = await import('../src/orbit/plan-run');
    const emptyPlan = observationPlan({
      observerLabel: 'Beijing',
      nowMs: 0,
      windowHours: 12,
      minElevationDeg: 10,
      mode: 'sky',
      items: [],
      lang: 'zh',
    });
    const emptyFormatted = formatPlanReport({
      plan: emptyPlan,
      visibleOnly: false,
      requestedCount: 0,
      computedCount: 0,
      elapsedMs: 0,
      viaWorker: true,
      lang: 'zh',
      timeZone: null,
      labels: { visibleLikely: '可能可见', eclipsed: '地影中', daylight: '白天' },
      formatUtc: (ms) => `U${ms}`,
      formatInstant: (ms) => ({ utc: `U${ms}`, local: null }),
      formatNumber: (v, d) => v.toFixed(d),
      formatDuration: (s) => `${s}s`,
    });
    expect(emptyFormatted.visibleRows).toEqual([]);
    expect(emptyFormatted.text).toContain('这个窗口里没有过境。');
    expect(emptyFormatted.text).toContain('Worker');

    const longName = `TARGET_${'Z'.repeat(72)}_https://example.org/${'path/'.repeat(6)}<script>alert(1)</script> & 'x'`;
    const items = Array.from({ length: 14 }, (_, idx) => ({
      noradId: 40000 + idx,
      name: idx === 0 ? longName : `SAT-${idx}`,
      origin: 'live',
      epochMs: 100 + idx,
      ageHours: 0.5,
      passes: [{
        ...pass,
        riseMs: idx === 0 ? null : 1_000 + idx * 100,
        durationSec: idx === 0 ? null : 120,
        visibleLikely: idx === 0 ? false : true,
        sunlit: idx === 0 ? true : true,
      }],
    }));
    const plan = observationPlan({
      observerLabel: 'Beijing',
      nowMs: 0,
      windowHours: 24,
      minElevationDeg: 10,
      mode: 'sky',
      items,
      lang: 'en',
    });
    const formatted = formatPlanReport({
      plan,
      visibleOnly: false,
      requestedCount: 14,
      computedCount: 14,
      elapsedMs: 9.6,
      viaWorker: true,
      lang: 'en',
      timeZone: 'UTC',
      labels: { visibleLikely: 'visible', eclipsed: 'eclipsed', daylight: 'daylight' },
      formatUtc: (ms) => `U${ms}`,
      formatInstant: (ms) => ({ utc: `U${ms}`, local: null }),
      formatNumber: (v, d) => v.toFixed(d),
      formatDuration: (s) => `${s}s`,
    });
    expect(formatted.visibleRows).toHaveLength(14);
    expect(formatted.text).toContain('14 passes found; showing the first 12.');
    expect(formatted.text).toContain(`${longName} · 40000 · live`);
    expect(formatted.text).toContain('rise —');
    expect(formatted.text).toContain('max el 40.0°');
    expect(formatted.text).toContain('daylight');
    expect(formatted.text).toContain('— · daylight');
  });

  it('re-translates plan assumptions when formatted in a different locale than compute time', async () => {
    const { formatPlanReport } = await import('../src/orbit/plan-run');
    const plan = observationPlan({
      observerLabel: 'Beijing', nowMs: 0, windowHours: 24, minElevationDeg: 10, mode: 'sky',
      items: [{ noradId: 25544, name: 'ISS', origin: 'live', epochMs: 10, ageHours: 1, passes: [pass] }],
      lang: 'en',
    });
    const fmt = (lang: string) => formatPlanReport({
      plan, visibleOnly: false, requestedCount: 1, computedCount: 1, elapsedMs: 7, viaWorker: true,
      lang, timeZone: null, labels: { visibleLikely: 'v', eclipsed: 'e', daylight: 'd' },
      formatUtc: (ms) => `U${ms}`, formatInstant: (ms) => ({ utc: `U${ms}`, local: null }),
      formatNumber: (v, d) => v.toFixed(d), formatDuration: (s) => `${s}s`,
    }).text.split('\n')[0];
    const enHead = fmt('en');
    for (const l of ['zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr']) {
      const head = fmt(l);
      expect(head).not.toBe(enHead);
      if (l !== 'zh' && l !== 'ja') expect(head).not.toMatch(/\p{Script=Han}/u);
    }
  });
});
