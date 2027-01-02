import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Lang } from '../src/i18n';
import {
  TONIGHT_LANGS,
  TONIGHT_TABLE_SIZES,
  ensureTonightLanguage,
  isTonightLanguageLoaded,
  tonightLanguageFailed,
  tonightLocaleFallbackNotice,
  tonightLocalePack,
} from '../src/ui/tonight-i18n';

const HAN_RE = /[\u4e00-\u9fff]/;
const PLACEHOLDER_RE = /\{[a-z]+\}/g;
const EXPECTED_PLACEHOLDERS = (value: string) => [...(value.match(PLACEHOLDER_RE) ?? [])].sort();
const EXTRA_LANGS: readonly Lang[] = ['ja', 'ko', 'ru', 'es', 'pt', 'fr'];

const PIPE_FIELDS = [
  'tonightUi',
  'skyUi',
  'weatherUi',
  'observingUi',
  'fieldUi',
  'cardUi',
  'cardImageUi',
] as const;

describe('tonight-i18n (8 locales + fallback)', () => {
  beforeAll(async () => {
    const results = await Promise.all(EXTRA_LANGS.map((lang) => ensureTonightLanguage(lang)));
    expect(results).toEqual(EXTRA_LANGS.map(() => true));
  });

  it('covers all 8 locales with exact slot counts', () => {
    expect(TONIGHT_LANGS).toEqual(['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr']);
    const expectedIntls = new Set<string>();
    for (const lang of TONIGHT_LANGS) {
      const res = tonightLocalePack(lang);
      expect(res.lang).toBe(lang);
      expectedIntls.add(res.pack.locale);
      expect(res.pack.compass.split(' ').length).toBe(TONIGHT_TABLE_SIZES.compass);
      expect(res.pack.starters.length).toBe(TONIGHT_TABLE_SIZES.starters);
      expect(res.pack.cities.length).toBe(TONIGHT_TABLE_SIZES.cities);
      for (const field of PIPE_FIELDS) {
        expect(res.pack[field].split('|').length, `${lang}.${field}`).toBe(TONIGHT_TABLE_SIZES[field]);
      }
      expect(isTonightLanguageLoaded(lang), `${lang} loaded`).toBe(true);
      expect(tonightLanguageFailed(lang), `${lang} not failed`).toBe(false);
    }
    expect(expectedIntls.size).toBe(TONIGHT_LANGS.length);
  });

  it('has clean, non-empty, placeholder-safe copy without Han residue outside zh/ja', () => {
    const en = tonightLocalePack('en').pack;
    for (const lang of TONIGHT_LANGS) {
      const { pack } = tonightLocalePack(lang);
      const allowHan = lang === 'zh' || lang === 'ja';
      const checks: Array<[string, string, string]> = [];
      pack.compass.split(' ').forEach((v, i) => checks.push([`compass[${i}]`, v, en.compass.split(' ')[i]]));
      pack.starters.forEach((v, i) => checks.push([`starters[${i}]`, v, en.starters[i]]));
      pack.cities.forEach((v, i) => checks.push([`cities[${i}]`, v, en.cities[i]]));
      for (const field of PIPE_FIELDS) {
        const vals = pack[field].split('|');
        const enVals = en[field].split('|');
        vals.forEach((v, i) => checks.push([`${field}[${i}]`, v, enVals[i]]));
      }
      for (const [label, val, enVal] of checks) {
        expect(val.trim().length, `${lang}.${label}`).toBeGreaterThan(0);
        expect(val, `${lang}.${label} double space`).not.toContain('  ');
        expect(val, `${lang}.${label} period-space`).not.toContain('。 ');
        expect(EXPECTED_PLACEHOLDERS(val), `${lang}.${label} placeholders`).toEqual(EXPECTED_PLACEHOLDERS(enVal));
        if (!allowHan) expect(HAN_RE.test(val), `${lang}.${label} Han: ${val}`).toBe(false);
      }
    }
  });

  it('falls back to English for unknown codes', () => {
    expect(tonightLocalePack('xx')).toEqual({ lang: 'en', pack: tonightLocalePack('en').pack });
    expect(tonightLocalePack('')).toEqual({ lang: 'en', pack: tonightLocalePack('en').pack });
  });

  it('formats a concise offline fallback notice with retry label', () => {
    expect(tonightLocaleFallbackNotice('ja')).toEqual({
      text: 'Language pack unavailable offline (JA) — showing English.',
      retry: 'Retry',
    });
    expect(tonightLocaleFallbackNotice('')).toEqual({
      text: 'Language pack unavailable offline (EN) — showing English.',
      retry: 'Retry',
    });
  });
});

describe('tonight-i18n lazy loading', () => {
  it('keeps en/zh synchronous with zero loader calls and falls back to en before load', async () => {
    vi.resetModules();
    const mod = await import('../src/ui/tonight-i18n');
    const spy = vi.fn(async () => ({ default: mod.tonightLocalePack('en').pack }));

    expect(mod.isTonightLanguageLoaded('en')).toBe(true);
    expect(mod.isTonightLanguageLoaded('zh')).toBe(true);
    expect(mod.isTonightLanguageLoaded('ja')).toBe(false);
    expect(mod.tonightLocalePack('ja').lang).toBe('en');
    expect(mod.tonightLocalePack('ja').pack.locale).toBe('en-GB');

    expect(await mod.ensureTonightLanguage('en', { loader: spy })).toBe(true);
    expect(await mod.ensureTonightLanguage('zh', { loader: spy })).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });

  it('deduplicates concurrent loads for the same locale', async () => {
    vi.resetModules();
    const mod = await import('../src/ui/tonight-i18n');
    const jaPack = (await import('../src/ui/tonight-locales/ja')).default;
    let resolvePack!: (value: { default: typeof jaPack }) => void;
    const loader = vi.fn(() => new Promise<{ default: typeof jaPack }>((resolve) => {
      resolvePack = resolve;
    }));

    const p1 = mod.ensureTonightLanguage('ja', { loader });
    const p2 = mod.ensureTonightLanguage('ja', { loader });
    expect(loader).toHaveBeenCalledTimes(1);

    resolvePack({ default: jaPack });
    expect(await Promise.all([p1, p2])).toEqual([true, true]);
    expect(mod.isTonightLanguageLoaded('ja')).toBe(true);
    expect(mod.tonightLocalePack('ja').lang).toBe('ja');
    expect(mod.tonightLanguageFailed('ja')).toBe(false);
  });

  it('blocks automatic retries after failure and recovers on explicit retry', async () => {
    vi.resetModules();
    const mod = await import('../src/ui/tonight-i18n');
    const ruPack = (await import('../src/ui/tonight-locales/ru')).default;
    let calls = 0;
    const loader = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new Error('network abort');
      return { default: ruPack };
    });

    expect(await mod.ensureTonightLanguage('ru', { loader })).toBe(false);
    expect(mod.tonightLanguageFailed('ru')).toBe(true);
    expect(mod.isTonightLanguageLoaded('ru')).toBe(false);
    expect(mod.tonightLocalePack('ru').lang).toBe('en');

    // Background refresh skips retry automatically.
    expect(await mod.ensureTonightLanguage('ru', { loader })).toBe(false);
    expect(loader).toHaveBeenCalledTimes(1);

    // Explicit user retry resets gate and loads cleanly.
    expect(await mod.ensureTonightLanguage('ru', { retry: true, loader })).toBe(true);
    expect(loader).toHaveBeenCalledTimes(2);
    expect(mod.tonightLanguageFailed('ru')).toBe(false);
    expect(mod.isTonightLanguageLoaded('ru')).toBe(true);
    expect(mod.tonightLocalePack('ru').lang).toBe('ru');
  });
});

describe('tonight offline fallback notice export', () => {
  it('stays hidden until load fails and recovers cleanly via retry flag', async () => {
    vi.resetModules();
    const mod = await import('../src/ui/tonight-i18n');
    expect(mod.tonightLanguageFailed('ko')).toBe(false);
    const failLoader = vi.fn(async () => { throw new Error('offline'); });
    expect(await mod.ensureTonightLanguage('ko', { loader: failLoader })).toBe(false);
    expect(mod.tonightLanguageFailed('ko')).toBe(true);
    expect(mod.isTonightLanguageLoaded('ko')).toBe(false);
    expect(tonightLocaleFallbackNotice('ko').text).toContain('KO');
  });

  it('uses English spacing in skyFigureLabels while ja pack is unloaded', async () => {
    vi.resetModules();
    const skyMod = await import('../src/ui/tonight-sky');
    expect(skyMod.skyFigureLabels('ja').arrowKey).toBe('Follow the arrow. North is up, east is right, the rim is the horizon, and the center is overhead.');
  });
});
