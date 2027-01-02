import { describe, expect, it, vi } from 'vitest';
import { applyLanguage, ensureLanguage, isLanguageLoaded, LANGS, translate, type I18nKey } from '../src/i18n';
import ja from '../src/i18n-locales/ja';
import ko from '../src/i18n-locales/ko';
import ru from '../src/i18n-locales/ru';
import es from '../src/i18n-locales/es';
import pt from '../src/i18n-locales/pt';
import fr from '../src/i18n-locales/fr';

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

  it('keeps all 8 locales non-empty, leak-free, and placeholder-aligned with en', () => {
    const extras = { ja, ko, ru, es, pt, fr } as const;
    const keys = Object.keys(ja) as I18nKey[];
    expect(keys.length).toBeGreaterThan(150);
    const placeholders = (text: string) =>
      [...text.matchAll(/\{[a-zA-Z0-9_]+\}/g)].map((m) => m[0]).sort().join(',');

    for (const key of keys) {
      const enText = translate('en', key);
      const enPh = placeholders(enText);
      for (const lang of ['zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const) {
        const value = lang === 'zh' ? translate('zh', key) : extras[lang][key];
        expect(typeof value, `${lang}.${key}`).toBe('string');
        expect(value.trim().length, `${lang}.${key} empty`).toBeGreaterThan(0);
        expect(value, `${lang}.${key} leak`).not.toMatch(/undefined|NaN|\[object /);
        expect(placeholders(value), `${lang}.${key} placeholders`).toBe(enPh);
      }
    }

    for (const [lang, table] of Object.entries(extras)) {
      expect(table.passTitle, `${lang}.passTitle`).not.toBe(translate('en', 'passTitle'));
      expect(Object.keys(table).length, `${lang} key count`).toBe(keys.length);
    }
    for (const lang of LANGS) {
      expect(translate(lang, 'continuousRegion'), `${lang}.continuousRegion distinct`).not.toBe(translate(lang, 'continuous'));
      expect(translate(lang, 'noEnter'), `${lang}.noEnter distinct`).not.toBe(translate(lang, 'noRise'));
      expect(translate(lang, 'noLeave'), `${lang}.noLeave distinct`).not.toBe(translate(lang, 'noSet'));
    }
    expect(translate('en', 'continuousRegion')).toMatch(/region/i);
    expect(translate('zh', 'continuousRegion')).toContain('区域');
    expect(translate('en', 'noEnter')).toMatch(/region.*entry/i);
    expect(translate('en', 'noLeave')).toMatch(/region.*exit/i);
    expect(translate('zh', 'noEnter')).toContain('区域');
    expect(translate('zh', 'noLeave')).toContain('区域');
    for (const lang of LANGS) {
      expect(translate(lang, 'nextPassIn'), `${lang}.nextPassIn`).toContain('{time}');
      expect(translate(lang, 'visibleFilter'), `${lang}.visibleFilter`).toContain('{shown}');
      expect(translate(lang, 'visibleFilter'), `${lang}.visibleFilter`).toContain('{total}');
      expect(translate(lang, 'moduleLoadFail'), `${lang}.moduleLoadFail`).toContain('{name}');
      if (lang !== 'en') {
        expect(translate(lang, 'nextPassIn'), `${lang}.nextPassIn localized`).not.toBe(translate('en', 'nextPassIn'));
        expect(translate(lang, 'visibleFilter'), `${lang}.visibleFilter localized`).not.toBe(translate('en', 'visibleFilter'));
        expect(translate(lang, 'sunEl'), `${lang}.sunEl localized`).not.toBe(translate('en', 'sunEl'));
        expect(translate(lang, 'layerUi'), `${lang}.layerUi localized`).not.toBe(translate('en', 'layerUi'));
        for (const k of [
          'watchToggle', 'ipInfoTip', 'consoleLeft', 'consoleTimebar', 'compareEmpty',
          'densitySummary', 'densityStarlinkReady', 'densityStarlinkOff',
          'remindNoPass', 'remindUnsupported', 'remindDenied', 'remindBody', 'remindSet',
          'lunarOpen', 'lunarLoadError',
          'noSelectedSat', 'screeningBusy', 'planBusy', 'watchlistEmpty', 'historyBusy', 'moduleLoadFail',
        ] as const) {
          expect(translate(lang, k), `${lang}.${k} localized`).not.toBe(translate('en', k));
        }
      }
      const layerSlots = translate(lang, 'layerUi').split('|');
      expect(layerSlots.length, `${lang}.layerUi slot count`).toBe(11);
      for (const [idx, slot] of layerSlots.entries()) {
        expect(slot.trim().length, `${lang}.layerUi[${idx}] empty`).toBeGreaterThan(0);
        expect(slot, `${lang}.layerUi[${idx}] fullstop space`).not.toContain('。 ');
        expect(slot, `${lang}.layerUi[${idx}] double space`).not.toContain('  ');
        if (lang !== 'zh' && lang !== 'ja') {
          expect(slot, `${lang}.layerUi[${idx}] Han residue`).not.toMatch(/[\u4e00-\u9fff]/);
        }
      }
    }
  });

  it('synchronizes aria-label for previously unlabeled form controls across en, zh, and ja', () => {
    const ids = [
      'lang-select', 'wall-clock', 'kp-info', 'view-prev', 'view-next', 'alt-min', 'alt-max',
      'inc-min', 'inc-max', 'coord-lat', 'coord-lon', 'coord-h', 'search', 'add-group',
      'station-filter', 'station-close', 'city-input', 'scrub', 'layers', 'speed', 'help-btn',
      'lunar-earlier', 'lunar-later', 'tonight-close', 'tonight-results', 'observe-close',
      'field-close', 'field-seek', 'offline-card-close', 'solar-close', 'surface-close',
      'surface-wider', 'surface-closer', 'surface-examples', 'models-close',
    ];
    const attrs = new Map<string, Record<string, string>>();
    const makeEl = (id: string) => {
      const store: Record<string, string> = {};
      attrs.set(id, store);
      return {
        setAttribute: (k: string, v: string) => { store[k] = v; },
        dataset: {},
        title: '',
        placeholder: '',
        textContent: '',
      };
    };
    const els = new Map(ids.map((id) => [id, makeEl(id)]));
    const consoleClose = { dataset: { i18n: 'close' }, textContent: 'Close' };
    const helpClose = { dataset: { i18n: 'close' }, textContent: 'Close' };
    const layersTitle = { textContent: 'Layers' };
    const layerKeys = ['labels', 'radar', 'quakes', 'flights', 'aurora', 'clouds', 'stars', 'graticule'];
    const layerButtons = layerKeys.map((layer) => ({ dataset: { layer }, textContent: '' }));
    vi.stubGlobal('document', {
      documentElement: { lang: 'en' },
      getElementById: (id: string) => els.get(id) ?? null,
      querySelector: (selector: string) => (selector === '.layers-title' ? layersTitle : null),
      querySelectorAll: (selector: string) => (
        selector === '[data-i18n]' ? [consoleClose, helpClose]
          : selector === '[data-layer]' ? layerButtons
          : []
      ),
    });
    try {
      applyLanguage('en');
      expect(attrs.get('search')?.['aria-label']).toBe(translate('en', 'searchPh'));
      expect(attrs.get('alt-min')?.['aria-label']).toBe('Alt km min');
      expect(attrs.get('alt-max')?.['aria-label']).toBe('Alt km max');
      expect(attrs.get('inc-min')?.['aria-label']).toBe('Inc ° min');
      expect(attrs.get('inc-max')?.['aria-label']).toBe('Inc ° max');
      expect(attrs.get('add-group')?.['aria-label']).toBe('Load group');
      expect(attrs.get('station-filter')?.['aria-label']).toBe('Find a station');
      expect(els.get('station-filter')?.placeholder).toBe('Find a station');
      expect(attrs.get('station-close')?.['aria-label']).toBe('Close');
      expect(els.get('station-close')?.textContent).toBe('Close');
      expect(attrs.get('city-input')?.['aria-label']).toBe(translate('en', 'cityPh'));
      expect(attrs.get('coord-h')?.['aria-label']).toBe(translate('en', 'height'));
      expect(consoleClose.textContent).toBe('Close');
      expect(helpClose.textContent).toBe('Close');
      expect(attrs.get('lang-select')?.['aria-label']).toBe('Language');
      expect(els.get('wall-clock')?.title).toBe('Local / UTC');
      expect(els.get('kp-info')?.title).toBe('Planetary K index (NOAA)');
      expect(attrs.get('tonight-close')?.['aria-label']).toBe('Close');
      expect(attrs.get('observe-close')?.['aria-label']).toBe('Return to passes');
      expect(attrs.get('surface-examples')?.['aria-label']).toBe('Imagery location');

      applyLanguage('zh');
      expect(attrs.get('search')?.['aria-label']).toBe(translate('zh', 'searchPh'));
      expect(attrs.get('alt-min')?.['aria-label']).toBe(`${translate('zh', 'altRange')} 最小`);
      expect(attrs.get('alt-max')?.['aria-label']).toBe(`${translate('zh', 'altRange')} 最大`);
      expect(attrs.get('inc-min')?.['aria-label']).toBe(`${translate('zh', 'incRange')} 最小`);
      expect(attrs.get('inc-max')?.['aria-label']).toBe(`${translate('zh', 'incRange')} 最大`);
      expect(attrs.get('add-group')?.['aria-label']).toBe('加载分组');
      expect(attrs.get('station-filter')?.['aria-label']).toBe('筛选地面站');
      expect(els.get('station-filter')?.placeholder).toBe('筛选地面站');
      expect(attrs.get('station-close')?.['aria-label']).toBe('关闭');
      expect(els.get('station-close')?.textContent).toBe('关闭');
      expect(attrs.get('city-input')?.['aria-label']).toBe(translate('zh', 'cityPh'));
      expect(attrs.get('coord-h')?.['aria-label']).toBe(translate('zh', 'height'));
      expect(consoleClose.textContent).toBe('关闭');
      expect(helpClose.textContent).toBe('关闭');
      expect(attrs.get('lang-select')?.['aria-label']).toBe('语言');
      expect(els.get('wall-clock')?.title).toBe('本地 / UTC');
      expect(els.get('kp-info')?.title).toBe('地磁 Kp 指数（NOAA）');
      expect(attrs.get('speed')?.['aria-label']).toBe('倍速');
      expect(attrs.get('help-btn')?.['aria-label']).toBe('键盘快捷键');
      expect(attrs.get('lunar-earlier')?.['aria-label']).toBe('前一天');
      expect(attrs.get('lunar-later')?.['aria-label']).toBe('后一天');
      expect(attrs.get('tonight-close')?.['aria-label']).toBe('关闭');
      expect(attrs.get('tonight-results')?.['aria-label']).toBe('过境预报');
      expect(attrs.get('observe-close')?.['aria-label']).toBe('返回过境列表');
      expect(attrs.get('field-close')?.['aria-label']).toBe('返回过境列表');
      expect(attrs.get('field-seek')?.['aria-label']).toBe('演练时间轴');
      expect(attrs.get('offline-card-close')?.['aria-label']).toBe('返回');
      expect(attrs.get('solar-close')?.['aria-label']).toBe('关闭太阳系');
      expect(attrs.get('surface-close')?.['aria-label']).toBe('关闭');
      expect(attrs.get('surface-wider')?.['aria-label']).toBe('缩小');
      expect(attrs.get('surface-closer')?.['aria-label']).toBe('放大');
      expect(attrs.get('surface-examples')?.['aria-label']).toBe('影像地点');
      expect(attrs.get('models-close')?.['aria-label']).toBe('关闭');

      applyLanguage('ja');
      expect(attrs.get('search')?.['aria-label']).toBe(ja.searchPh);
      expect(attrs.get('alt-min')?.['aria-label']).toBe(`${ja.altRange} 最小`);
      expect(attrs.get('inc-max')?.['aria-label']).toBe(`${ja.incRange} 最大`);
      expect(layersTitle.textContent).toBe('レイヤー');
      expect(layerButtons[0].textContent).toBe('地名ラベル B');
      expect(attrs.get('city-input')?.['aria-label']).toBe(ja.cityPh);
      expect(attrs.get('coord-h')?.['aria-label']).toBe(ja.height);
      expect(attrs.get('add-group')?.['aria-label']).toBe('Load group');
      expect(attrs.get('station-filter')?.['aria-label']).toBe('Find a station');
      expect(attrs.get('station-close')?.['aria-label']).toBe(ja.close);
      expect(els.get('station-close')?.textContent).toBe(ja.close);
      expect(consoleClose.textContent).toBe(ja.close);
      expect(helpClose.textContent).toBe(ja.close);
      expect(attrs.get('tonight-close')?.['aria-label']).toBe(ja.close);
      expect(attrs.get('surface-close')?.['aria-label']).toBe(ja.close);
      expect(attrs.get('models-close')?.['aria-label']).toBe(ja.close);

      for (const [code, table] of Object.entries({ ja, ko, ru, es, pt, fr }) as Array<['ja' | 'ko' | 'ru' | 'es' | 'pt' | 'fr', typeof ja]>) {
        applyLanguage(code);
        const [minS, maxS, lTitle, ...lBtns] = table.layerUi.split('|');
        expect(attrs.get('alt-min')?.['aria-label'], `${code} alt-min`).toBe(`${table.altRange}${minS}`);
        expect(attrs.get('inc-max')?.['aria-label'], `${code} inc-max`).toBe(`${table.incRange}${maxS}`);
        expect(layersTitle.textContent, `${code} layers-title`).toBe(lTitle);
        expect(layerButtons.map((b) => b.textContent), `${code} layer buttons`).toEqual(lBtns);
        expect(els.get('station-close')?.textContent, `${code} station-close text`).toBe(table.close);
        expect(attrs.get('station-close')?.['aria-label'], `${code} station-close aria`).toBe(table.close);
        expect(els.get('station-filter')?.placeholder, `${code} station-filter`).toBe('Find a station');
        expect(els.get('station-filter')?.placeholder, `${code} station-filter zh residue`).not.toMatch(/[\u4e00-\u9fff]/);
        expect(consoleClose.textContent, `${code} console-close`).toBe(table.close);
        expect(helpClose.textContent, `${code} help-close`).toBe(table.close);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
