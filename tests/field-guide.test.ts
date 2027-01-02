import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Lang } from '../src/i18n';
import { displayRemaining, fieldMoment, shortestTurn } from '../src/orbit/field-guide';
import { fieldGuideLabels, mountFieldGuide } from '../src/ui/field-guide';
import { ensureTonightLanguage } from '../src/ui/tonight-i18n';

const EXTRA_LANGS: readonly Lang[] = ['ja', 'ko', 'ru', 'es', 'pt', 'fr'];
beforeAll(async () => {
  expect(await Promise.all(EXTRA_LANGS.map((l) => ensureTonightLanguage(l)))).toEqual(EXTRA_LANGS.map(() => true));
});

class FakeElement {
  hidden = false;
  open = false;
  textContent = '';
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  listeners = new Map<string, Array<() => void>>();
  children: unknown[] = [];
  isConnected = true;
  focused = false;
  scrolledIntoView: ScrollIntoViewOptions | null = null;
  value = '0';
  max = '1';
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  getAttribute(name: string) { return this.attributes.get(name) ?? null; }
  addEventListener(type: string, fn: () => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }
  emit(type: string) {
    for (const fn of this.listeners.get(type) ?? []) fn();
  }
  querySelectorAll() { return []; }
  replaceChildren(...nodes: unknown[]) { this.children = nodes; }
  showModal() { this.open = true; }
  close() { if (!this.open) return; this.open = false; this.emit('close'); }
  focus() { this.focused = true; }
  scrollIntoView(opts?: ScrollIntoViewOptions) { this.scrolledIntoView = opts ?? {}; }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('phone field guide', () => {
  const interval = { startMs: 10000, endMs: 20000 };
  it('separates awaiting the pass, tracking it, and a completed pass', () => {
    expect(fieldMoment(interval, 8000, null)).toEqual({ phase: 'waiting', at: 10000, remainingMs: 2000 });
    expect(fieldMoment(interval, 14000, null)).toEqual({ phase: 'tracking', at: 14000, remainingMs: 6000 });
    expect(fieldMoment(interval, 20000, null)).toEqual({ phase: 'ended', at: 20000, remainingMs: 0 });
  });
  it('clamps the independent rehearsal clock to a known pass', () => {
    expect(fieldMoment(interval, 8000, 15000)).toEqual({ phase: 'rehearsal', at: 15000, remainingMs: 0 });
    expect(fieldMoment(interval, 8000, 28000).at).toBe(20000);
    expect(fieldMoment(interval, 8000, 100).at).toBe(10000);
  });
  it('uses the shorter turn on both sides of true north', () => {
    expect(shortestTurn(350, 10)).toBe(20);
    expect(shortestTurn(10, 350)).toBe(-20);
    expect(shortestTurn(270, 90)).toBe(-180);
    expect(shortestTurn(360, 0)).toBe(0);
  });
  it('shows hours only when needed and does not round down the countdown', () => {
    expect(displayRemaining(60001)).toBe('01:01');
    expect(displayRemaining(3601000)).toBe('01:00:01');
    expect(displayRemaining(-10)).toBe('00:00');
  });

  it('hides manual heading controls, map disclaimer, and stale banner when track is null and returns focus on close', () => {
    const elements = new Map<string, FakeElement>();
    let currentLang: 'en' | 'zh' = 'en';
    let tickFn = () => {};
    const getEl = (id: string) => {
      let el = elements.get(id);
      if (!el) {
        el = new FakeElement();
        elements.set(id, el);
      }
      return el;
    };
    getEl('field-manual').open = true;
    getEl('field-stale').hidden = false;
    vi.stubGlobal('document', {
      hidden: false,
      getElementById: (id: string) => getEl(id),
    });
    vi.stubGlobal('window', {
      setInterval: (fn: () => void) => { tickFn = fn; return 1; },
      clearInterval: () => {},
    });

    const guide = mountFieldGuide(() => currentLang);
    const opener = new FakeElement();
    guide.open({
      title: 'ISS',
      site: 'Beijing',
      publicSite: 'Beijing · China',
      timeZone: 'Asia/Shanghai',
      track: null,
      epochMs: Date.now(),
      opener: opener as unknown as HTMLElement,
      clock: () => '12:00',
      direction: () => 'N',
      look: () => null,
      clouds: () => '',
    });

    expect(getEl('field-dialog').dataset.phase).toBe('unavailable');
    expect(getEl('field-status-panel').hidden).toBe(true);
    expect(getEl('field-bearing-panel').hidden).toBe(true);
    expect(getEl('field-map').hidden).toBe(true);
    expect(getEl('field-toolbar').hidden).toBe(true);
    expect(getEl('field-manual').hidden).toBe(true);
    expect(getEl('field-manual').open).toBe(false);
    expect(getEl('field-disclaimer').hidden).toBe(true);
    expect(getEl('field-stale').hidden).toBe(true);
    expect(getEl('field-title').textContent).toBe('Field guide');
    expect(getEl('field-close').getAttribute('aria-label')).toBe('Return to the passes');
    expect(getEl('field-phase').textContent).toBe('There is no valid path for this pass. Return to the list and recalculate.');

    currentLang = 'zh';
    tickFn();
    expect(getEl('field-title').textContent).toBe('现场引导');
    expect(getEl('field-close').getAttribute('aria-label')).toBe('返回过境列表');
    expect(getEl('field-phase').textContent).toBe('这次过境缺少可用的路线数据。请返回列表重新计算。');
    expect(getEl('field-phase').textContent).not.toMatch(/。\s|\s。/);

    currentLang = 'en';
    tickFn();
    expect(getEl('field-title').textContent).toBe('Field guide');
    expect(getEl('field-phase').textContent).toBe('There is no valid path for this pass. Return to the list and recalculate.');

    guide.close();
    expect(opener.focused).toBe(true);
    expect(opener.scrolledIntoView).toEqual({ block: 'nearest' });
  });

  it('uses resolveOpener when the original opener was detached by a live re-render', () => {
    const elements = new Map<string, FakeElement>();
    const getEl = (id: string) => {
      let el = elements.get(id);
      if (!el) {
        el = new FakeElement();
        elements.set(id, el);
      }
      return el;
    };
    vi.stubGlobal('document', { hidden: false, getElementById: (id: string) => getEl(id) });
    vi.stubGlobal('window', { setInterval: () => 1, clearInterval: () => {} });

    const guide = mountFieldGuide(() => 'zh');
    const detachedOpener = new FakeElement();
    const reboundOpener = new FakeElement();
    guide.open({
      title: 'ISS',
      site: 'London',
      publicSite: 'London · UK',
      timeZone: 'Europe/London',
      track: null,
      epochMs: Date.now(),
      opener: detachedOpener as unknown as HTMLElement,
      resolveOpener: () => reboundOpener as unknown as HTMLElement,
      clock: () => '12:00',
      direction: () => 'N',
      look: () => null,
      clouds: () => '',
    });

    detachedOpener.isConnected = false;
    guide.close();
    expect(detachedOpener.focused).toBe(false);
    expect(reboundOpener.focused).toBe(true);
    expect(reboundOpener.scrolledIntoView).toEqual({ block: 'nearest' });
  });

  it('provides localized field guide copy for all 8 locales with en fallback', () => {
    const langs = ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'];
    const en = fieldGuideLabels('en');
    expect(fieldGuideLabels('xx')).toEqual(en);

    for (const lang of langs) {
      const labels = fieldGuideLabels(lang);
      const values = [
        ...Object.entries(labels)
          .filter(([k]) => k !== 'compass')
          .map(([k, v]) => [k, v as string] as const),
        ...labels.compass.map((v, i) => [`compass[${i}]`, v] as const),
      ];
      for (const [key, value] of values) {
        expect(value.trim().length, `${lang}.${key}`).toBeGreaterThan(0);
        expect(value, `${lang}.${key} double space`).not.toMatch(/  /);
        expect(value, `${lang}.${key} bad period`).not.toMatch(/。 /);
        if (lang !== 'zh' && lang !== 'ja') expect(value, `${lang}.${key} Han`).not.toMatch(/\p{Script=Han}/u);
      }
      if (lang !== 'en') {
        expect(labels.title, `${lang}.title`).not.toBe(en.title);
        expect(labels.disclaimer, `${lang}.disclaimer`).not.toBe(en.disclaimer);
        expect(labels.noTrack, `${lang}.noTrack`).not.toBe(en.noTrack);
        expect(labels.turnLeft, `${lang}.turnLeft`).not.toBe(en.turnLeft);
      }
      expect(labels.tiltUp).toContain('{deg}');
      expect(labels.turnLeft).toContain('{deg}');
      expect(labels.turnRight).toContain('{deg}');
      expect(labels.faceFmt).toContain('{dir}');
      expect(labels.startsIn).toContain('{time}');
      expect(labels.leftFmt).toContain('{time}');
    }
  });
});
