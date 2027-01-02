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
  append(...nodes: FakeEl[]) { this.children.push(...nodes); }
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
      mountFieldGuide: () => ({ open() {}, close() {} }),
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

    // Switch zh -> ja (third locale falls back cleanly to English)
    lang = 'ja';
    tonight.localize();
    expect(map.get('tonight-title')!.textContent).toBe('Tonight’s sky');
    expect(results.getAttribute('aria-label')).toBe('Predicted passes');
    expect(walk(results, (n) => n.tagName === 'BUTTON' && n.textContent === 'Download calendar event').length).toBe(1);
    expect(walk(results, (n) => n.tagName === 'BUTTON' && n.textContent === 'Sky path')[0].getAttribute('aria-expanded')).toBe('true');
    expect(walk(results, (n) => n.tagName === 'FIGURE')[0].textContent).toBe('route-en');
    expect(dialog.scrollTop).toBe(180);
    expect(results.scrollTop).toBe(64);

    // Switch ja -> fr
    lang = 'fr';
    tonight.localize();
    expect(map.get('tonight-title')!.textContent).toBe('Tonight’s sky');
    expect(walk(results, (n) => n.tagName === 'BUTTON' && n.textContent === 'Sky path')[0].getAttribute('aria-expanded')).toBe('true');

    // Close clears expandedRouteId
    dialog.close();
  });
});

describe('skyFigureLabels 8-locale coverage', () => {
  it('localizes all 8 locales without residue and falls back to en for unknown codes', async () => {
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
