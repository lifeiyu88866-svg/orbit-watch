import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, vi } from 'vitest';
import {
  chartLanguageFailed,
  ensureChartLanguage,
  formatHistoryHover,
  isChartLanguageLoaded,
  pickHistoryPoint,
  renderCompareChart,
  renderHistoryChart,
  renderScreenChart,
  renderSkyChart,
  renderTrackMap,
} from '../src/ui/charts';
import type { TleSet } from '../src/orbit/legacy';
import type { Lang } from '../src/i18n';
import { satrecFromOmm } from '../src/orbit/propagate';
import { predictPasses } from '../src/orbit/passes';
import type { Omm } from '../src/types';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const ALL_LANGS: Lang[] = ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'];

function makeMockCtx() {
  const texts: string[] = [];
  const ctx = {
    strokeStyle: '',
    fillStyle: '',
    font: '',
    lineWidth: 1,
    beginPath: () => {},
    arc: () => {},
    moveTo: () => {},
    lineTo: () => {},
    stroke: () => {},
    fill: () => {},
    fillRect: () => {},
    strokeRect: () => {},
    clearRect: () => {},
    setLineDash: () => {},
    setTransform: () => {},
    measureText: (t: string) => ({ width: t.length * 6 }),
    fillText: (t: string) => { texts.push(t); },
  };
  return { ctx, texts };
}

const sampleSets: TleSet[] = [
  { noradId: 25544, epochMs: Date.parse('2020-01-01T00:00:00Z'), inclinationDeg: 51.64, meanMotion: 15.49, eccentricity: 0.0005, line1: '', line2: '' },
  { noradId: 25544, epochMs: Date.parse('2022-01-01T00:00:00Z'), inclinationDeg: 51.65, meanMotion: 15.50, eccentricity: 0.0005, line1: '', line2: '' },
  { noradId: 25544, epochMs: Date.parse('2024-01-01T00:00:00Z'), inclinationDeg: 51.63, meanMotion: 15.51, eccentricity: 0.0005, line1: '', line2: '' },
];

describe('history chart helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('picks the nearest epoch across the plotted canvas range and guards empty inputs', () => {
    expect(pickHistoryPoint([], 100, 0, 640, 640)).toBeNull();
    expect(pickHistoryPoint(sampleSets, 100, 0, 0, 640)).toBeNull();
    expect(pickHistoryPoint(sampleSets, 0, 0, 640, 640)?.epochMs).toBe(sampleSets[0].epochMs);
    expect(pickHistoryPoint(sampleSets, 320, 0, 640, 640)?.epochMs).toBe(sampleSets[1].epochMs);
    expect(pickHistoryPoint(sampleSets, 640, 0, 640, 640)?.epochMs).toBe(sampleSets[2].epochMs);
  });

  it('formats bilingual hover text cleanly', () => {
    const zh = formatHistoryHover('BASE', sampleSets[1], 'zh');
    expect(zh).toContain('BASE\n');
    expect(zh).toContain('倾角 51.6500°');
    expect(zh).toContain('平均运动 15.50000 rev/day');
    const en = formatHistoryHover('BASE', sampleSets[1], 'en');
    expect(en).toContain('inclination 51.6500°');
    expect(en).toContain('mean motion 15.50000 rev/day');
  });

  it('hides canvas and clears legend when given fewer than two points or no summary', () => {
    const canvas = { hidden: false, width: 640, height: 200, getContext: () => ({}) } as unknown as HTMLCanvasElement;
    const legend = { textContent: 'stale' } as unknown as HTMLElement;
    expect(renderHistoryChart(canvas, legend, [sampleSets[0]], null, 'en')).toBe('');
    expect(canvas.hidden).toBe(true);
    expect(legend.textContent).toBe('');
  });

  it('keeps en/zh built in, deduplicates lazy chart locale loads, and gates retries after failure', async () => {
    expect(isChartLanguageLoaded('en')).toBe(true);
    expect(isChartLanguageLoaded('zh')).toBe(true);
    await expect(ensureChartLanguage('en', { loader: () => Promise.reject(new Error('nope')) })).resolves.toBe(true);
    await expect(ensureChartLanguage('zh', { loader: () => Promise.reject(new Error('nope')) })).resolves.toBe(true);

    const fakeFail = 'tlh-fail' as Lang;
    let failCalls = 0;
    const first = ensureChartLanguage(fakeFail, {
      loader: async () => {
        failCalls += 1;
        await Promise.resolve();
        throw new Error('offline');
      },
    });
    const second = ensureChartLanguage(fakeFail, {
      loader: async () => {
        failCalls += 1;
        throw new Error('should dedupe');
      },
    });
    await expect(Promise.all([first, second])).resolves.toEqual([false, false]);
    expect(failCalls).toBe(1);
    expect(chartLanguageFailed(fakeFail)).toBe(true);
    expect(isChartLanguageLoaded(fakeFail)).toBe(false);

    // Background retry without { retry: true } is gated.
    await expect(ensureChartLanguage(fakeFail, {
      loader: async () => {
        failCalls += 1;
        return (await import('../src/ui/charts-locales/ja'));
      },
    })).resolves.toBe(false);
    expect(failCalls).toBe(1);

    // Explicit retry succeeds and clears failure flag.
    await expect(ensureChartLanguage(fakeFail, {
      retry: true,
      loader: async () => {
        failCalls += 1;
        return (await import('../src/ui/charts-locales/ja'));
      },
    })).resolves.toBe(true);
    expect(failCalls).toBe(2);
    expect(chartLanguageFailed(fakeFail)).toBe(false);
    expect(isChartLanguageLoaded(fakeFail)).toBe(true);
  });

  it('localizes all chart labels and legends across 8 locales and falls back to en', async () => {
    await Promise.all(ALL_LANGS.map((code) => ensureChartLanguage(code)));
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    const doc = JSON.parse(readFileSync(resolve(root, 'public/data/fallback-omm.json'), 'utf8')) as {
      satellites: { omm: Omm }[];
    };
    const iss = doc.satellites.find((item) => Number(item.omm.NORAD_CAT_ID) === 25544)!.omm;
    const issSatrec = satrecFromOmm(iss);
    const epochMs = Date.parse(`${iss.EPOCH}Z`);
    const forecast = predictPasses({
      satrec: issSatrec,
      observer: { latDeg: 1.3521, lonDeg: 103.8198, heightKm: 0.02 },
      start: new Date(epochMs),
      windowHours: 48,
      mode: 'sky',
      minElevationDeg: 5,
      radiusKm: 1000,
      periodMin: 92.9,
    });
    const samplePass = forecast.passes.find((p) => p.riseMs != null && p.setMs != null)!;
    expect(samplePass).toBeTruthy();

    const makeCanvas = (width = 640, height = 240) => {
      const mock = makeMockCtx();
      const canvas = {
        hidden: false,
        width,
        height,
        clientWidth: width,
        clientHeight: height,
        getContext: () => mock.ctx,
      } as unknown as HTMLCanvasElement;
      return { canvas, texts: mock.texts };
    };

    const summary = {
      count: 3,
      firstMs: sampleSets[0].epochMs,
      lastMs: sampleSets[2].epochMs,
      inclinationDeg: { min: 51.63, max: 51.65 },
      meanMotion: { min: 15.49, max: 15.51 },
      eccentricity: { min: 0.0005, max: 0.0005 },
      annualDriftRevDay: 0.005,
    };
    const rows = [
      { name: 'ISS', altKm: 420, inclinationDeg: 51.64 },
      { name: 'CSS', altKm: 390, inclinationDeg: 41.47 },
    ] as never;
    const screenEv = { bName: 'STARLINK-1', missKm: 4.2, tMs: sampleSets[1].epochMs };
    const series = [
      { tMs: sampleSets[0].epochMs, km: 20 },
      { tMs: sampleSets[1].epochMs, km: 4.2 },
    ];

    const outputs = new Map<string, string[]>();
    const checkLang = (lang: string) => {
      const cmpCanvas = makeCanvas();
      const cmpLegend = { textContent: '' } as unknown as HTMLElement;
      renderCompareChart(cmpCanvas.canvas, cmpLegend, rows, lang as Lang);

      const scrCanvas = makeCanvas();
      const scrLegend = { textContent: '' } as unknown as HTMLElement;
      renderScreenChart(scrCanvas.canvas, scrLegend, screenEv, series, sampleSets[0].epochMs, 180, 10, lang as Lang);

      const trkCanvas = makeCanvas();
      renderTrackMap(trkCanvas.canvas, null, null, sampleSets[0].epochMs, null, lang as Lang);
      const noSatText = trkCanvas.texts.at(-1) ?? '';

      const trkLiveCanvas = makeCanvas();
      renderTrackMap(trkLiveCanvas.canvas, 'ISS (ZARYA)', issSatrec, epochMs, null, lang as Lang);
      const trackTitleText = trkLiveCanvas.texts.at(-1) ?? '';

      const histCanvas = makeCanvas();
      const histLegend = { textContent: '' } as unknown as HTMLElement;
      const histBase = renderHistoryChart(histCanvas.canvas, histLegend, sampleSets, summary as never, lang as Lang);
      const hover = formatHistoryHover('BASE', sampleSets[1], lang as Lang);

      const skyCanvas = makeCanvas();
      const skyLegend = { textContent: '' } as unknown as HTMLElement;
      renderSkyChart(skyCanvas.canvas, skyLegend, samplePass, issSatrec, { lat: 1.3521, lon: 103.8198, heightKm: 0.02 }, true, lang as Lang);
      const skyRise = skyCanvas.texts.at(-3) ?? '';
      const skySet = skyCanvas.texts.at(-1) ?? '';

      const list = [
        skyRise,
        skySet,
        skyLegend.textContent ?? '',
        cmpLegend.textContent ?? '',
        scrLegend.textContent ?? '',
        noSatText,
        trackTitleText,
        histBase,
        hover,
      ];
      for (const s of list) {
        expect(s.trim().length).toBeGreaterThan(0);
        expect(s).not.toMatch(/  /);
        expect(s).not.toMatch(/。 /);
        if (lang !== 'zh' && lang !== 'ja') expect(s).not.toMatch(/\p{Script=Han}/u);
      }
      outputs.set(lang, list);
    };

    for (const lang of ALL_LANGS) checkLang(lang);
    checkLang('xx');

    const enOut = outputs.get('en')!;
    expect(outputs.get('xx')).toEqual(enOut);
    for (const lang of ALL_LANGS) {
      if (lang === 'en') continue;
      const cur = outputs.get(lang)!;
      cur.forEach((s, idx) => expect(s).not.toBe(enOut[idx]));
    }
  });

  it('surfaces standalone failure state, gates non-retry calls, and recovers on retry', async () => {
    const { vi } = await import('vitest');
    vi.resetModules();
    const mod = await import('../src/ui/charts');
    let attempts = 0;
    const failing = async () => {
      attempts += 1;
      throw new Error('chart locale offline');
    };
    expect(await mod.ensureChartLanguage('ja', { loader: failing })).toBe(false);
    expect(attempts).toBe(1);
    expect(mod.chartLanguageFailed('ja')).toBe(true);
    expect(mod.isChartLanguageLoaded('ja')).toBe(false);

    // Non-retry follow-up skips network (no retry storm).
    expect(await mod.ensureChartLanguage('ja', { loader: failing })).toBe(false);
    expect(attempts).toBe(1);

    // Explicit retry clears failed state and enables localized rendering.
    const jaPack = (await import('../src/ui/charts-locales/ja')).default;
    expect(await mod.ensureChartLanguage('ja', { retry: true, loader: async () => ({ default: jaPack }) })).toBe(true);
    expect(mod.chartLanguageFailed('ja')).toBe(false);
    expect(mod.isChartLanguageLoaded('ja')).toBe(true);
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    const mock = makeMockCtx();
    const trkCanvas = { width: 640, height: 240, getBoundingClientRect: () => ({ width: 640, height: 240 }), getContext: () => mock.ctx } as unknown as HTMLCanvasElement;
    mod.renderTrackMap(trkCanvas, null, null, Date.now(), null, 'ja');
    expect(mock.texts.at(-1)).toMatch(/[\u3040-\u30ff\p{Script=Han}]/u);
    vi.resetModules();
  });
});
