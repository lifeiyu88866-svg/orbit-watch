import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { applyLanguage, ensureLanguage, getLunarLocalePacked, isLanguageLoaded, LANGS, languageFailed, localeFallbackNotice, translate, type I18nKey } from '../src/i18n';
import ja, { lunarUi as jaLunar } from '../src/i18n-locales/ja';
import ko, { lunarUi as koLunar } from '../src/i18n-locales/ko';
import ru, { lunarUi as ruLunar } from '../src/i18n-locales/ru';
import es, { lunarUi as esLunar } from '../src/i18n-locales/es';
import pt, { lunarUi as ptLunar } from '../src/i18n-locales/pt';
import fr, { lunarUi as frLunar } from '../src/i18n-locales/fr';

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
    expect(languageFailed(fakeLang)).toBe(true);
    const notice = localeFallbackNotice('ja');
    expect(notice.text).toContain('JA');
    expect(notice.retry.length).toBeGreaterThan(0);
    // Without retry:true, background call is skipped by the retry gate.
    const skipped = await ensureLanguage(fakeLang, {
      loader: async () => {
        attempts += 1;
        return { default: {} as ReturnType<typeof Object> };
      },
    });
    expect(skipped).toBe(false);
    expect(attempts).toBe(1);
    const second = await ensureLanguage(fakeLang, async () => {
      attempts += 1;
      return { default: {} as ReturnType<typeof Object> };
    });
    expect(second).toBe(true);
    expect(attempts).toBe(2);
    expect(languageFailed(fakeLang)).toBe(false);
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
    const lunarShards = { ja: jaLunar, ko: koLunar, ru: ruLunar, es: esLunar, pt: ptLunar, fr: frLunar };
    for (const [lang, packed] of Object.entries(lunarShards)) {
      const slots = packed.split('|');
      expect(slots.length, `${lang}.lunarUi slots`).toBe(26);
      expect(getLunarLocalePacked(lang), `${lang}.lunarUi registered`).toBe(packed);
      for (const slot of slots) {
        expect(slot.trim().length, `${lang}.lunarUi empty slot`).toBeGreaterThan(0);
        expect(slot, `${lang}.lunarUi double space`).not.toMatch(/ {2}/);
        expect(slot, `${lang}.lunarUi leak`).not.toMatch(/undefined|NaN|\[object /);
        if (lang !== 'ja') expect(slot, `${lang}.lunarUi Han residue`).not.toMatch(/[\u4e00-\u9fff]/);
      }
      expect(slots[3], `${lang}.apolloLabel`).toContain('{mission}');
      expect(slots[5], `${lang}.apolloPrefix`).toContain('{mission}');
      expect(slots[16], `${lang}.readout`).toContain('{distance}');
      expect(slots[16], `${lang}.readout`).toContain('{phase}');
      expect(slots[16], `${lang}.readout`).toContain('{lit}');
      expect(slots[17], `${lang}.compact`).toContain('{phase}');
      expect(slots[17], `${lang}.compact`).toContain('{lit}');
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
        expect(translate(lang, 'ariaUi'), `${lang}.ariaUi localized`).not.toBe(translate('en', 'ariaUi'));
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
      const ariaSlots = translate(lang, 'ariaUi').split('|');
      expect(ariaSlots.length, `${lang}.ariaUi slot count`).toBe(21);
      const enAriaSlots = translate('en', 'ariaUi').split('|');
      for (const [idx, slot] of ariaSlots.entries()) {
        expect(slot.trim().length, `${lang}.ariaUi[${idx}] empty`).toBeGreaterThan(0);
        expect(slot, `${lang}.ariaUi[${idx}] fullstop space`).not.toContain('。 ');
        expect(slot, `${lang}.ariaUi[${idx}] double space`).not.toContain('  ');
        if (lang !== 'zh' && lang !== 'ja') {
          expect(slot, `${lang}.ariaUi[${idx}] Han residue`).not.toMatch(/[\u4e00-\u9fff]/);
        }
        // 'Local / UTC' (slot 2) is shared across Latin-script locales.
        if (lang !== 'en' && idx !== 2) {
          expect(slot, `${lang}.ariaUi[${idx}] localized`).not.toBe(enAriaSlots[idx]);
        }
      }
      const fmtSlots = translate(lang, 'fmtUnits').split('|');
      expect(fmtSlots.length, `${lang}.fmtUnits slot count`).toBe(5);
      for (const idx of [0, 1, 2, 4]) {
        expect(fmtSlots[idx].trim().length, `${lang}.fmtUnits[${idx}] empty`).toBeGreaterThan(0);
        expect(fmtSlots[idx], `${lang}.fmtUnits[${idx}] double space`).not.toContain('  ');
        if (lang !== 'zh' && lang !== 'ja') {
          expect(fmtSlots[idx], `${lang}.fmtUnits[${idx}] Han residue`).not.toMatch(/[\u4e00-\u9fff]/);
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
      title: '',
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
      expect(document.title).toBe(translate('en', 'appTitle'));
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
      expect(document.title).toBe('全球太空态势中心 · ORBIT WATCH 2.5');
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
      expect(attrs.get('lunar-earlier')?.['aria-label']).toBe('后退一天');
      expect(attrs.get('lunar-later')?.['aria-label']).toBe('前进一天');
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
      expect(document.title).toBe(ja.appTitle);
      expect(attrs.get('search')?.['aria-label']).toBe(ja.searchPh);
      expect(attrs.get('alt-min')?.['aria-label']).toBe(`${ja.altRange} 最小`);
      expect(attrs.get('inc-max')?.['aria-label']).toBe(`${ja.incRange} 最大`);
      expect(layersTitle.textContent).toBe('レイヤー');
      expect(layerButtons[0].textContent).toBe('地名ラベル B');
      expect(attrs.get('city-input')?.['aria-label']).toBe(ja.cityPh);
      expect(attrs.get('coord-h')?.['aria-label']).toBe(ja.height);
      expect(attrs.get('add-group')?.['aria-label']).toBe('グループを読込');
      expect(attrs.get('station-filter')?.['aria-label']).toBe('地上局を検索');
      expect(attrs.get('station-close')?.['aria-label']).toBe(ja.close);
      expect(els.get('station-close')?.textContent).toBe(ja.close);
      expect(consoleClose.textContent).toBe(ja.close);
      expect(helpClose.textContent).toBe(ja.close);
      expect(attrs.get('tonight-close')?.['aria-label']).toBe(ja.close);
      expect(attrs.get('surface-close')?.['aria-label']).toBe(ja.close);
      expect(attrs.get('models-close')?.['aria-label']).toBe(ja.close);

      const ariaIds = [
        'lang-select', 'add-group', 'scrub', 'layers', 'speed', 'help-btn',
        'lunar-earlier', 'lunar-later', 'tonight-results', 'field-seek',
        'offline-card-close', 'solar-close', 'surface-wider', 'surface-closer',
        'surface-examples',
      ];
      for (const [code, table] of Object.entries({ ja, ko, ru, es, pt, fr }) as Array<['ja' | 'ko' | 'ru' | 'es' | 'pt' | 'fr', typeof ja]>) {
        applyLanguage(code);
        expect(document.title, `${code} document.title`).toBe(table.appTitle);
        expect(document.title, `${code} document.title differs from en`).not.toBe(translate('en', 'appTitle'));
        const [minS, maxS, lTitle, ...lBtns] = table.layerUi.split('|');
        const [prev, next, wallTitle, kpTitle, filterLabel, backPasses, ...aria] = table.ariaUi.split('|');
        expect(attrs.get('alt-min')?.['aria-label'], `${code} alt-min`).toBe(`${table.altRange}${minS}`);
        expect(attrs.get('inc-max')?.['aria-label'], `${code} inc-max`).toBe(`${table.incRange}${maxS}`);
        expect(layersTitle.textContent, `${code} layers-title`).toBe(lTitle);
        expect(layerButtons.map((b) => b.textContent), `${code} layer buttons`).toEqual(lBtns);
        expect(attrs.get('view-prev')?.['aria-label'], `${code} view-prev`).toBe(prev);
        expect(attrs.get('view-next')?.['aria-label'], `${code} view-next`).toBe(next);
        expect(els.get('wall-clock')?.title, `${code} wall-clock`).toBe(wallTitle);
        expect(els.get('kp-info')?.title, `${code} kp-info`).toBe(kpTitle);
        expect(attrs.get('station-filter')?.['aria-label'], `${code} station-filter aria`).toBe(filterLabel);
        expect(els.get('station-filter')?.placeholder, `${code} station-filter`).toBe(filterLabel);
        expect(attrs.get('observe-close')?.['aria-label'], `${code} observe-close`).toBe(backPasses);
        expect(attrs.get('field-close')?.['aria-label'], `${code} field-close`).toBe(backPasses);
        ariaIds.forEach((id, i) => {
          expect(attrs.get(id)?.['aria-label'], `${code} ${id}`).toBe(aria[i]);
        });
        expect(els.get('station-close')?.textContent, `${code} station-close text`).toBe(table.close);
        expect(attrs.get('station-close')?.['aria-label'], `${code} station-close aria`).toBe(table.close);
        expect(consoleClose.textContent, `${code} console-close`).toBe(table.close);
        expect(helpClose.textContent, `${code} help-close`).toBe(table.close);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('prevents unregistered lang === zh or zh ? branches anywhere in src/', () => {
    const srcRoot = join(process.cwd(), 'src');
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((entry) => {
      const full = join(dir, entry);
      const rel = relative(srcRoot, full).replace(/\\/g, '/');
      if (rel === 'i18n-locales' || rel.startsWith('i18n-locales/')) return [];
      const st = statSync(full);
      if (st.isDirectory()) return walk(full);
      return /\.(ts|js|mjs)$/.test(entry) ? [full] : [];
    });

    // Explicit allowlist: 4 non-copy locale/CJK-separator lines
    // (0 bilingual copy branches remain anywhere in src/).
    const allowlist = new Set([
      "src/data/library.ts:return [loc.unavailable, reason, loc.ommNote].filter(Boolean).join(lang === 'zh' || lang === 'ja' ? '' : ' ');",
      "src/data/status.ts:const cjk = lang === 'zh' || lang === 'ja';",
      "src/i18n.ts:document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang;",
      "src/ui/app.ts:const locale = lang === 'zh' ? 'zh-CN' : lang;",
    ]);
    const pattern = /(?:lang|language\(\))\s*===?\s*['"]zh['"]|(?:lang|language\(\))\s*!==?\s*['"]zh['"]|(?<![\w$])zh\s*\?(?!\.)|\(\s*zh\s*$/;
    const found: string[] = [];

    for (const file of walk(srcRoot)) {
      const rel = `src/${relative(srcRoot, file).replace(/\\/g, '/')}`;
      const lines = readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
        if (pattern.test(trimmed)) {
          found.push(`${rel}:${trimmed}`);
        }
      });
    }

    expect(found.sort()).toEqual([...allowlist].sort());
  });

  it('keeps whitespace separator between status text and retry button across all 6 .locale-notice banners', () => {
    const factorySrc = readFileSync(join(process.cwd(), 'src/ui/lazy-modules.ts'), 'utf8');
    expect(factorySrc).toContain("el.className = 'locale-notice';");
    expect(factorySrc).toContain("text.setAttribute('role', 'status');");
    expect(factorySrc).toContain("el.append(text, ' ', button);");

    const expectedIds: Array<[string, string]> = [
      ['src/ui/app.ts', 'app-locale-notice'],
      ['src/ui/solar-view.ts', 'solar-locale-notice'],
      ['src/ui/solar-view.ts', 'solar-obs-notice'],
      ['src/ui/solar-view.ts', 'solar-cosmic-notice'],
      ['src/ui/tonight.ts', 'tonight-locale-notice'],
      ['src/ui/tonight.ts', 'tonight-guide-notice'],
    ];
    const files = ['src/ui/app.ts', 'src/ui/solar-view.ts', 'src/ui/tonight.ts'];
    let factoryCalls = 0;
    for (const rel of files) {
      const src = readFileSync(join(process.cwd(), rel), 'utf8');
      expect(src, `${rel} must not hand-roll .locale-notice`).not.toMatch(/\.className\s*=\s*['"]locale-notice['"]/);
      factoryCalls += (src.match(/createLocaleNotice\(/g) ?? []).length;
    }
    expect(factoryCalls).toBe(expectedIds.length);
    for (const [rel, id] of expectedIds) {
      expect(readFileSync(join(process.cwd(), rel), 'utf8'), `${rel}: ${id}`).toContain(`createLocaleNotice('${id}'`);
    }
  });
});
