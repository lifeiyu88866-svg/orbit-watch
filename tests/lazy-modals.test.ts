import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (this: FakeElement, event?: unknown) => void;

class FakeElement {
  textContent = '';
  id = '';
  hidden = false;
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  listeners = new Map<string, Listener[]>();
  children: FakeElement[] = [];
  focusCalls = 0;

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  addEventListener(type: string, listener: Listener): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, listener: Listener): void {
    const list = this.listeners.get(type);
    if (!list) return;
    this.listeners.set(type, list.filter((entry) => entry !== listener));
  }

  focus(): void {
    this.focusCalls += 1;
  }

  appendChild(child: FakeElement): FakeElement {
    this.children.push(child);
    return child;
  }

  click(): void {
    for (const listener of [...(this.listeners.get('click') ?? [])]) {
      listener.call(this);
    }
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.length ?? 0;
  }
}

class FakeWindow {
  listeners = new Map<string, Listener[]>();

  addEventListener(type: string, listener: Listener): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, listener: Listener): void {
    const list = this.listeners.get(type);
    if (!list) return;
    this.listeners.set(type, list.filter((entry) => entry !== listener));
  }

  dispatch(type: string): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      listener.call(this as unknown as FakeElement);
    }
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.length ?? 0;
  }
}

const flush = async () => {
  for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

function setupGlobals(ids: string[]) {
  const elements = new Map<string, FakeElement>();
  for (const id of ids) elements.set(id, new FakeElement());
  const win = new FakeWindow();
  const storage = new Map<string, string>();
  vi.stubGlobal('document', {
    getElementById: (id: string) => {
      if (elements.has(id)) return elements.get(id)!;
      for (const el of elements.values()) {
        const found = el.children.find((child) => child.id === id);
        if (found) return found;
      }
      return null;
    },
    createElement: () => new FakeElement(),
  });
  vi.stubGlobal('window', win);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  });
  return { elements, win, storage };
}

describe('lazy-modals', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.doUnmock('../src/ui/model-viewer');
    vi.doUnmock('../src/ui/surface-imagery');
    vi.doUnmock('../src/ui/solar-view');
    vi.doUnmock('../src/ui/tonight');
    vi.unstubAllGlobals();
  });

  it('deduplicates clicks, retries after synchronous mount failure, and replays click on success', async () => {
    const { elements } = setupGlobals(['models-open']);
    const trigger = elements.get('models-open')!;
    let attempts = 0;
    let realClicks = 0;
    let open = false;
    const translate = vi.fn();

    vi.doMock('../src/ui/model-viewer', () => ({
      mountModelViewer: () => {
        attempts += 1;
        if (attempts === 1) throw new Error('boom');
        trigger.addEventListener('click', () => {
          realClicks += 1;
          open = true;
        });
        return { translate, isOpen: () => open };
      },
    }));

    const { createLazyModelViewer } = await import('../src/ui/lazy-modals');
    const api = createLazyModelViewer({
      language: () => 'en',
      selected: () => 'iss',
    });

    expect(trigger.textContent).toBe('3D model gallery');
    expect(api.isOpen()).toBe(false);

    // First click triggers load; mount throws synchronously, stub stays attached for retry.
    trigger.click();
    expect(trigger.focusCalls).toBe(1);
    expect(trigger.getAttribute('aria-busy')).toBe('true');
    await flush();
    expect(attempts).toBe(1);
    expect(trigger.getAttribute('aria-busy')).toBeNull();
    expect(trigger.listenerCount('click')).toBe(1);

    // Second click retries cleanly, mounts, detaches stub, and replays click into mounted handler.
    trigger.click();
    await flush();
    expect(attempts).toBe(2);
    expect(realClicks).toBe(1);
    expect(trigger.listenerCount('click')).toBe(1);
    expect(api.isOpen()).toBe(true);
    api.translate();
    expect(translate).toHaveBeenCalledTimes(1);
  });

  it('keeps surface-imagery retryable and clears aria-busy after mount failure', async () => {
    const { elements } = setupGlobals(['surface-open']);
    const trigger = elements.get('surface-open')!;
    let attempts = 0;
    let realClicks = 0;
    const localize = vi.fn();

    vi.doMock('../src/ui/surface-imagery', () => ({
      mountSurfaceImagery: () => {
        attempts += 1;
        if (attempts === 1) throw new Error('offline');
        trigger.addEventListener('click', () => { realClicks += 1; });
        return { localize, isOpen: () => realClicks > 0, localeFailed: () => true };
      },
    }));

    const { createLazySurfaceImagery } = await import('../src/ui/lazy-modals');
    const api = createLazySurfaceImagery({
      language: () => 'zh',
      start: () => null,
    });

    expect(trigger.textContent).toBe('街道影像');
    trigger.click();
    await flush();
    expect(attempts).toBe(1);
    expect(trigger.getAttribute('aria-busy')).toBeNull();
    expect(trigger.listenerCount('click')).toBe(1);

    trigger.click();
    await flush();
    expect(attempts).toBe(2);
    expect(realClicks).toBe(1);
    expect(api.isOpen()).toBe(true);
    api.localize();
    expect(localize).toHaveBeenCalledTimes(1);
    expect(localize).toHaveBeenLastCalledWith(false);
    api.localize(true);
    expect(localize).toHaveBeenLastCalledWith(true);
    expect(api.localeFailed()).toBe(true);
  });

  it('cancels queued solar show when close() runs mid-load and applies latest requested body', async () => {
    const { elements } = setupGlobals(['solar-open']);
    const open = elements.get('solar-open')!;
    const show = vi.fn();
    const close = vi.fn();
    let resolveLoad!: (mod: { mountSolarView: () => unknown }) => void;

    vi.doMock('../src/ui/solar-view', () => new Promise((resolve) => {
      resolveLoad = resolve as typeof resolveLoad;
    }));

    const { createLazySolarView } = await import('../src/ui/lazy-modals');
    const api = createLazySolarView({
      language: () => 'en',
      time: () => 0,
      step: vi.fn(),
      jump: vi.fn(),
      now: vi.fn(),
      earthMoon: vi.fn(),
    });

    api.show('mars' as never);
    expect(api.isOpen()).toBe(true);
    expect(open.getAttribute('aria-busy')).toBe('true');
    await flush();

    // Closing while loading invalidates the pending show.
    api.close();
    expect(api.isOpen()).toBe(false);

    // Re-requesting a different body while the same import is still in flight updates the target.
    api.show('jupiter' as never);
    expect(api.isOpen()).toBe(true);

    resolveLoad({
      mountSolarView: () => ({
        show,
        close,
        refresh: vi.fn(),
        localize: vi.fn(),
        isOpen: () => false,
      }),
    });
    await flush();

    expect(open.getAttribute('aria-busy')).toBeNull();
    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('jupiter');
    expect(close).not.toHaveBeenCalled();
  });

  it('routes concurrent tonight trigger clicks to the latest trigger and detaches focus listener after mount', async () => {
    const { elements, win, storage } = setupGlobals(['tonight-open', 'tonight-current', 'observe-shortcut']);
    const open = elements.get('tonight-open')!;
    const current = elements.get('tonight-current')!;
    const shortcut = elements.get('observe-shortcut')!;
    const clicked: string[] = [];
    let resolveLoad!: (mod: { mountTonight: () => unknown }) => void;

    vi.doMock('../src/ui/tonight', () => new Promise((resolve) => {
      resolveLoad = resolve as typeof resolveLoad;
    }));

    const { createLazyTonight } = await import('../src/ui/lazy-modals');
    createLazyTonight({
      language: () => 'en',
      place: () => null,
      weatherCity: () => null,
      search: () => [],
      choose: vi.fn(),
      entries: () => [],
      current: () => 25544,
      forecast: vi.fn(),
      track: () => null,
      point: () => null,
      preview: vi.fn(),
    });

    expect(win.listenerCount('focus')).toBe(1);
    expect(shortcut.textContent).toBe('Observing list');
    const peakMs = Date.now() + 3_600_000;
    storage.set('orbit-watch-observing-list-v1', JSON.stringify({
      version: 1,
      items: [{
        id: '25544-1',
        noradId: 25544,
        name: 'ISS',
        place: { lat: 1.3, lon: 103.8, heightKm: 0.02, tz: 'Asia/Singapore', label: 'Singapore' },
        epochMs: peakMs - 60_000,
        peakMs,
        riseMs: peakMs - 120_000,
        setMs: peakMs + 120_000,
        azimuthDeg: 180,
        elevationDeg: 55,
        savedMs: peakMs - 180_000,
        outcome: null,
      }],
    }));
    win.dispatch('focus');
    expect(shortcut.textContent).toBe('Observing list · 1');

    // Click open first, then shortcut while loading; only shortcut should replay.
    open.click();
    shortcut.click();
    expect(open.getAttribute('aria-busy')).toBe('true');
    expect(current.getAttribute('aria-busy')).toBe('true');
    expect(shortcut.getAttribute('aria-busy')).toBe('true');
    await flush();

    resolveLoad({
      mountTonight: () => {
        open.addEventListener('click', () => clicked.push('open'));
        shortcut.addEventListener('click', () => clicked.push('shortcut'));
        return {
          localize: vi.fn(),
          isOpen: () => false,
          isStandaloneListOpen: () => false,
          catalogReady: () => undefined,
          citiesReady: () => undefined,
        };
      },
    });
    await flush();

    expect(clicked).toEqual(['shortcut']);
    expect(win.listenerCount('focus')).toBe(0);
    expect(open.getAttribute('aria-busy')).toBeNull();
    expect(shortcut.getAttribute('aria-busy')).toBeNull();
  });

  it('shows bilingual error notice for solar-view failure, syncs language, and clears on retry success', async () => {
    const { elements } = setupGlobals(['stage', 'solar-open']);
    const stage = elements.get('stage')!;
    const open = elements.get('solar-open')!;
    let lang: 'en' | 'zh' = 'en';
    let attempts = 0;
    const show = vi.fn();
    const onError = vi.fn();

    vi.doMock('../src/ui/solar-view', () => ({
      mountSolarView: () => {
        attempts += 1;
        if (attempts === 1) throw new Error('missing astronomy subchunk');
        return { show, close: vi.fn(), refresh: vi.fn(), localize: vi.fn(), isOpen: () => true };
      },
    }));

    const { createLazySolarView } = await import('../src/ui/lazy-modals');
    const api = createLazySolarView({
      language: () => lang,
      time: () => 0,
      step: vi.fn(),
      jump: vi.fn(),
      now: vi.fn(),
      earthMoon: vi.fn(),
    }, { onError });

    open.click();
    await flush();
    const status = stage.children.find((el) => el.id === 'lazy-modal-status')!;
    expect(status).toBeTruthy();
    expect(status.hidden).toBe(false);
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toContain('Failed to load Solar system view');
    expect(open.getAttribute('title')).toContain('Failed to load Solar system view');
    expect(onError).toHaveBeenLastCalledWith(status.textContent);

    lang = 'zh';
    api.localize();
    expect(status.textContent).toContain('太阳系视图加载失败');
    expect(open.getAttribute('title')).toContain('太阳系视图加载失败');

    open.click();
    await flush();
    expect(attempts).toBe(2);
    expect(show).toHaveBeenCalledTimes(1);
    expect(status.hidden).toBe(true);
    expect(open.getAttribute('title')).toBeNull();
    expect(onError).toHaveBeenLastCalledWith(null);
  });

  it('shows bilingual error notice for tonight failure and clears on retry success', async () => {
    const { elements } = setupGlobals(['stage', 'tonight-open', 'tonight-current', 'observe-shortcut']);
    const stage = elements.get('stage')!;
    const open = elements.get('tonight-open')!;
    let attempts = 0;
    let replayed = 0;
    let lang: 'en' | 'zh' = 'zh';

    vi.doMock('../src/ui/tonight', () => ({
      mountTonight: () => {
        attempts += 1;
        if (attempts === 1) throw new Error('missing ics subchunk');
        open.addEventListener('click', () => { replayed += 1; });
        return {
          localize: vi.fn(),
          isOpen: () => replayed > 0,
          isStandaloneListOpen: () => false,
          catalogReady: () => undefined,
          citiesReady: () => undefined,
        };
      },
    }));

    const { createLazyTonight } = await import('../src/ui/lazy-modals');
    const api = createLazyTonight({
      language: () => lang,
      place: () => null,
      weatherCity: () => null,
      search: () => [],
      choose: vi.fn(),
      entries: () => [],
      current: () => 25544,
      forecast: vi.fn(),
      track: () => null,
      point: () => null,
      preview: vi.fn(),
    });

    open.click();
    await flush();
    const status = stage.children.find((el) => el.id === 'lazy-modal-status')!;
    expect(status.hidden).toBe(false);
    expect(status.textContent).toContain('今晚观测加载失败');
    expect(open.getAttribute('title')).toContain('今晚观测加载失败');

    lang = 'en';
    api.localize();
    expect(status.textContent).toContain('Failed to load Tonight');

    open.click();
    await flush();
    expect(attempts).toBe(2);
    expect(replayed).toBe(1);
    expect(status.hidden).toBe(true);
    expect(open.getAttribute('title')).toBeNull();
  });

  it('localizes pre-mount tonight trigger labels across all 8 locales with en fallback', async () => {
    const { elements, storage } = setupGlobals(['tonight-open', 'tonight-current', 'observe-shortcut']);
    const open = elements.get('tonight-open')!;
    const current = elements.get('tonight-current')!;
    const shortcut = elements.get('observe-shortcut')!;
    const peakMs = Date.now() + 3_600_000;
    storage.set('orbit-watch-observing-list-v1', JSON.stringify({
      version: 1,
      items: [{
        id: '25544-1',
        noradId: 25544,
        name: 'ISS',
        place: { lat: 1.3, lon: 103.8, heightKm: 0.02, tz: 'Asia/Singapore', label: 'Singapore' },
        epochMs: peakMs - 60_000,
        peakMs,
        riseMs: peakMs - 120_000,
        setMs: peakMs + 120_000,
        azimuthDeg: 180,
        elevationDeg: 55,
        savedMs: peakMs - 180_000,
        outcome: null,
      }],
    }));

    let lang = 'en';
    const { ensureLanguage } = await import('../src/i18n');
    const { createLazyTonight } = await import('../src/ui/lazy-modals');
    const api = createLazyTonight({
      language: () => lang as never,
      place: () => null,
      weatherCity: () => null,
      search: () => [],
      choose: vi.fn(),
      entries: () => [],
      current: () => 25544,
      forecast: vi.fn(),
      track: () => null,
      point: () => null,
      preview: vi.fn(),
    });

    const langs = ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'];
    await Promise.all(langs.map((l) => ensureLanguage(l as never)));
    const byLang = new Map<string, [string, string, string]>();
    for (const l of [...langs, 'xx']) {
      lang = l;
      api.localize();
      const triple: [string, string, string] = [open.textContent, current.textContent, shortcut.textContent];
      for (const s of triple) {
        expect(s.trim().length).toBeGreaterThan(0);
        expect(s).not.toMatch(/  /);
        expect(s).not.toMatch(/。 /);
        if (l !== 'zh' && l !== 'ja') expect(s).not.toMatch(/\p{Script=Han}/u);
      }
      expect(triple[2]).toMatch(/ · 1$/);
      byLang.set(l, triple);
    }

    const enTriple = byLang.get('en')!;
    expect(byLang.get('xx')).toEqual(enTriple);
    for (const l of langs) {
      if (l === 'en') continue;
      const cur = byLang.get(l)!;
      cur.forEach((s, idx) => expect(s).not.toBe(enTriple[idx]));
    }
  });

  it('localizes lazy-modal triggers and failure status messages across all 8 locales with en fallback', async () => {
    const { elements } = setupGlobals(['stage', 'models-open', 'surface-open', 'solar-open']);
    const stage = elements.get('stage')!;
    const modelsBtn = elements.get('models-open')!;
    const surfaceBtn = elements.get('surface-open')!;
    const solarBtn = elements.get('solar-open')!;
    let lang = 'en';

    vi.doMock('../src/ui/model-viewer', () => ({ mountModelViewer: () => { throw new Error('abort'); } }));
    const { ensureLanguage } = await import('../src/i18n');
    const { createLazyModelViewer, createLazySurfaceImagery, createLazySolarView } = await import('../src/ui/lazy-modals');
    const models = createLazyModelViewer({ language: () => lang as never, selected: () => 'iss' });
    const surface = createLazySurfaceImagery({ language: () => lang as never, start: () => null });
    const solar = createLazySolarView({
      language: () => lang as never,
      time: () => 0,
      step: vi.fn(),
      jump: vi.fn(),
      now: vi.fn(),
      earthMoon: vi.fn(),
    });

    modelsBtn.click();
    await flush();
    const status = stage.children.find((el) => el.id === 'lazy-modal-status')!;
    expect(status.hidden).toBe(false);

    const langs = ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'];
    await Promise.all(langs.map((l) => ensureLanguage(l as never)));
    const byLang = new Map<string, [string, string, string, string]>();
    for (const l of [...langs, 'xx']) {
      lang = l;
      models.translate();
      surface.localize();
      solar.localize();
      const quad: [string, string, string, string] = [
        modelsBtn.textContent,
        surfaceBtn.textContent,
        solarBtn.textContent,
        status.textContent,
      ];
      for (const s of quad) {
        expect(s.trim().length, `${l}: ${s}`).toBeGreaterThan(0);
        expect(s, `${l} double space`).not.toMatch(/  /);
        expect(s, `${l} bad period`).not.toMatch(/。 /);
        if (l !== 'zh' && l !== 'ja') expect(s, `${l} Han`).not.toMatch(/\p{Script=Han}/u);
      }
      byLang.set(l, quad);
    }

    const enQuad = byLang.get('en')!;
    expect(byLang.get('xx')).toEqual(enQuad);
    for (const l of langs) {
      if (l === 'en') continue;
      const cur = byLang.get(l)!;
      cur.forEach((s, idx) => expect(s, `${l}[${idx}]`).not.toBe(enQuad[idx]));
    }
  });
});
