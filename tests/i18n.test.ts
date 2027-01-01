import { describe, expect, it } from 'vitest';
import { ensureLanguage, isLanguageLoaded, LANGS, translate } from '../src/i18n';

describe('i18n tables', () => {
  it('keeps en and zh built in and loads extra locales on demand', async () => {
    expect(LANGS).toEqual(['zh', 'en', 'ja', 'ko', 'ru', 'es', 'pt', 'fr']);
    expect(isLanguageLoaded('en')).toBe(true);
    expect(isLanguageLoaded('zh')).toBe(true);
    await expect(ensureLanguage('en', () => Promise.reject(new Error('should not run')))).resolves.toBe(true);
    await expect(ensureLanguage('zh', () => Promise.reject(new Error('should not run')))).resolves.toBe(true);

    // Before loading, extra locale falls back to English cleanly.
    if (!isLanguageLoaded('ja')) {
      expect(translate('ja', 'altitude')).toBe(translate('en', 'altitude'));
    }
    await Promise.all(LANGS.map((code) => ensureLanguage(code)));
    for (const lang of LANGS) {
      expect(isLanguageLoaded(lang)).toBe(true);
      expect(translate(lang, 'passTitle').length).toBeGreaterThan(0);
      expect(translate(lang, 'subtitle')).toContain('ORBIT WATCH 2.5');
    }
    expect(translate('ja', 'altitude')).not.toBe(translate('en', 'altitude'));
    expect(translate('ru', 'altitude')).not.toBe(translate('en', 'altitude'));
  });

  it('does not cache failed locale loads so subsequent retries succeed', async () => {
    const fakeLang = 'tlh' as unknown as (typeof LANGS)[number];
    let attempts = 0;
    const first = await ensureLanguage(fakeLang, async () => {
      attempts += 1;
      throw new Error('network error');
    });
    expect(first).toBe(false);
    expect(attempts).toBe(1);
    expect(isLanguageLoaded(fakeLang)).toBe(false);
    const second = await ensureLanguage(fakeLang, async () => {
      attempts += 1;
      return { default: {} as ReturnType<typeof Object> };
    });
    expect(second).toBe(true);
    expect(attempts).toBe(2);
  });
});
