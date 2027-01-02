import { describe, expect, it, vi } from 'vitest';
import { ensureLanguage, LANGS } from '../src/i18n';
import {
  APOLLO_SITES,
  createLunarSystemLoader,
  formatApolloLocation,
  formatLunarNote,
  formatLunarReadout,
  lunarPhaseIndex,
} from '../src/ui/lunar-panel';

const flushPromises = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('lunar-panel helpers', () => {
  it('wraps elongation degrees across 0–360 when computing phase index', () => {
    expect(lunarPhaseIndex(0)).toBe(0);
    expect(lunarPhaseIndex(180)).toBe(4);
    expect(lunarPhaseIndex(359)).toBe(0);
    expect(lunarPhaseIndex(-90)).toBe(6);
  });

  it('formats Apollo landing sites and empty prompts in zh and en', () => {
    expect(formatApolloLocation(undefined, true)).toBe('选择任务，居中查看着陆区域');
    expect(formatApolloLocation(undefined, false)).toBe('Choose a mission to center its site');
    expect(formatApolloLocation(APOLLO_SITES[0], true)).toBe('阿波罗11 · 0.67416°N 23.47314°E');
    expect(formatApolloLocation(APOLLO_SITES[1], false)).toBe('Apollo 12 · 3.0128°S 23.4219°W');
  });

  it('formats lunar distance, phase name, and illumination readout', () => {
    const zh = formatLunarReadout({ elongationDeg: 180, moonDistanceKm: 384400.4, illumination: 0.996 }, true);
    expect(zh.phaseName).toBe('满月');
    expect(zh.illumination).toBe(100);
    expect(zh.readout).toContain('384,400');
    expect(zh.compact).toBe('满月 · 100% 受照');

    const en = formatLunarReadout({ elongationDeg: 90, moonDistanceKm: 400123, illumination: 0.5 }, false);
    expect(en.phaseName).toBe('First quarter');
    expect(en.readout).toContain('400,123 km centre to centre');
    expect(en.compact).toBe('First quarter · 50% lit');
  });

  it('adds an Apollo sites hint in non-moon views and omits it in moon close-up or map mode', () => {
    expect(formatLunarNote('pair', false, true)).toContain('月食。切换至「月球近景」可查看阿波罗着陆点。');
    expect(formatLunarNote('orbit', false, true)).toContain('月食。切换至「月球近景」可查看阿波罗着陆点。');
    expect(formatLunarNote('pair', false, true)).not.toContain('。 切换至');
    expect(formatLunarNote('orbit', false, false)).toContain('Switch to Moon close-up for Apollo sites.');
    expect(formatLunarNote('moon', false, true)).not.toContain('切换至「月球近景」');
    expect(formatLunarNote('pair', true, false)).not.toContain('Moon close-up');
  });

  it('localizes all helpers across 8 locales and falls back to en for unknown codes', async () => {
    await Promise.all(LANGS.map((code) => ensureLanguage(code)));
    const langs = ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'];
    const sample = { elongationDeg: 180, moonDistanceKm: 384400.4, illumination: 0.996 };
    const enEmpty = formatApolloLocation(undefined, 'en');
    const enSite = formatApolloLocation(APOLLO_SITES[0], 'en');
    const enRead = formatLunarReadout(sample, 'en');
    const enNote = formatLunarNote('pair', false, 'en');
    expect(formatApolloLocation(undefined, 'xx')).toBe(enEmpty);
    expect(formatApolloLocation(APOLLO_SITES[0], 'xx')).toBe(enSite);
    expect(formatLunarReadout(sample, 'xx')).toEqual(enRead);
    expect(formatLunarNote('pair', false, 'xx')).toBe(enNote);
    for (const lang of langs) {
      const empty = formatApolloLocation(undefined, lang);
      const site = formatApolloLocation(APOLLO_SITES[0], lang);
      const read = formatLunarReadout(sample, lang);
      const note = formatLunarNote('pair', false, lang);
      for (const txt of [empty, site, read.phaseName, read.readout, read.compact, note]) {
        expect(txt.trim().length).toBeGreaterThan(0);
        expect(txt).not.toContain('。 ');
        expect(txt).not.toMatch(/ {2}/);
        if (lang !== 'zh' && lang !== 'ja') expect(txt).not.toMatch(/\p{Script=Han}/u);
      }
      if (lang !== 'en') {
        expect(empty).not.toBe(enEmpty);
        expect(read.readout).not.toBe(enRead.readout);
        expect(note).not.toBe(enNote);
      }
    }
  });
});

describe('createLunarSystemLoader', () => {
  it('deduplicates concurrent requests, accumulates needOrbit, and stops once loaded', async () => {
    let resolveLoad!: (mod: { id: string }) => void;
    const load = vi.fn(() => new Promise<{ id: string }>((resolve) => {
      resolveLoad = resolve;
    }));
    const onReady = vi.fn();
    const loader = createLunarSystemLoader({
      load,
      isDisposed: () => false,
      isOrbitMode: () => false,
      onReady,
    });

    loader.request(false);
    loader.request(true);
    expect(load).toHaveBeenCalledTimes(1);
    expect(loader.isPending()).toBe(true);

    resolveLoad({ id: 'ok' });
    await flushPromises();

    expect(loader.isPending()).toBe(false);
    expect(loader.current()).toEqual({ id: 'ok' });
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(onReady).toHaveBeenCalledWith({ id: 'ok' }, true);

    loader.request(true);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('retries after rejection and honors disposed guard', async () => {
    const load = vi.fn<() => Promise<{ v: number }>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ v: 2 });
    const onReady = vi.fn();
    const onError = vi.fn();
    let disposed = false;
    const loader = createLunarSystemLoader({
      load,
      isDisposed: () => disposed,
      isOrbitMode: () => true,
      onReady,
      onError,
    });

    loader.request(false);
    await flushPromises();
    expect(loader.current()).toBeNull();
    expect(loader.isPending()).toBe(false);
    expect(onReady).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);

    loader.request(false);
    await flushPromises();
    expect(loader.current()).toEqual({ v: 2 });
    expect(onReady).toHaveBeenCalledWith({ v: 2 }, true);

    disposed = true;
    const disposedLoad = vi.fn(() => Promise.resolve({ v: 3 }));
    const disposedOnReady = vi.fn();
    const disposedLoader = createLunarSystemLoader({
      load: disposedLoad,
      isDisposed: () => true,
      isOrbitMode: () => false,
      onReady: disposedOnReady,
    });
    disposedLoader.request(true);
    expect(disposedLoad).not.toHaveBeenCalled();
    expect(disposedOnReady).not.toHaveBeenCalled();
  });
});
