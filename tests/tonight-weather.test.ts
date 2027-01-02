import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CloudForecast } from '../src/data/cloud-forecast';

class FakeEl {
  textContent = '';
  href = '';
  disabled = false;
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  listeners = new Map<string, Array<() => unknown>>();
  setAttribute(name: string, value: string) { this.attrs.set(name, value); }
  getAttribute(name: string) { return this.attrs.get(name) ?? null; }
  addEventListener(name: string, fn: () => unknown) {
    const list = this.listeners.get(name) ?? [];
    list.push(fn);
    this.listeners.set(name, list);
  }
  async click() {
    for (const fn of [...(this.listeners.get('click') ?? [])]) await fn();
  }
}

describe('mountTonightWeather aria-disabled behavior', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock('../src/data/cloud-forecast');
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  function setup(requestImpl: () => Promise<CloudForecast>) {
    const panel = new FakeEl();
    const button = new FakeEl();
    const status = new FakeEl();
    const source = new FakeEl();
    const map = new Map<string, FakeEl>([
      ['tonight-weather', panel],
      ['tonight-cloud-go', button],
      ['tonight-cloud-status', status],
      ['tonight-cloud-source', source],
    ]);
    vi.stubGlobal('document', { getElementById: (id: string) => map.get(id) ?? null });
    vi.stubGlobal('window', {
      setTimeout: (cb: () => void, ms: number) => globalThis.setTimeout(cb, ms) as unknown as number,
      clearTimeout: (id: number) => globalThis.clearTimeout(id),
    });
    const requestCloudForecast = vi.fn(requestImpl);
    vi.doMock('../src/data/cloud-forecast', () => ({
      CLOUD_MAX_AGE_MS: 3600_000,
      CLOUD_SOURCE: 'https://open-meteo.com/',
      cloudCityKey: (c: { lat: number; lon: number }) => `${c.lat},${c.lon}`,
      cloudNear: () => null,
      requestCloudForecast,
    }));
    return { panel, button, status, requestCloudForecast };
  }

  it('keeps button enabled with aria-disabled="true" during fetch, blocks duplicate clicks, and resets after resolve', async () => {
    let resolveFetch!: (val: CloudForecast) => void;
    const { panel, button, requestCloudForecast } = setup(() => new Promise<CloudForecast>((resolve) => {
      resolveFetch = resolve;
    }));
    const { mountTonightWeather } = await import('../src/ui/tonight-weather');
    let city: { lat: number; lon: number; tz: string } | null = null;
    const changed = vi.fn();
    const weather = mountTonightWeather({
      language: () => 'en',
      city: () => city,
      changed,
    });

    weather.sync();
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-disabled')).toBe('false');

    city = { lat: 39.9, lon: 116.4, tz: 'Asia/Shanghai' };
    weather.sync();
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('false');

    const pending = button.click();
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(panel.dataset.state).toBe('loading');
    expect(panel.getAttribute('aria-busy')).toBe('true');

    // Duplicate click while loading must be ignored by active guard.
    await button.click();
    expect(requestCloudForecast).toHaveBeenCalledTimes(1);

    resolveFetch({ receivedMs: Date.now(), samples: [] } as unknown as CloudForecast);
    await pending;

    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('false');
    expect(panel.dataset.state).toBe('ready');
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('clears aria-disabled="true" and preserves focusability when fetch rejects', async () => {
    const { panel, button } = setup(() => Promise.reject(new Error('offline')));
    const { mountTonightWeather } = await import('../src/ui/tonight-weather');
    const weather = mountTonightWeather({
      language: () => 'zh',
      city: () => ({ lat: 39.9, lon: 116.4, tz: 'Asia/Shanghai' }),
      changed: () => {},
    });
    weather.sync();

    await button.click();
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('false');
    expect(panel.dataset.state).toBe('error');
  });
});

describe('tonightWeatherLabels 8-locale coverage', () => {
  it('localizes all weather labels across 8 locales with Intl locale tags and en fallback', async () => {
    const { ensureTonightLanguage } = await import('../src/ui/tonight-i18n');
    await Promise.all((['ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const).map((l) => ensureTonightLanguage(l)));
    const { tonightWeatherLabels } = await import('../src/ui/tonight-weather');
    const expectedLocales: Record<string, string> = {
      en: 'en-GB', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR',
      ru: 'ru-RU', es: 'es-ES', pt: 'pt-PT', fr: 'fr-FR',
    };
    const en = tonightWeatherLabels('en');
    for (const [lang, locale] of Object.entries(expectedLocales)) {
      const labels = tonightWeatherLabels(lang);
      expect(labels.locale, `${lang}.locale`).toBe(locale);
      expect(labels.checked, `${lang}.checked placeholder`).toContain('{time}');
      for (const [key, value] of Object.entries(labels)) {
        if (key === 'locale') continue;
        expect(value.trim().length, `${lang}.${key} empty`).toBeGreaterThan(0);
        expect(value, `${lang}.${key} fullstop space`).not.toContain('。 ');
        expect(value, `${lang}.${key} double space`).not.toContain('  ');
        if (lang !== 'zh' && lang !== 'ja') {
          expect(value, `${lang}.${key} Han residue`).not.toMatch(/[\u4e00-\u9fff]/);
        }
        if (lang !== 'en') {
          expect(value, `${lang}.${key} localized`).not.toBe(en[key as keyof typeof en]);
        }
      }
    }
    expect(tonightWeatherLabels('xx')).toEqual(en);
  });
});
