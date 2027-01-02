import { describe, expect, it } from 'vitest';
import type { Lang } from '../src/i18n';
import {
  SOLAR_LANDMARK_KEYS,
  SOLAR_LANGS,
  SOLAR_NAME_KEYS,
  SOLAR_PLANET_KEYS,
  SOLAR_TABLE_SIZES,
  SOLAR_UI_KEYS,
  fillSolarTemplate,
  solarViewLabels,
} from '../src/ui/solar-view-i18n';

const HAN_RE = /[\u4e00-\u9fff]/;
const PLACEHOLDER_RE = /\{[a-z]+\}/g;
const EXPECTED_PLACEHOLDERS = (value: string) => [...(value.match(PLACEHOLDER_RE) ?? [])].sort();

describe('solar-view-i18n (8 locales + fallback)', () => {
  it('covers all 8 locales with exact slot counts', () => {
    expect(SOLAR_LANGS).toEqual(['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr']);
    expect(SOLAR_TABLE_SIZES).toEqual({ names: 20, notes: 9, landmarks: 9, ui: 194 });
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
});
