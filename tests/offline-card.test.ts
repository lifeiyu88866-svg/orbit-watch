import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = () => void;

class FakeNode {
  textContent = '';
  hidden = false;
  disabled = false;
  open = false;
  src = '';
  href = '';
  download = '';
  alt = '';
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  listeners = new Map<string, Listener[]>();
  events: string[] = [];

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }

  removeAttribute(name: string): void {
    this.attrs.delete(name);
    if (name === 'src') this.src = '';
    if (name === 'href') this.href = '';
    this.events.push(`remove:${name}`);
  }

  addEventListener(type: string, fn: Listener): void {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }

  dispatch(type: string): void {
    for (const fn of [...(this.listeners.get(type) ?? [])]) fn();
  }

  showModal(): void {
    this.open = true;
  }

  close(): void {
    this.open = false;
    this.dispatch('close');
  }

  focus(): void {}
}

describe('offline-card blob URL lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.doUnmock('../src/ui/offline-card-image');
    vi.unstubAllGlobals();
  });

  function setup() {
    const ids = ['dialog', 'preview', 'download', 'share', 'theme', 'status', 'close', 'title', 'intro'];
    const nodes = new Map<string, FakeNode>();
    for (const id of ids) nodes.set(`offline-card-${id}`, new FakeNode());
    const callOrder: string[] = [];
    const revoked: string[] = [];
    let urlSeq = 0;

    vi.stubGlobal('document', {
      getElementById: (id: string) => nodes.get(id) ?? null,
      createElement: () => ({
        toBlob: (cb: (blob: Blob | null) => void) => cb(new Blob(['png'], { type: 'image/png' })),
      }),
    });
    vi.stubGlobal('window', {
      setTimeout: (cb: () => void, ms: number) => globalThis.setTimeout(cb, ms) as unknown as number,
      clearTimeout: (id: number | undefined) => {
        if (id !== undefined) globalThis.clearTimeout(id);
      },
    });
    vi.stubGlobal('navigator', {});
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:offline-${++urlSeq}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u: string) => {
      const preview = nodes.get('offline-card-preview')!;
      callOrder.push(`revoke:${u}:src=${preview.src}`);
      revoked.push(u);
    });
    vi.doMock('../src/ui/offline-card-image', () => ({
      drawOfflineCard: () => {},
    }));

    return {
      nodes,
      revoked,
      callOrder,
      details: {
        track: { peak: { tMs: Date.UTC(2027, 0, 1, 12, 0) } },
      } as never,
    };
  }

  it('revokes unused preview blob URL immediately on theme switch and dialog close after clearing src/href', async () => {
    const { nodes, revoked, callOrder, details } = setup();
    const { mountOfflineCard } = await import('../src/ui/offline-card');
    const card = mountOfflineCard(() => 'en');
    const opener = new FakeNode() as unknown as HTMLElement;

    card.open({ details, opener, night: false });
    await vi.advanceTimersByTimeAsync(50);
    expect(nodes.get('offline-card-preview')!.src).toBe('blob:offline-1');
    expect(revoked).toEqual([]);

    // Toggle theme without downloading -> revoke immediately after clearing preview.src
    nodes.get('offline-card-theme')!.dispatch('click');
    expect(revoked).toEqual(['blob:offline-1']);
    expect(callOrder[0]).toBe('revoke:blob:offline-1:src=');

    await vi.advanceTimersByTimeAsync(50);
    expect(nodes.get('offline-card-preview')!.src).toBe('blob:offline-2');

    // Close without downloading -> revoke immediately
    card.close();
    expect(revoked).toEqual(['blob:offline-1', 'blob:offline-2']);
    expect(callOrder[1]).toBe('revoke:blob:offline-2:src=');
  });

  it('keeps 15s grace window after download click before revoking blob URL', async () => {
    const { nodes, revoked, details } = setup();
    const { mountOfflineCard } = await import('../src/ui/offline-card');
    const card = mountOfflineCard(() => 'zh');
    const opener = new FakeNode() as unknown as HTMLElement;

    card.open({ details, opener, night: false });
    await vi.advanceTimersByTimeAsync(50);
    expect(nodes.get('offline-card-download')!.href).toBe('blob:offline-1');

    nodes.get('offline-card-download')!.dispatch('click');
    card.close();
    expect(nodes.get('offline-card-download')!.href).toBe('');
    expect(revoked).toEqual([]);

    await vi.advanceTimersByTimeAsync(14_999);
    expect(revoked).toEqual([]);

    await vi.advanceTimersByTimeAsync(1);
    expect(revoked).toEqual(['blob:offline-1']);
  });

  it('updates labels and status text on live language switch without recreating the blob URL', async () => {
    const { nodes, revoked, details } = setup();
    let lang: 'en' | 'zh' = 'en';
    const { mountOfflineCard } = await import('../src/ui/offline-card');
    const card = mountOfflineCard(() => lang);
    const opener = new FakeNode() as unknown as HTMLElement;

    card.open({ details, opener, night: true });
    expect(nodes.get('offline-card-title')!.textContent).toBe('Offline observing card');
    expect(nodes.get('offline-card-status')!.textContent).toBe('Rendering the card…');

    await vi.advanceTimersByTimeAsync(50);
    expect(nodes.get('offline-card-preview')!.src).toBe('blob:offline-1');
    expect(nodes.get('offline-card-status')!.textContent).toBe('Download the PNG and open the image offline.');

    lang = 'zh';
    card.localize();
    expect(nodes.get('offline-card-title')!.textContent).toBe('离线观测卡');
    expect(nodes.get('offline-card-close')!.attrs.get('aria-label')).toBe('返回现场引导');
    expect(nodes.get('offline-card-theme')!.textContent).toBe('暗红配色');
    expect(nodes.get('offline-card-status')!.textContent).toBe('下载 PNG 后，可直接打开图片离线查看。');
    expect(nodes.get('offline-card-preview')!.src).toBe('blob:offline-1');
    expect(revoked).toEqual([]);

    lang = 'en';
    card.localize();
    expect(nodes.get('offline-card-title')!.textContent).toBe('Offline observing card');
    expect(nodes.get('offline-card-status')!.textContent).toBe('Download the PNG and open the image offline.');
    card.close();
  });

  it('surfaces error when offline-card-image fails to load and recovers on explicit theme retry', async () => {
    const { nodes, details } = setup();
    let fail = true;
    const drawOfflineCard = vi.fn(() => {
      if (fail) throw new Error('chunk load aborted');
    });
    vi.doMock('../src/ui/offline-card-image', () => ({ drawOfflineCard }));
    const { mountOfflineCard } = await import('../src/ui/offline-card');
    const card = mountOfflineCard(() => 'en');
    const opener = new FakeNode() as unknown as HTMLElement;

    card.open({ details, opener, night: false });
    await vi.advanceTimersByTimeAsync(50);
    expect(nodes.get('offline-card-dialog')!.dataset.ready).toBe('error');
    expect(drawOfflineCard).toHaveBeenCalledTimes(1);

    fail = false;
    nodes.get('offline-card-theme')!.dispatch('click');
    await vi.advanceTimersByTimeAsync(50);
    expect(nodes.get('offline-card-dialog')!.dataset.ready).toBe('true');
    expect(nodes.get('offline-card-preview')!.src).toBe('blob:offline-1');
    expect(drawOfflineCard).toHaveBeenCalledTimes(2);
    card.close();
  });
});

describe('cardLabels 8-locale coverage', () => {
  it('localizes all 8 locales with Intl locale tags and falls back to en for unknown codes', async () => {
    const { ensureTonightLanguage } = await import('../src/ui/tonight-i18n');
    await Promise.all((['ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const).map((l) => ensureTonightLanguage(l)));
    const { cardLabels } = await import('../src/ui/offline-card-image');
    const expectedLocales: Record<string, string> = {
      en: 'en-GB', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR',
      ru: 'ru-RU', es: 'es-ES', pt: 'pt-PT', fr: 'fr-FR',
    };
    const en = cardLabels('en');
    for (const [lang, locale] of Object.entries(expectedLocales)) {
      const labels = cardLabels(lang);
      expect(labels.locale, `${lang}.locale`).toBe(locale);
      expect(labels.cardinals.length, `${lang}.cardinals`).toBe(4);
      const all = [
        labels.title, ...labels.cardinals, labels.lookUp, labels.pathStart, labels.highest,
        labels.ends, labels.pathEnd, labels.elevation, labels.legend, labels.elements,
        labels.stale, labels.local, labels.disclaimer,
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
        expect(labels.title, `${lang}.title`).not.toBe(en.title);
        expect(labels.disclaimer, `${lang}.disclaimer`).not.toBe(en.disclaimer);
      }
    }
    expect(cardLabels('xx')).toEqual(en);
  });
});

describe('offlineCardLabels 8-locale coverage', () => {
  it('localizes all dialog/status labels across 8 locales with en fallback', async () => {
    const { ensureTonightLanguage } = await import('../src/ui/tonight-i18n');
    await Promise.all((['ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const).map((l) => ensureTonightLanguage(l)));
    const { offlineCardLabels } = await import('../src/ui/offline-card');
    const langs = ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const;
    const en = offlineCardLabels('en');
    for (const lang of langs) {
      const labels = offlineCardLabels(lang);
      const entries = Object.entries(labels);
      expect(entries.length).toBe(13);
      for (const [key, value] of entries) {
        expect(value.trim().length, `${lang}.${key} empty`).toBeGreaterThan(0);
        expect(value, `${lang}.${key} fullstop space`).not.toContain('。 ');
        expect(value, `${lang}.${key} double space`).not.toContain('  ');
        if (lang !== 'zh' && lang !== 'ja') {
          expect(value, `${lang}.${key} Han residue`).not.toMatch(/[\u4e00-\u9fff]/);
        }
        if (lang !== 'en') {
          expect(value, `${lang}.${key} localized`).not.toBe(en[key as keyof typeof en]);
        }
      }
    }
    expect(offlineCardLabels('xx')).toEqual(en);
  });
});
