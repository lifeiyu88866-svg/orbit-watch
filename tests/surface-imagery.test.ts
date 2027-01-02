import { afterEach, describe, expect, it, vi } from 'vitest';

class FakeEl {
  tagName: string;
  textContent = '';
  className = '';
  href = '';
  target = '';
  rel = '';
  value = '';
  checked = true;
  disabled = false;
  open = false;
  clientWidth = 512;
  clientHeight = 512;
  width = 0;
  height = 0;
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  children: FakeEl[] = [];
  options: Array<{ text: string; value: string }> = [
    { text: '', value: '' },
    { text: '', value: 'singapore' },
    { text: '', value: 'amsterdam' },
    { text: '', value: 'zurich' },
    { text: '', value: 'madrid' },
  ];
  attrs = new Map<string, string>();
  listeners = new Map<string, Array<() => unknown>>();

  constructor(tagName = 'div') {
    this.tagName = tagName.toUpperCase();
  }
  setAttribute(name: string, value: string) { this.attrs.set(name, value); }
  getAttribute(name: string) { return this.attrs.get(name) ?? null; }
  addEventListener(name: string, fn: () => unknown) {
    const list = this.listeners.get(name) ?? [];
    list.push(fn);
    this.listeners.set(name, list);
  }
  dispatch(name: string) {
    for (const fn of [...(this.listeners.get(name) ?? [])]) fn();
  }
  prepend(...nodes: FakeEl[]) { this.children.unshift(...nodes); }
  append(...nodes: Array<FakeEl | string | { textContent: string }>) {
    for (const n of nodes) {
      if (typeof n === 'string') {
        const text = new FakeEl('#text');
        text.textContent = n;
        this.children.push(text);
      } else {
        this.children.push(n as FakeEl);
      }
    }
  }
  replaceChildren(...nodes: FakeEl[]) { this.children = [...nodes]; }
  remove() {}
  showModal() { this.open = true; }
  close() { this.open = false; this.dispatch('close'); }
  focus() {}
}

describe('surface-imagery live localize attribution', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock('../src/scene/imagery-tiles');
    vi.doUnmock('../src/scene/open-aerial');
    vi.doUnmock('../src/ui/surface-imagery-locales/ja');
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it('preserves both base aerial and esri overlay credit links across en → zh → en switches', async () => {
    const ids = [
      'open', 'dialog', 'viewport', 'status', 'scale', 'closer', 'wider',
      'close', 'labels', 'examples', 'credit', 'title', 'reset', 'label-text', 'help',
    ];
    const map = new Map<string, FakeEl>();
    for (const id of ids) map.set(`surface-${id}`, new FakeEl(id === 'labels' ? 'input' : 'div'));
    const fakeImg = new FakeEl('img') as unknown as HTMLImageElement;

    vi.stubGlobal('document', {
      activeElement: null,
      body: new FakeEl('body'),
      getElementById: (id: string) => map.get(id) ?? null,
      createElement: (tag: string) => new FakeEl(tag),
      createTextNode: (text: string) => {
        const node = new FakeEl('#text');
        node.textContent = text;
        return node;
      },
    });
    vi.stubGlobal('window', {
      setTimeout: (cb: () => void, ms: number) => globalThis.setTimeout(cb, ms) as unknown as number,
      clearTimeout: (id: number) => globalThis.clearTimeout(id),
    });
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    });
    vi.stubGlobal('HTMLImageElement', FakeEl);

    vi.doMock('../src/scene/imagery-tiles', () => ({
      TILE_SIZE: 256,
      imageTileUrl: (kind: string, z: number, x: number, y: number) => `https://esri.test/${kind}/${z}/${x}/${y}`,
      mercatorPixel: () => ({ x: 100, y: 100 }),
      metresPerPixel: () => 1.2,
      pixelLatLon: () => ({ lat: 52.3728, lon: 4.8936 }),
      viewportTiles: () => [{ x: 1, y: 1, left: 0, top: 0 }],
      runTileQueue: async <T>(items: T[], _n: number, current: () => boolean, fn: (item: T) => Promise<void>) => {
        for (const item of items) {
          if (!current()) return;
          await fn(item);
        }
      },
      tileImage: async () => fakeImg,
    }));
    vi.doMock('../src/scene/open-aerial', () => ({
      AERIAL: {
        esri: { label: 'Esri World Imagery', licenceUrl: 'https://esri.example/license', maxZoom: 18, open: false },
        pdok: { label: 'PDOK Netherlands', licenceUrl: 'https://pdok.example/license', maxZoom: 19, open: true },
      },
      aerialPlan: () => [{ provider: 'pdok', url: 'https://pdok.test/1' }],
      looksLikeAerialPhoto: () => true,
      regionalAerialAt: () => 'pdok',
    }));

    let lang: 'en' | 'zh' = 'en';
    const { mountSurfaceImagery } = await import('../src/ui/surface-imagery');
    const imagery = mountSurfaceImagery({
      language: () => lang,
      start: () => ({ lat: 52.3728, lon: 4.8936, label: 'Amsterdam / 阿姆斯特丹' }),
    });

    map.get('surface-open')!.dispatch('click');
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 10));

    const credit = map.get('surface-credit')!;
    const linksOf = () => credit.children.filter((c) => c.tagName === 'A').map((a) => ({ href: a.href, text: a.textContent }));
    expect(linksOf()).toEqual([
      { href: 'https://pdok.example/license', text: 'PDOK Netherlands' },
      { href: 'https://esri.example/license', text: 'Esri World Imagery' },
    ]);
    expect(map.get('surface-scale')!.textContent).toContain('map scale ≈ 1.2 m/px');

    lang = 'zh';
    imagery.localize();
    expect(linksOf()).toEqual([
      { href: 'https://pdok.example/license', text: 'PDOK Netherlands' },
      { href: 'https://esri.example/license', text: 'Esri World Imagery' },
    ]);
    expect(map.get('surface-scale')!.textContent).toContain('地图标尺约 1.2 米/像素');

    lang = 'en';
    imagery.localize();
    expect(linksOf()).toEqual([
      { href: 'https://pdok.example/license', text: 'PDOK Netherlands' },
      { href: 'https://esri.example/license', text: 'Esri World Imagery' },
    ]);
    expect(map.get('surface-scale')!.textContent).toContain('map scale ≈ 1.2 m/px');

    // Uncheck labels -> Esri attribution clears and stays cleared across live language switch.
    const labels = map.get('surface-labels')!;
    labels.checked = false;
    labels.dispatch('change');
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 10));
    expect(linksOf()).toEqual([
      { href: 'https://pdok.example/license', text: 'PDOK Netherlands' },
    ]);
    lang = 'zh';
    imagery.localize();
    expect(linksOf()).toEqual([
      { href: 'https://pdok.example/license', text: 'PDOK Netherlands' },
    ]);
    expect(map.get('surface-scale')!.textContent).toContain('地图标尺约 1.2 米/像素');

    // Re-check labels -> both PDOK and Esri attribution links return.
    labels.checked = true;
    labels.dispatch('change');
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 10));
    expect(linksOf()).toEqual([
      { href: 'https://pdok.example/license', text: 'PDOK Netherlands' },
      { href: 'https://esri.example/license', text: 'Esri World Imagery' },
    ]);
  });

  it('provides localized surface imagery copy for all 8 locales with en fallback', async () => {
    const { surfaceImageryLabels, ensureSurfaceLanguage, isSurfaceLanguageLoaded } = await import('../src/ui/surface-imagery');
    const langs = ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'];
    const en = surfaceImageryLabels('en');
    expect(surfaceImageryLabels('xx')).toEqual(en);
    expect(surfaceImageryLabels('__proto__')).toEqual(en);
    expect(isSurfaceLanguageLoaded('en')).toBe(true);
    expect(isSurfaceLanguageLoaded('zh')).toBe(true);
    expect(isSurfaceLanguageLoaded('ja')).toBe(false);
    // Unloaded non-core locale falls back to en synchronously before fetch completes.
    expect(surfaceImageryLabels('ja')).toEqual(en);

    for (const lang of langs) {
      expect(await ensureSurfaceLanguage(lang)).toBe(true);
      expect(isSurfaceLanguageLoaded(lang)).toBe(true);
      const labels = surfaceImageryLabels(lang);
      for (const [key, value] of Object.entries(labels)) {
        expect(value.trim().length, `${lang}.${key}`).toBeGreaterThan(0);
        expect(value, `${lang}.${key} double space`).not.toMatch(/  /);
        expect(value, `${lang}.${key} bad period`).not.toMatch(/。 /);
        if (lang !== 'zh' && lang !== 'ja') expect(value, `${lang}.${key} Han`).not.toMatch(/\p{Script=Han}/u);
      }
      if (lang !== 'en') {
        expect(labels.button, `${lang}.button`).not.toBe(en.button);
        expect(labels.noImagery, `${lang}.noImagery`).not.toBe(en.noImagery);
        expect(labels.scaleFmt, `${lang}.scaleFmt`).not.toBe(en.scaleFmt);
        expect(labels.help, `${lang}.help`).not.toBe(en.help);
      }
      expect(labels.coarserOne).toContain('{n}');
      expect(labels.coarserMany).toContain('{n}');
      expect(labels.cmPx).toContain('{v}');
      expect(labels.mPx).toContain('{v}');
      expect(labels.scaleFmt).toContain('{metric}');
    }
  });

  it('deduplicates concurrent loads and gates retries after failure', async () => {
    const { ensureSurfaceLanguage, isSurfaceLanguageLoaded, surfaceLanguageFailed, surfaceImageryLabels } = await import('../src/ui/surface-imagery');
    expect(await ensureSurfaceLanguage('en')).toBe(true);
    expect(await ensureSurfaceLanguage('zh')).toBe(true);
    expect(await ensureSurfaceLanguage('xx')).toBe(false);

    let failCalls = 0;
    const failing = async () => {
      failCalls += 1;
      throw new Error('offline');
    };
    expect(await ensureSurfaceLanguage('ru', { loader: failing })).toBe(false);
    expect(failCalls).toBe(1);
    expect(surfaceLanguageFailed('ru')).toBe(true);
    expect(isSurfaceLanguageLoaded('ru')).toBe(false);
    expect(surfaceImageryLabels('ru')).toEqual(surfaceImageryLabels('en'));

    // Subsequent non-retry call is gated (no retry storm).
    expect(await ensureSurfaceLanguage('ru', { loader: failing })).toBe(false);
    expect(failCalls).toBe(1);

    // Explicit retry with concurrent calls deduplicates to a single fetch.
    let okCalls = 0;
    let release!: (v: { default: string }) => void;
    const delayed = () => {
      okCalls += 1;
      return new Promise<{ default: string }>((resolve) => { release = resolve; });
    };
    const p1 = ensureSurfaceLanguage('ru', { retry: true, loader: delayed });
    const p2 = ensureSurfaceLanguage('ru', { retry: true, loader: delayed });
    expect(okCalls).toBe(1);
    const ruPack = (await import('../src/ui/surface-imagery-locales/ru')).default;
    release({ default: ruPack });
    expect(await Promise.all([p1, p2])).toEqual([true, true]);
    expect(surfaceLanguageFailed('ru')).toBe(false);
    expect(isSurfaceLanguageLoaded('ru')).toBe(true);
    expect(surfaceImageryLabels('ru').button).not.toBe(surfaceImageryLabels('en').button);
  });

  it('fires onLocaleState on standalone failure, gates retries, and live-repaints on retry recovery', async () => {
    const ids = [
      'open', 'dialog', 'viewport', 'status', 'scale', 'closer', 'wider',
      'close', 'labels', 'examples', 'credit', 'title', 'reset', 'label-text', 'help',
    ];
    const map = new Map<string, FakeEl>();
    for (const id of ids) map.set(`surface-${id}`, new FakeEl(id === 'labels' ? 'input' : 'div'));
    vi.stubGlobal('document', {
      activeElement: null,
      body: new FakeEl('body'),
      getElementById: (id: string) => map.get(id) ?? null,
      createElement: (tag: string) => new FakeEl(tag),
      createTextNode: (text: string) => { const n = new FakeEl('#text'); n.textContent = text; return n; },
    });
    vi.stubGlobal('window', {
      setTimeout: (cb: () => void, ms: number) => globalThis.setTimeout(cb, ms) as unknown as number,
      clearTimeout: (id: number) => globalThis.clearTimeout(id),
    });
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('HTMLImageElement', FakeEl);

    let fail = true;
    let calls = 0;
    const jaPack = (await vi.importActual<{ default: string }>('../src/ui/surface-imagery-locales/ja')).default;
    vi.doMock('../src/ui/surface-imagery-locales/ja', async () => {
      calls += 1;
      if (fail) throw new Error('surface ja offline');
      return { default: jaPack };
    });

    const observed: boolean[] = [];
    const { mountSurfaceImagery } = await import('../src/ui/surface-imagery');
    const imagery = mountSurfaceImagery({
      language: () => 'ja',
      start: () => null,
      onLocaleState: () => observed.push(imagery.localeFailed()),
    });

    await new Promise((r) => setTimeout(r, 15));
    expect(calls).toBe(1);
    expect(imagery.localeFailed()).toBe(true);
    expect(observed).toEqual([true]);
    expect(map.get('surface-title')!.textContent).toBe('Earth · street imagery');

    // Non-retry localize() skips network (no retry storm).
    imagery.localize();
    await new Promise((r) => setTimeout(r, 15));
    expect(calls).toBe(1);
    expect(imagery.localeFailed()).toBe(true);

    // Explicit retry loads pack, repaints dialog title, and notifies cleared failure.
    fail = false;
    imagery.localize(true);
    await new Promise((r) => setTimeout(r, 15));
    expect(imagery.localeFailed()).toBe(false);
    expect(observed).toEqual([true, false]);
    expect(map.get('surface-title')!.textContent).toBe('地球 · ストリート画像');
  });
});
