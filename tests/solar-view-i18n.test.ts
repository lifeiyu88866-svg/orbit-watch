import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Lang } from '../src/i18n';
import {
  SOLAR_LANDMARK_KEYS,
  SOLAR_LANGS,
  SOLAR_NAME_KEYS,
  SOLAR_PLANET_KEYS,
  SOLAR_TABLE_SIZES,
  SOLAR_UI_KEYS,
  ensureSolarLanguage,
  fillSolarTemplate,
  isSolarLanguageLoaded,
  solarLanguageFailed,
  solarLocaleFallbackNotice,
  solarViewLabels,
} from '../src/ui/solar-view-i18n';

const HAN_RE = /[\u4e00-\u9fff]/;
const PLACEHOLDER_RE = /\{[a-z]+\}/g;
const EXPECTED_PLACEHOLDERS = (value: string) => [...(value.match(PLACEHOLDER_RE) ?? [])].sort();
const EXTRA_LANGS: readonly Lang[] = ['ja', 'ko', 'ru', 'es', 'pt', 'fr'];

describe('solar-view-i18n (8 locales + fallback)', () => {
  beforeAll(async () => {
    const results = await Promise.all(EXTRA_LANGS.map((lang) => ensureSolarLanguage(lang)));
    expect(results).toEqual(EXTRA_LANGS.map(() => true));
  });

  it('covers all 8 locales with exact slot counts', () => {
    expect(SOLAR_LANGS).toEqual(['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr']);
    expect(SOLAR_TABLE_SIZES).toEqual({ names: 20, notes: 9, landmarks: 9, ui: 198 });
    for (const lang of SOLAR_LANGS) {
      const loc = solarViewLabels(lang);
      expect(loc.lang).toBe(lang);
      expect(Object.keys(loc.names).length).toBe(SOLAR_TABLE_SIZES.names);
      expect(Object.keys(loc.notes).length).toBe(SOLAR_TABLE_SIZES.notes);
      expect(Object.keys(loc.landmarks).length).toBe(SOLAR_TABLE_SIZES.landmarks);
      expect(Object.keys(loc.ui).length).toBe(SOLAR_TABLE_SIZES.ui);
    }
  });

  it('has non-empty, clean, placeholder-safe copy for every locale', () => {
    const en = solarViewLabels('en');
    for (const lang of SOLAR_LANGS) {
      const loc = solarViewLabels(lang);
      const allowHan = lang === 'zh' || lang === 'ja';

      for (const key of SOLAR_NAME_KEYS) {
        const val = loc.names[key];
        expect(val.trim().length, `${lang}.names.${key}`).toBeGreaterThan(0);
        expect(val, `${lang}.names.${key} double space`).not.toContain('  ');
        expect(val, `${lang}.names.${key} period-space`).not.toContain('。 ');
        if (!allowHan) expect(HAN_RE.test(val), `${lang}.names.${key} Han: ${val}`).toBe(false);
      }

      for (const key of SOLAR_PLANET_KEYS) {
        const val = loc.notes[key];
        expect(val.trim().length, `${lang}.notes.${key}`).toBeGreaterThan(0);
        expect(val, `${lang}.notes.${key} double space`).not.toContain('  ');
        expect(val, `${lang}.notes.${key} period-space`).not.toContain('。 ');
        if (!allowHan) expect(HAN_RE.test(val), `${lang}.notes.${key} Han: ${val}`).toBe(false);
        if (lang !== 'en') expect(val, `${lang}.notes.${key} must differ from en`).not.toBe(en.notes[key]);
      }

      for (const key of SOLAR_LANDMARK_KEYS) {
        const val = loc.landmarks[key];
        expect(val.trim().length, `${lang}.landmarks.${key}`).toBeGreaterThan(0);
        expect(val, `${lang}.landmarks.${key} double space`).not.toContain('  ');
        expect(val, `${lang}.landmarks.${key} period-space`).not.toContain('。 ');
        expect(val, `${lang}.landmarks.${key} unescaped \\\\n`).not.toContain('\\n');
        if (en.landmarks[key].includes('\n')) {
          expect(val, `${lang}.landmarks.${key} newline`).toContain('\n');
        }
        if (!allowHan) expect(HAN_RE.test(val), `${lang}.landmarks.${key} Han: ${val}`).toBe(false);
      }

      for (const key of SOLAR_UI_KEYS) {
        const val = loc.ui[key];
        expect(val.trim().length, `${lang}.ui.${key}`).toBeGreaterThan(0);
        expect(val, `${lang}.ui.${key} double space`).not.toContain('  ');
        expect(val, `${lang}.ui.${key} period-space`).not.toContain('。 ');
        expect(EXPECTED_PLACEHOLDERS(val), `${lang}.ui.${key} placeholders`)
          .toEqual(EXPECTED_PLACEHOLDERS(en.ui[key]));
        if (!allowHan) expect(HAN_RE.test(val), `${lang}.ui.${key} Han: ${val}`).toBe(false);
      }

      if (lang !== 'en') {
        expect(loc.ui.title, `${lang}.ui.title`).not.toBe(en.ui.title);
        expect(loc.ui.subtitle, `${lang}.ui.subtitle`).not.toBe(en.ui.subtitle);
        expect(loc.ui.orbitOverview, `${lang}.ui.orbitOverview`).not.toBe(en.ui.orbitOverview);
        expect(loc.ui.savePng, `${lang}.ui.savePng`).not.toBe(en.ui.savePng);
        expect(loc.ui.capDefault, `${lang}.ui.capDefault`).not.toBe(en.ui.capDefault);
        expect(loc.ui.obsOffline, `${lang}.ui.obsOffline`).not.toBe(en.ui.obsOffline);
        expect(loc.ui.obsRetry, `${lang}.ui.obsRetry`).not.toBe(en.ui.obsRetry);
        expect(loc.ui.cosmicScale, `${lang}.ui.cosmicScale`).not.toBe(en.ui.cosmicScale);
        expect(loc.ui.cosmicOffline, `${lang}.ui.cosmicOffline`).not.toBe(en.ui.cosmicOffline);
      }
    }
  });

  it('uses distinct Intl locale tags and accurate astronomical body names', () => {
    expect(solarViewLabels('en').names.pluto).toBe('Pluto');
    expect(solarViewLabels('zh').names.pluto).toBe('冥王星');
    expect(solarViewLabels('ja').names.pluto).toBe('冥王星');
    expect(solarViewLabels('ko').names.pluto).toBe('명왕성');
    expect(solarViewLabels('ru').names.pluto).toBe('Плутон');
    expect(solarViewLabels('es').names.pluto).toBe('Plutón');
    expect(solarViewLabels('pt').names.pluto).toBe('Plutão');
    expect(solarViewLabels('fr').names.pluto).toBe('Pluton');
    expect(solarViewLabels('fr').names.ceres).toBe('Cérès');
    expect(solarViewLabels('ru').names.comet67p).toContain('Чурюмова');
    const intls = new Set(SOLAR_LANGS.map((l) => solarViewLabels(l).intl));
    expect(intls.size).toBe(SOLAR_LANGS.length);
  });

  it('falls back to English for unknown language codes', () => {
    expect(solarViewLabels('xx' as Lang)).toEqual(solarViewLabels('en'));
    expect(solarViewLabels('' as Lang)).toEqual(solarViewLabels('en'));
  });

  it('interpolates templates safely', () => {
    expect(fillSolarTemplate(solarViewLabels('en').ui.backTo, { body: 'Jupiter' })).toBe('Back to Jupiter');
    expect(fillSolarTemplate(solarViewLabels('zh').ui.backTo, { body: '木星' })).toBe('返回木星');
    expect(fillSolarTemplate(solarViewLabels('ja').ui.charonAngle, { deg: 123 })).toBe('カロン方位 123°');
    expect(fillSolarTemplate(solarViewLabels('ru').ui.moonEntry, { parent: 'Плутон', moon: 'Харон' }))
      .toBe('Плутон · Показать кнопку крупного плана «Харон»');
    for (const lang of ['zh', 'ja'] as const) {
      const { ui } = solarViewLabels(lang);
      expect(ui.descComet + ui.descCometPath).not.toContain('。 ');
      expect(ui.monthSpanCompact + ui.capBeltDust).not.toContain('。 ');
      expect(ui.descCharon + ui.descCharonKubrick).not.toContain('。 ');
      expect(ui.creditCharon3 + ui.creditUtc).not.toContain('。 ');
    }
  });

  it('keeps en/zh built-in and marks preloaded extra locales as loaded', () => {
    for (const lang of SOLAR_LANGS) {
      expect(isSolarLanguageLoaded(lang), `${lang} loaded`).toBe(true);
      expect(solarLanguageFailed(lang), `${lang} not failed`).toBe(false);
    }
  });

  it('formats a concise offline fallback notice with retry label', () => {
    expect(solarLocaleFallbackNotice('ja')).toEqual({
      text: 'Language pack unavailable offline (JA) — showing English.',
      retry: 'Retry',
    });
    expect(solarLocaleFallbackNotice('ru')).toEqual({
      text: 'Language pack unavailable offline (RU) — showing English.',
      retry: 'Retry',
    });
    expect(solarLocaleFallbackNotice('')).toEqual({
      text: 'Language pack unavailable offline (EN) — showing English.',
      retry: 'Retry',
    });
  });
});

describe('solar-view-i18n lazy loading', () => {
  it('keeps en/zh synchronous with zero loader calls and falls back to en before load', async () => {
    vi.resetModules();
    const mod = await import('../src/ui/solar-view-i18n');
    const spy = vi.fn(async () => ({ default: { names: '', notes: '', landmarks: '', ui: '' } }));

    expect(mod.isSolarLanguageLoaded('en')).toBe(true);
    expect(mod.isSolarLanguageLoaded('zh')).toBe(true);
    expect(mod.isSolarLanguageLoaded('ja')).toBe(false);
    expect(mod.solarViewLabels('ja').lang).toBe('en');
    expect(mod.solarViewLabels('ja').names.pluto).toBe('Pluto');

    expect(await mod.ensureSolarLanguage('en', { loader: spy })).toBe(true);
    expect(await mod.ensureSolarLanguage('zh', { loader: spy })).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });

  it('deduplicates concurrent loads for the same locale', async () => {
    vi.resetModules();
    const mod = await import('../src/ui/solar-view-i18n');
    const jaPack = (await import('../src/ui/solar-view-locales/ja')).default;
    let resolvePack!: (value: { default: typeof jaPack }) => void;
    const loader = vi.fn(() => new Promise<{ default: typeof jaPack }>((resolve) => {
      resolvePack = resolve;
    }));

    const p1 = mod.ensureSolarLanguage('ja', { loader });
    const p2 = mod.ensureSolarLanguage('ja', { loader });
    expect(loader).toHaveBeenCalledTimes(1);

    resolvePack({ default: jaPack });
    expect(await Promise.all([p1, p2])).toEqual([true, true]);
    expect(mod.isSolarLanguageLoaded('ja')).toBe(true);
    expect(mod.solarViewLabels('ja').lang).toBe('ja');
  });

  it('blocks automatic retries after failure and recovers on explicit retry', async () => {
    vi.resetModules();
    const mod = await import('../src/ui/solar-view-i18n');
    const ruPack = (await import('../src/ui/solar-view-locales/ru')).default;
    let calls = 0;
    const loader = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new Error('network abort');
      return { default: ruPack };
    });

    expect(await mod.ensureSolarLanguage('ru', { loader })).toBe(false);
    expect(mod.solarLanguageFailed('ru')).toBe(true);
    expect(mod.isSolarLanguageLoaded('ru')).toBe(false);
    expect(mod.solarViewLabels('ru').lang).toBe('en');

    // Background refresh (default retry: false) must skip without calling loader.
    expect(await mod.ensureSolarLanguage('ru', { loader })).toBe(false);
    expect(loader).toHaveBeenCalledTimes(1);

    // Explicit user retry resets the gate and loads the pack cleanly.
    expect(await mod.ensureSolarLanguage('ru', { retry: true, loader })).toBe(true);
    expect(loader).toHaveBeenCalledTimes(2);
    expect(mod.solarLanguageFailed('ru')).toBe(false);
    expect(mod.isSolarLanguageLoaded('ru')).toBe(true);
    expect(mod.solarViewLabels('ru').lang).toBe('ru');
  });

  it('reports offline fallback notice code when a non-core pack fails to load', async () => {
    vi.resetModules();
    const mod = await import('../src/ui/solar-view-i18n');
    expect(mod.solarLanguageFailed('ko')).toBe(false);
    const failLoader = vi.fn(async () => { throw new Error('offline'); });
    expect(await mod.ensureSolarLanguage('ko', { loader: failLoader })).toBe(false);
    expect(mod.solarLanguageFailed('ko')).toBe(true);
    expect(mod.isSolarLanguageLoaded('ko')).toBe(false);
    expect(mod.solarLocaleFallbackNotice('ko')).toEqual({
      text: 'Language pack unavailable offline (KO) — showing English.',
      retry: 'Retry',
    });
  });
});
