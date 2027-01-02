import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Pass } from '../src/types';
import { OBSERVING_LIST_KEY, isUpcoming, matchRefreshedPass, nearSaved, newObservation, parseObservingList, savedCheckWindow } from '../src/orbit/observing-list';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const epoch=Date.parse('2026-12-12T05:26:00Z'), peak=Date.parse('2026-12-13T21:54:00Z');
const site={lat:39.9075,lon:116.3972,heightKm:.03,tz:'Asia/Shanghai',label:'北京'};
const passAt=(date:number):Pass=>({kind:'pass',riseMs:date-180000,riseExact:true,culminationMs:date,setMs:date+180000,setExact:true,
  durationSec:360,maxElevationDeg:60,azimuthDeg:136,minGroundKm:400,inProgress:false,sunlit:true,observerSunElDeg:-15,visibleLikely:true});
const row={noradId:25544,name:'ISS',epochMs:epoch,origin:'bundled',pass:passAt(peak)};
const item=newObservation(row,site,peak-3600000);
const payload=(items:unknown[])=>JSON.stringify({version:1,items});

describe('local observing list',()=>{
  it('round-trips planning data and records a sighting without changing predicted times',()=>{
    const [saved]=parseObservingList(payload([{...item,outcome:'seen'}]));
    expect(saved).toEqual({...item,outcome:'seen'});
    expect(parseObservingList('broken')).toEqual([]);
  });
  it('drops corrupt stations and does not trust stored keys or invalid time zones',()=>{
    const list=parseObservingList(payload([{...item,id:'incorrect'}, {...item,place:{...site,tz:'?'}}, {...item,azimuthDeg:700}]));
    expect(list).toEqual([item]);
  });
  it('de-duplicates a nearby pass at the same site, not another city or orbit',()=>{
    expect(nearSaved([item],{...item,peakMs:peak+120000})).toEqual(item);
    expect(nearSaved([item],{...item,peakMs:peak+5400000})).toBeUndefined();
    expect(nearSaved([item],{...item,place:{...site,lon:110}})).toBeUndefined();
    expect(isUpcoming(item,peak+1000)).toBe(true);
    expect(isUpcoming(item,peak+200000)).toBe(false);
  });
  it('matches only a still-relevant pass near the original time with trustworthy boundaries',()=>{
    const same=passAt(peak+60000), unrelated=passAt(peak+5400000);
    expect(savedCheckWindow(item).endMs-peak).toBe(16*60000);
    expect(matchRefreshedPass(item,[unrelated,same],peak-1000)).toEqual(same);
    expect(matchRefreshedPass(item,[unrelated],peak-1000)).toBeNull();
    expect(matchRefreshedPass(item,[{...same,setMs:null,setExact:false}],peak-1000)).toBeNull();
    expect(matchRefreshedPass(item,[same],peak+600000)).toBeNull();
  });
});

class FakeElement {
  textContent = '';
  className = '';
  type = '';
  hidden = false;
  disabled = false;
  open = false;
  isConnected = true;
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  children: FakeElement[] = [];
  listeners = new Map<string, Array<(ev?: unknown) => unknown>>();
  classList = {
    add: (name: string) => {
      const parts = new Set(this.className.split(/\s+/).filter(Boolean));
      parts.add(name);
      this.className = [...parts].join(' ');
    },
  };
  setAttribute(name: string, value: string) { this.attrs.set(name, value); }
  getAttribute(name: string) { return this.attrs.get(name) ?? null; }
  removeAttribute(name: string) { this.attrs.delete(name); }
  append(...nodes: FakeElement[]) { this.children.push(...nodes); }
  replaceChildren(...nodes: FakeElement[]) { this.children = [...nodes]; }
  addEventListener(name: string, fn: (ev?: unknown) => unknown) {
    const list = this.listeners.get(name) ?? [];
    list.push(fn);
    this.listeners.set(name, list);
  }
  async dispatch(name: string) {
    for (const fn of [...(this.listeners.get(name) ?? [])]) await fn();
  }
  showModal() { this.open = true; }
  close() { this.open = false; void this.dispatch('close'); }
  focus() {}
  querySelector() { return null; }
}

function findButtons(root: FakeElement): FakeElement[] {
  const out: FakeElement[] = [];
  for (const child of root.children) {
    if (child.className.includes('observe-guide')) out.push(child);
    out.push(...findButtons(child));
  }
  return out;
}

describe('mountObservingList recheck focus preservation', () => {
  it('uses aria-disabled instead of disabled during recheck and clears it before opening guide', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(peak - 3600000);
    const ids = ['dialog', 'open', 'shortcut', 'status', 'future-title', 'past-title', 'future', 'past', 'past-group', 'title', 'intro', 'close'];
    const nodes = new Map<string, FakeElement>(ids.map((id) => [`observe-${id}`, new FakeElement()]));
    const store = new Map<string, string>([[OBSERVING_LIST_KEY, payload([item])]]);
    vi.stubGlobal('document', {
      getElementById: (id: string) => nodes.get(id) ?? null,
      createElement: () => new FakeElement(),
    });
    vi.stubGlobal('window', { addEventListener: () => {} });
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    });

    const { mountObservingList } = await import('../src/ui/observing-list');
    let resolveRecheck!: (value: { row: typeof row; window: { startMs: number; endMs: number } } | null) => void;
    let observedInGuide: { disabled: boolean; ariaDisabled: string | null } | null = null;
    const list = mountObservingList({
      language: () => 'zh',
      locationLabel: (l) => l,
      targetLabel: (i) => i.name,
      direction: () => 'SE 136°',
      catalogAvailable: () => true,
      recheck: () => new Promise((resolve) => { resolveRecheck = resolve; }),
      guide: (_saved, _refreshed, opener) => {
        const el = opener as unknown as FakeElement;
        observedInGuide = { disabled: el.disabled, ariaDisabled: el.getAttribute('aria-disabled') };
      },
      changed: () => {},
      browse: () => {},
    });

    list.show(nodes.get('observe-shortcut') as unknown as HTMLElement);
    const [guideBtn] = findButtons(nodes.get('observe-future')!);
    expect(guideBtn).toBeDefined();

    const clickPromise = guideBtn.dispatch('click');
    // While recheck is in flight: never set disabled (which blurs focus to body).
    expect(guideBtn.disabled).toBe(false);
    expect(guideBtn.getAttribute('aria-disabled')).toBe('true');

    // Second click while checking is ignored cleanly.
    await guideBtn.dispatch('click');
    resolveRecheck({ row, window: savedCheckWindow(item) });
    await clickPromise;

    expect(observedInGuide).toEqual({ disabled: false, ariaDisabled: null });
    expect(guideBtn.disabled).toBe(false);
    expect(guideBtn.getAttribute('aria-disabled')).toBeNull();
  });

  it('clears aria-disabled and keeps button enabled when recheck returns null or throws', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(peak - 3600000);
    const ids = ['dialog', 'open', 'shortcut', 'status', 'future-title', 'past-title', 'future', 'past', 'past-group', 'title', 'intro', 'close'];
    const nodes = new Map<string, FakeElement>(ids.map((id) => [`observe-${id}`, new FakeElement()]));
    const store = new Map<string, string>([[OBSERVING_LIST_KEY, payload([item])]]);
    vi.stubGlobal('document', {
      getElementById: (id: string) => nodes.get(id) ?? null,
      createElement: () => new FakeElement(),
    });
    vi.stubGlobal('window', { addEventListener: () => {} });
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    });

    const { mountObservingList } = await import('../src/ui/observing-list');
    let mode: 'null' | 'throw' = 'null';
    const list = mountObservingList({
      language: () => 'en',
      locationLabel: (l) => l,
      targetLabel: (i) => i.name,
      direction: () => 'SE 136°',
      catalogAvailable: () => true,
      recheck: async () => {
        if (mode === 'throw') throw new Error('boom');
        return null;
      },
      guide: () => {},
      changed: () => {},
      browse: () => {},
    });

    list.show(nodes.get('observe-shortcut') as unknown as HTMLElement);
    const [guideBtn] = findButtons(nodes.get('observe-future')!);
    await guideBtn.dispatch('click');
    expect(guideBtn.disabled).toBe(false);
    expect(guideBtn.getAttribute('aria-disabled')).toBeNull();

    mode = 'throw';
    await guideBtn.dispatch('click');
    expect(guideBtn.disabled).toBe(false);
    expect(guideBtn.getAttribute('aria-disabled')).toBeNull();
  });

  it('re-resolves .observe-guide by stable observation id after re-render and falls back to close button', async () => {
    const { resolveObservationOpener } = await import('../src/ui/observing-list');
    const closeBtn = new FakeElement();
    const refreshedGuide = new FakeElement();
    const hiddenGuide = new FakeElement();
    hiddenGuide.hidden = true;
    const disabledGuide = new FakeElement();
    disabledGuide.disabled = true;

    const makeCard = (id: string, btn: FakeElement | null) => ({
      dataset: { observationId: id },
      querySelector: () => btn as unknown as HTMLElement | null,
    });
    const openDialog = {
      open: true,
      querySelectorAll: () => [
        makeCard('other', new FakeElement()),
        makeCard('target', refreshedGuide),
      ],
    };

    expect(resolveObservationOpener(openDialog, 'target', closeBtn as unknown as HTMLElement)).toBe(refreshedGuide);
    expect(resolveObservationOpener(openDialog, 'missing', closeBtn as unknown as HTMLElement)).toBe(closeBtn);
    expect(resolveObservationOpener({
      open: true,
      querySelectorAll: () => [makeCard('target', hiddenGuide)],
    }, 'target', closeBtn as unknown as HTMLElement)).toBe(closeBtn);
    expect(resolveObservationOpener({
      open: true,
      querySelectorAll: () => [makeCard('target', disabledGuide)],
    }, 'target', closeBtn as unknown as HTMLElement)).toBe(closeBtn);
    expect(resolveObservationOpener({ open: false, querySelectorAll: () => [] }, 'target', closeBtn as unknown as HTMLElement)).toBeNull();
  });
});

describe('observingListLabels 8-locale coverage', () => {
  it('localizes all observing-list labels across 8 locales with Intl locale tags and en fallback', async () => {
    const { ensureTonightLanguage } = await import('../src/ui/tonight-i18n');
    await Promise.all((['ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const).map((l) => ensureTonightLanguage(l)));
    const { observingListLabels } = await import('../src/ui/observing-list');
    const expectedLocales: Record<string, string> = {
      en: 'en-GB', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR',
      ru: 'ru-RU', es: 'es-ES', pt: 'pt-PT', fr: 'fr-FR',
    };
    const en = observingListLabels('en');
    for (const [lang, locale] of Object.entries(expectedLocales)) {
      const labels = observingListLabels(lang);
      expect(labels.locale, `${lang}.locale`).toBe(locale);
      for (const [key, value] of Object.entries(labels)) {
        if (key === 'locale') continue;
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
    expect(observingListLabels('xx')).toEqual(en);
  });
});
