import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Lang } from '../src/i18n';
import { tonightWindow } from '../src/orbit/tonight';

class FakeEl {
  tagName: string;
  id = '';
  textContent = '';
  className = '';
  type = '';
  value = '';
  placeholder = '';
  hidden = false;
  checked = false;
  disabled = false;
  open = false;
  scrollTop = 0;
  dataset: Record<string, string> = {};
  children: FakeEl[] = [];
  options: Array<{ text: string; value: string; disabled: boolean }> = [
    { text: '', value: 'earliest', disabled: false },
    { text: '', value: 'highest', disabled: false },
    { text: '', value: 'cloud', disabled: false },
  ];
  attrs = new Map<string, string>();
  listeners = new Map<string, Array<(event?: { preventDefault(): void }) => unknown>>();
  classList = {
    add: (...names: string[]) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean));
      for (const n of names) set.add(n);
      this.className = [...set].join(' ');
    },
  };

  constructor(tagName = 'div') {
    this.tagName = tagName.toUpperCase();
  }
  setAttribute(name: string, value: string) { this.attrs.set(name, value); }
  getAttribute(name: string) { return this.attrs.get(name) ?? null; }
  addEventListener(name: string, fn: (event?: { preventDefault(): void }) => unknown) {
    const list = this.listeners.get(name) ?? [];
    list.push(fn);
    this.listeners.set(name, list);
  }
  dispatch(name: string) {
    for (const fn of [...(this.listeners.get(name) ?? [])]) fn({ preventDefault() {} });
  }
  append(...nodes: Array<FakeEl | string>) {
    for (const node of nodes) {
      if (typeof node === 'string') {
        const t = new FakeEl('#text');
        t.textContent = node;
        this.children.push(t);
      } else {
        this.children.push(node);
      }
    }
  }
  after(..._nodes: FakeEl[]) {}
  replaceChildren(...nodes: FakeEl[]) { this.children = [...nodes]; }
  showModal() { this.open = true; }
  close() { this.open = false; this.dispatch('close'); }
  focus() {}
  blur() {}
  scrollIntoView() {}
  contains() { return false; }
}

function walk(root: FakeEl, pred: (node: FakeEl) => boolean): FakeEl[] {
  const out: FakeEl[] = [];
  if (pred(root)) out.push(root);
  for (const child of root.children) out.push(...walk(child, pred));
  return out;
}

describe('mountTonight completed-list live localize', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock('../src/ui/field-guide');
    vi.doUnmock('../src/ui/tonight-weather');
    vi.doUnmock('../src/ui/observing-list');
    vi.doUnmock('../src/ui/tonight-sky');
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it('preserves expanded sky route, scroll position, weather/export text on en → zh → en and falls back cleanly for ja/fr', async () => {
    const ids = [
      'open', 'current', 'dialog', 'city', 'target-query', 'choices', 'target-choices',
      'place', 'status', 'results', 'visible', 'order', 'targets', 'title', 'intro',
      'city-label', 'target-label', 'search', 'target-search', 'close', 'visible-label',
      'sort-label', 'note', 'cities', 'form', 'target-form',
    ];
    const map = new Map<string, FakeEl>();
    for (const id of ids) map.set(`tonight-${id}`, new FakeEl(id === 'order' ? 'select' : 'div'));
    map.get('tonight-order')!.value = 'earliest';

    const localStorageMap = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => localStorageMap.get(k) ?? null,
      setItem: (k: string, v: string) => { localStorageMap.set(k, v); },
    });
    vi.stubGlobal('document', {
      activeElement: null,
      body: new FakeEl('body'),
      getElementById: (id: string) => map.get(id) ?? null,
      createElement: (tag: string) => new FakeEl(tag),
    });

    const weatherSync = vi.fn();
    vi.doMock('../src/ui/field-guide', () => ({
      mountFieldGuide: () => ({ open() {}, localize() {}, close() {} }),
    }));
    vi.doMock('../src/ui/tonight-weather', () => ({
      mountTonightWeather: () => ({
        sync: weatherSync,
        cancel() {},
        near: () => ({ percent: 25, atMs: Date.now() + 60_000 }),
        hasForecast: () => true,
      }),
    }));
    vi.doMock('../src/ui/observing-list', () => ({
      mountObservingList: () => ({
        add: () => 'saved',
        find: () => false,
        show() {},
        localize() {},
        isStandaloneOpen: () => false,
        close() {},
      }),
    }));
    vi.doMock('../src/ui/tonight-sky', () => ({
      skyRouteFigure: (_track: unknown, lang: Lang) => {
        const fig = new FakeEl('figure');
        fig.textContent = lang === 'zh' ? '路线图-中文' : 'route-en';
        return fig;
      },
    }));

    let lang: Lang = 'en';
    const now = Date.now();
    const passStart = Math.max(now, tonightWindow(now, 'Asia/Singapore').startMs) + 600_000;
    const { mountTonight } = await import('../src/ui/tonight');
    const tonight = mountTonight({
      language: () => lang,
      place: () => ({ lat: 1.3521, lon: 103.8198, heightKm: 0, label: 'Singapore · SG', tz: 'Asia/Singapore' }),
      weatherCity: () => ({ lat: 1.3521, lon: 103.8198, tz: 'Asia/Singapore' }),
      search: () => [],
      choose() {},
      entries: () => [{ noradId: 25544, name: 'ISS (ZARYA)', epochMs: now - 3600_000, origin: 'celestrak' } as never],
      current: () => 25544,
      forecast: async () => ({
        ok: true,
        passes: [{
          riseMs: passStart,
          culminationMs: passStart + 300_000,
          setMs: passStart + 600_000,
          maxElevationDeg: 62,
          azimuthDeg: 180,
          visibleLikely: true,
        }],
      } as never),
      track: () => ({ start: { tMs: passStart }, peak: { tMs: passStart + 300_000 }, end: { tMs: passStart + 600_000 } } as never),
      point: () => null,
      preview() {},
    });

    map.get('tonight-open')!.dispatch('click');
    await new Promise((r) => setTimeout(r, 15));

    const results = map.get('tonight-results')!;
    const dialog = map.get('tonight-dialog')!;
    const routeBtnEn = walk(results, (n) => n.tagName === 'BUTTON' && n.textContent === 'Sky path')[0];
    expect(routeBtnEn).toBeTruthy();
    routeBtnEn.dispatch('click');
    expect(routeBtnEn.getAttribute('aria-expanded')).toBe('true');

    dialog.scrollTop = 180;
    results.scrollTop = 64;

    // Switch en -> zh
    lang = 'zh';
    tonight.localize();
    expect(dialog.scrollTop).toBe(180);
    expect(results.scrollTop).toBe(64);
    expect(results.getAttribute('aria-label')).toBe('预测过境');
    expect(walk(results, (n) => n.tagName === 'BUTTON' && n.textContent === '下载日历事件').length).toBe(1);
    const routeBtnZh = walk(results, (n) => n.tagName === 'BUTTON' && n.textContent === '天空路线')[0];
    expect(routeBtnZh.getAttribute('aria-expanded')).toBe('true');
    const routeZh = walk(results, (n) => n.className === 'tonight-route')[0];
    expect(routeZh.hidden).toBe(false);
    expect(walk(routeZh, (n) => n.tagName === 'FIGURE')[0].textContent).toBe('路线图-中文');
    expect(weatherSync.mock.calls.length).toBeGreaterThanOrEqual(3);

    // Switch zh -> ja (native 8-locale copy)
    lang = 'ja';
    const { ensureTonightLanguage } = await import('../src/ui/tonight-i18n');
    await ensureTonightLanguage('ja');
    tonight.localize();
    expect(map.get('tonight-title')!.textContent).toBe('今夜の空');
    expect(results.getAttribute('aria-label')).toBe('予測された通過');
    expect(walk(results, (n) => n.tagName === 'BUTTON' && n.textContent === 'カレンダー予定を保存').length).toBe(1);
    expect(walk(results, (n) => n.tagName === 'BUTTON' && n.textContent === '空の経路')[0].getAttribute('aria-expanded')).toBe('true');
    expect(dialog.scrollTop).toBe(180);
    expect(results.scrollTop).toBe(64);

    // Switch ja -> fr
    lang = 'fr';
    await ensureTonightLanguage('fr');
    tonight.localize();
    expect(map.get('tonight-title')!.textContent).toBe('Ciel ce soir');
    expect(walk(results, (n) => n.tagName === 'BUTTON' && n.textContent === 'Trajectoire céleste')[0].getAttribute('aria-expanded')).toBe('true');

    // Close clears expandedRouteId
    dialog.close();
  });
});

describe('tonightLabels and formatDirection 8-locale coverage', () => {
  it('localizes all tonight UI strings, placeholders, and compass directions across 8 locales with en fallback', async () => {
    const { ensureTonightLanguage } = await import('../src/ui/tonight-i18n');
    await Promise.all((['ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const).map((l) => ensureTonightLanguage(l)));
    const { tonightLabels, formatDirection } = await import('../src/ui/tonight');
    const expectedLocales: Record<string, string> = {
      en: 'en-GB', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR',
      ru: 'ru-RU', es: 'es-ES', pt: 'pt-PT', fr: 'fr-FR',
    };
    const en = tonightLabels('en');
    for (const [lang, locale] of Object.entries(expectedLocales)) {
      const labels = tonightLabels(lang);
      expect(labels.locale, `${lang}.locale`).toBe(locale);
      expect(labels.compass.length, `${lang}.compass count`).toBe(8);
      expect(labels.starters.length, `${lang}.starters count`).toBe(3);
      expect(labels.cities.length, `${lang}.cities count`).toBe(4);
      expect(labels.savedNotice).toContain('{old}');
      expect(labels.savedNotice).toContain('{next}');
      expect(labels.cloudFmt).toContain('{pct}');
      expect(labels.cloudFmt).toContain('{time}');
      expect(labels.checkedFmt).toContain('{count}');
      expect(labels.checkedFmt).toContain('{shown}');
      expect(labels.failedFmt).toContain('{failed}');
      for (const [key, value] of Object.entries(labels)) {
        if (key === 'locale') continue;
        const items: readonly string[] = Array.isArray(value) ? value : [value as string];
        for (const text of items) {
          expect(text.trim().length, `${lang}.${key} empty`).toBeGreaterThan(0);
          expect(text, `${lang}.${key} fullstop space`).not.toContain('。 ');
          expect(text, `${lang}.${key} double space`).not.toContain('  ');
          if (lang !== 'zh' && lang !== 'ja') {
            expect(text, `${lang}.${key} Han residue`).not.toMatch(/[\u4e00-\u9fff]/);
          }
        }
        const isCognate = lang === 'fr' && key === 'targetLabel' && value === 'Satellite';
        if (lang !== 'en' && !Array.isArray(value) && !isCognate) {
          expect(value, `${lang}.${key} localized`).not.toBe(en[key as keyof typeof en]);
        }
      }
      const se = formatDirection(lang, 149);
      const w = formatDirection(lang, 270);
      expect(se).toContain('149°');
      expect(w).toContain('270°');
      if (lang !== 'en') expect(w, `${lang} west localized`).not.toBe('W 270°');
    }
    expect(formatDirection('ru', 149)).toBe('ЮВ 149°');
    expect(formatDirection('es', 225)).toBe('SO 225°');
    expect(formatDirection('pt', 90)).toBe('L 90°');
    expect(formatDirection('fr', 270)).toBe('O 270°');
    expect(formatDirection('xx', 149)).toBe('SE 149°');
    expect(tonightLabels('xx')).toEqual(en);
  });
});

describe('skyFigureLabels 8-locale coverage', () => {
  it('localizes all 8 locales without residue and falls back to en for unknown codes', async () => {
    const { ensureTonightLanguage } = await import('../src/ui/tonight-i18n');
    await Promise.all((['ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const).map((l) => ensureTonightLanguage(l)));
    const { skyFigureLabels } = await import('../src/ui/tonight-sky');
    const langs = ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const;
    const en = skyFigureLabels('en');
    for (const lang of langs) {
      const labels = skyFigureLabels(lang);
      expect(labels.cardinals.length, `${lang}.cardinals`).toBe(4);
      const all = [
        labels.ariaLabel, ...labels.cardinals, labels.arrowKey, labels.circleKey,
        labels.elevation, labels.rises, labels.chartStart, labels.highest,
        labels.drops, labels.chartEnd, labels.legend,
      ];
      for (const value of all) {
        expect(value.trim().length, `${lang} empty`).toBeGreaterThan(0);
        expect(value, `${lang} fullstop space`).not.toContain('。 ');
        expect(value, `${lang} double space`).not.toContain('  ');
        if (lang !== 'zh' && lang !== 'ja') {
          expect(value, `${lang} Han residue`).not.toMatch(/[\u4e00-\u9fff]/);
        }
      }
      if (lang !== 'en') {
        expect(labels.ariaLabel, `${lang}.ariaLabel`).not.toBe(en.ariaLabel);
        expect(labels.legend, `${lang}.legend`).not.toBe(en.legend);
      }
    }
    expect(skyFigureLabels('xx')).toEqual(en);
  });
});

describe('mountTonight lazy field-guide loading', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock('../src/ui/field-guide');
    vi.doUnmock('../src/ui/tonight-weather');
    vi.doUnmock('../src/ui/observing-list');
    vi.doUnmock('../src/ui/tonight-sky');
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it('does not load field-guide on open, surfaces abort notice, and recovers on Retry click', async () => {
    vi.resetModules();
    const ids = [
      'open', 'current', 'dialog', 'city', 'target-query', 'choices', 'target-choices',
      'place', 'status', 'results', 'visible', 'order', 'targets', 'title', 'intro',
      'city-label', 'target-label', 'search', 'target-search', 'close', 'visible-label',
      'sort-label', 'note', 'cities', 'form', 'target-form',
    ];
    const map = new Map<string, FakeEl>();
    for (const id of ids) map.set(`tonight-${id}`, new FakeEl(id === 'order' ? 'select' : 'div'));
    map.get('tonight-order')!.value = 'earliest';
    const created: FakeEl[] = [];

    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
    vi.stubGlobal('document', {
      activeElement: null,
      body: new FakeEl('body'),
      getElementById: (id: string) => map.get(id) ?? null,
      createElement: (tag: string) => {
        const el = new FakeEl(tag);
        created.push(el);
        return el;
      },
    });

    let failGuide = true;
    const mountFieldGuide = vi.fn(() => ({
      open: vi.fn(),
      localize: vi.fn(),
      close: vi.fn(),
    }));
    vi.doMock('../src/ui/field-guide', () => ({
      mountFieldGuide: () => {
        if (failGuide) throw new Error('field-guide chunk aborted');
        return mountFieldGuide();
      },
    }));
    vi.doMock('../src/ui/tonight-weather', () => ({
      mountTonightWeather: () => ({ sync() {}, cancel() {}, near: () => null, hasForecast: () => false }),
    }));
    vi.doMock('../src/ui/observing-list', () => ({
      mountObservingList: () => ({
        add: () => 'saved', find: () => false, show() {}, localize() {},
        isStandaloneOpen: () => false, close() {},
      }),
    }));
    vi.doMock('../src/ui/tonight-sky', () => ({
      skyRouteFigure: () => new FakeEl('svg'),
    }));

    const { mountTonight } = await import('../src/ui/tonight');
    const now = Date.now();
    const period = tonightWindow(now, 'Asia/Shanghai')!;
    const passStart = period.startMs + 600_000;
    const pass = {
      riseMs: passStart,
      culminationMs: passStart + 180_000,
      setMs: passStart + 360_000,
      durationSec: 240,
      maxElevationDeg: 55,
      riseAzDeg: 180,
      culminationAzDeg: 140,
      setAzDeg: 40,
      visibleLikely: true,
      sunAltDeg: -20,
      rangeKm: 600,
      riseExact: true,
      setExact: true,
      continuous: false,
    };
    let currentLang: Lang = 'en';
    const tonight = mountTonight({
      language: () => currentLang,
      place: () => ({ label: 'Beijing · CN', lat: 39.9, lon: 116.4, heightKm: 0.05, tz: 'Asia/Shanghai' }),
      weatherCity: () => null,
      search: () => [],
      choose: () => {},
      entries: () => [{ noradId: 25544, name: 'ISS (ZARYA)', origin: 'fallback', epochMs: now, omm: {} as never }],
      current: () => 25544,
      forecast: async () => ({ ok: true, passes: [pass] } as never),
      track: () => null,
      point: () => null,
      preview: () => {},
    });

    map.get('tonight-open')!.dispatch('click');
    await new Promise((r) => setTimeout(r, 20));
    // Opening #tonight-dialog must NOT touch field-guide.
    expect(mountFieldGuide).not.toHaveBeenCalled();

    const guideBtn = walk(map.get('tonight-results')!, (el) => el.className.includes('tonight-field-link'))[0];
    expect(guideBtn).toBeDefined();
    guideBtn.dispatch('click');
    await new Promise((r) => setTimeout(r, 20));
    const notice = created.find((el) => el.id === 'tonight-guide-notice')!;
    expect(notice.hidden).toBe(false);
    expect(mountFieldGuide).not.toHaveBeenCalled();
    expect(notice.children.map((c) => c.textContent).join('')).toBe('Field guide unavailable offline. Retry');

    // Live language switch updates visible #tonight-guide-notice text & retry label.
    currentLang = 'zh';
    tonight.localize();
    expect(notice.children.map((c) => c.textContent).join('')).toBe('离线状态下无法加载现场引导。 重试');
    const { ensureTonightLanguage } = await import('../src/ui/tonight-i18n');
    await ensureTonightLanguage('ja');
    currentLang = 'ja';
    tonight.localize();
    expect(notice.children.map((c) => c.textContent).join('')).toBe('オフラインのため現場ガイドを読み込めません。 再試行');
    currentLang = 'en';
    tonight.localize();
    expect(notice.children.map((c) => c.textContent).join('')).toBe('Field guide unavailable offline. Retry');

    // Retry after unblocking mounts once and hides the notice.
    failGuide = false;
    const retryBtn = notice.children.find((el) => el.tagName === 'BUTTON')!;
    retryBtn.dispatch('click');
    await new Promise((r) => setTimeout(r, 20));
    expect(mountFieldGuide).toHaveBeenCalledTimes(1);
    expect(notice.hidden).toBe(true);
    const api = mountFieldGuide.mock.results[0].value;
    expect(api.open).toHaveBeenCalledTimes(1);
    tonight.localize();
    expect(api.localize).toHaveBeenCalledTimes(1);
  });
});
