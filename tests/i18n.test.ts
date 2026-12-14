import { describe, expect, it } from 'vitest';
import { LANGS, translate } from '../src/i18n';

describe('i18n tables', () => {
  it('covers eight languages with non-empty strings', () => {
    expect(LANGS).toEqual(['zh', 'en', 'ja', 'ko', 'ru', 'es', 'pt', 'fr']);
    for (const lang of LANGS) {
      expect(translate(lang, 'passTitle').length).toBeGreaterThan(0);
      expect(translate(lang, 'subtitle')).toContain('ORBIT WATCH 2.5');
    }
    expect(translate('ja', 'altitude')).not.toBe(translate('en', 'altitude'));
    expect(translate('ru', 'altitude')).not.toBe(translate('en', 'altitude'));
  });
});
