import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createTogglePrefs,
  formatClockLine,
  formatDuration,
  formatOffset,
  nextPassInMs,
  readJsonStorage,
  readStorage,
  reminderDelayMs,
  resolveEscapePanel,
  resolveFocusTarget,
  runKeyAction,
  setExpanded,
  setFormatUnits,
  setPressed,
  syncToggleState,
  triggerBlobDownload,
  writeStorage,
} from '../src/ui/format';
import { ensureLanguage, type Lang } from '../src/i18n';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('next pass countdown', () => {
  it('counts to rise, then culmination while up, then next pass', () => {
    const passes = [
      { riseMs: 1000, culminationMs: 2000, setMs: 3000 },
      { riseMs: 10000, culminationMs: 11000, setMs: 12000 },
    ];
    expect(nextPassInMs(passes, 0)).toBe(1000);
    expect(nextPassInMs(passes, 1500)).toBe(500);
    expect(nextPassInMs(passes, 2500)).toBe(7500);
    expect(nextPassInMs(passes, 13000)).toBeNull();
    expect(nextPassInMs([], 0)).toBeNull();
  });
});

describe('pass reminder delay', () => {
  it('fires five minutes before the next future rise', () => {
    const passes = [{ riseMs: 1000 }, { riseMs: 3_600_000 }];
    expect(reminderDelayMs(passes, 2000)).toBe(3_600_000 - 300_000 - 2000);
    expect(reminderDelayMs(passes, 3_400_000)).toBe(0);
    expect(reminderDelayMs(passes, 3_700_000)).toBeNull();
    expect(reminderDelayMs([{ riseMs: null }], 0)).toBeNull();
  });
});

describe('formatClockLine', () => {
  it('zero-pads local and UTC clock fields consistently', () => {
    const sample = new Date(Date.UTC(2026, 0, 2, 3, 4, 5));
    const line = formatClockLine(sample, 'Jan 2');
    expect(line).toMatch(/^Jan 2 \d{2}:\d{2}:\d{2} · UTC 03:04:05$/);
  });
});

describe('formatDuration', () => {
  it('falls back to English units for unloaded or invalid packed locales', () => {
    expect(formatDuration(3723, 'xx' as Lang)).toBe('1h 2m 3s');
    expect(formatOffset(3_723_000, 'xx' as Lang)).toBe('SIM +01:02:03');
    setFormatUnits('yy' as Lang, 'bad|pack');
    expect(formatDuration(65, 'yy' as Lang)).toBe('1m 5s');
  });

  it('formats hours, minutes, and seconds across all 8 locales without altering en or zh', async () => {
    await Promise.all((['ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const).map((code) => ensureLanguage(code)));
    expect(formatDuration(3723, 'en')).toBe('1h 2m 3s');
    expect(formatDuration(125, 'en')).toBe('2m 5s');
    expect(formatDuration(9, 'en')).toBe('9s');
    expect(formatDuration(-4, 'en')).toBe('0s');

    expect(formatDuration(3723, 'zh')).toBe('1小时2分3秒');
    expect(formatDuration(125, 'zh')).toBe('2分5秒');
    expect(formatDuration(9, 'zh')).toBe('9秒');

    expect(formatDuration(3723, 'ja')).toBe('1時間2分3秒');
    expect(formatDuration(125, 'ja')).toBe('2分5秒');
    expect(formatDuration(9, 'ja')).toBe('9秒');

    expect(formatDuration(3723, 'ko')).toBe('1시간 2분 3초');
    expect(formatDuration(125, 'ko')).toBe('2분 5초');
    expect(formatDuration(9, 'ko')).toBe('9초');

    expect(formatDuration(3723, 'ru')).toBe('1 ч 2 мин 3 с');
    expect(formatDuration(125, 'ru')).toBe('2 мин 5 с');
    expect(formatDuration(9, 'ru')).toBe('9 с');

    for (const lang of ['es', 'pt', 'fr'] as const) {
      expect(formatDuration(3723, lang)).toBe('1 h 2 min 3 s');
      expect(formatDuration(125, lang)).toBe('2 min 5 s');
      expect(formatDuration(9, lang)).toBe('9 s');
      expect(formatDuration(0, lang)).toBe('0 s');
    }
  });
});

describe('formatOffset', () => {
  it('formats signed simulated clock offsets across all 8 locales', async () => {
    await Promise.all((['ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const).map((code) => ensureLanguage(code)));
    expect(formatOffset(3_723_000, 'en')).toBe('SIM +01:02:03');
    expect(formatOffset(-65_000, 'en')).toBe('SIM −00:01:05');
    expect(formatOffset(3_723_000, 'zh')).toBe('模拟 +01:02:03');
    expect(formatOffset(3_723_000, 'ja')).toBe('模擬 +01:02:03');
    expect(formatOffset(3_723_000, 'ko')).toBe('모의 +01:02:03');
    expect(formatOffset(3_723_000, 'ru')).toBe('СИМ +01:02:03');
    for (const lang of ['es', 'pt', 'fr'] as const) {
      expect(formatOffset(3_723_000, lang)).toBe('SIM +01:02:03');
      expect(formatOffset(0, lang)).toBe('SIM +00:00:00');
    }
  });
});

describe('triggerBlobDownload', () => {
  it('preserves blob MIME type, filename, click, and delayed revokeObjectURL', () => {
    vi.useFakeTimers();
    const created: Blob[] = [];
    const revoked: string[] = [];
    const anchor = { href: '', download: '', click: vi.fn() };
    vi.stubGlobal('URL', {
      createObjectURL: (blob: Blob) => {
        created.push(blob);
        return 'blob:orbit-watch-test';
      },
      revokeObjectURL: (url: string) => {
        revoked.push(url);
      },
    });
    vi.stubGlobal('document', { createElement: vi.fn(() => anchor) });
    vi.stubGlobal('window', { setTimeout: globalThis.setTimeout.bind(globalThis) });

    const blob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
    triggerBlobDownload(blob, 'orbit-watch-25544.png');

    expect(created).toEqual([blob]);
    expect(created[0].type).toBe('image/png');
    expect(anchor.href).toBe('blob:orbit-watch-test');
    expect(anchor.download).toBe('orbit-watch-25544.png');
    expect(anchor.click).toHaveBeenCalledTimes(1);
    expect(revoked).toEqual([]);

    vi.advanceTimersByTime(999);
    expect(revoked).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(revoked).toEqual(['blob:orbit-watch-test']);
  });
});

describe('safe localStorage helpers', () => {
  it('reads and writes values when localStorage works', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    });
    expect(readStorage('k')).toBeNull();
    expect(writeStorage('k', 'v')).toBe(true);
    expect(readStorage('k')).toBe('v');
  });

  it('returns null / false safely when localStorage is unavailable or throws', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(readStorage('k')).toBeNull();
    expect(writeStorage('k', 'v')).toBe(false);

    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('SecurityError'); },
      setItem: () => { throw new Error('QuotaExceededError'); },
    });
    expect(readStorage('k')).toBeNull();
    expect(writeStorage('k', 'v')).toBe(false);
  });

  it('parses valid JSON storage safely and returns null on missing or malformed JSON', () => {
    const store = new Map<string, string>([
      ['good', '{"lat":1,"lon":2,"dist":3}'],
      ['bad', '{not-json'],
    ]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    });
    expect(readJsonStorage<{ lat: number }>('good')).toEqual({ lat: 1, lon: 2, dist: 3 });
    expect(readJsonStorage('bad')).toBeNull();
    expect(readJsonStorage('missing')).toBeNull();
  });
});

describe('createTogglePrefs', () => {
  it('restores stored on/off flags, respects restore:false, and toggles with optional persistence', () => {
    const store = new Map<string, string>([
      ['k-clouds', 'off'],
      ['k-labels', 'off'],
      ['k-rotate', 'on'],
    ]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    });
    const calls: string[] = [];
    const prefs = createTogglePrefs([
      { id: 'clouds', key: 'k-clouds', apply: (on) => calls.push(`clouds:${on}`) },
      { id: 'labels', key: 'k-labels', restore: false, apply: (on) => calls.push(`labels:${on}`) },
      { id: 'rotate', key: 'k-rotate', defaultOn: false, apply: (on) => calls.push(`rotate:${on}`) },
    ]);

    expect(prefs.get('clouds')).toBe(false);
    expect(prefs.get('labels')).toBe(true);
    expect(prefs.get('rotate')).toBe(true);
    expect(calls).toEqual(['clouds:false', 'rotate:true']);

    expect(prefs.toggle('clouds', false)).toBe(true);
    expect(store.get('k-clouds')).toBe('off');
    expect(prefs.toggle('labels')).toBe(false);
    expect(store.get('k-labels')).toBe('off');
    expect(prefs.toggle('clouds')).toBe(false);
    expect(store.get('k-clouds')).toBe('off');
    expect(prefs.toggle('clouds')).toBe(true);
    expect(store.get('k-clouds')).toBe('on');
    expect(calls).toEqual([
      'clouds:false',
      'rotate:true',
      'clouds:true',
      'labels:false',
      'clouds:false',
      'clouds:true',
    ]);
  });
});

describe('setPressed and runKeyAction', () => {
  it('writes stringified aria-pressed attribute', () => {
    const attrs = new Map<string, string>();
    const el = { setAttribute: (name: string, value: string) => { attrs.set(name, value); } };
    setPressed(el, true);
    expect(attrs.get('aria-pressed')).toBe('true');
    setPressed(el, false);
    expect(attrs.get('aria-pressed')).toBe('false');
  });

  it('writes stringified aria-expanded and keeps toggle class and aria-pressed in sync', () => {
    const attrs = new Map<string, string>();
    const classes = new Set<string>();
    const el = {
      setAttribute: (name: string, value: string) => { attrs.set(name, value); },
      classList: {
        toggle: (name: string, force?: boolean) => {
          const next = force ?? !classes.has(name);
          if (next) classes.add(name);
          else classes.delete(name);
          return next;
        },
      } as DOMTokenList,
    };
    setExpanded(el, true);
    expect(attrs.get('aria-expanded')).toBe('true');
    setExpanded(el, false);
    expect(attrs.get('aria-expanded')).toBe('false');

    syncToggleState(el, true);
    expect(classes.has('on')).toBe(true);
    expect(attrs.get('aria-pressed')).toBe('true');
    syncToggleState(el, false);
    expect(classes.has('on')).toBe(false);
    expect(attrs.get('aria-pressed')).toBe('false');
    syncToggleState(el, true, 'ok');
    expect(classes.has('ok')).toBe(true);
    expect(attrs.get('aria-pressed')).toBe('true');
  });

  it('dispatches hotkeys case-insensitively and returns false on misses', () => {
    const calls: string[] = [];
    const table = {
      f: () => calls.push('fullscreen'),
      u: () => calls.push('aurora'),
    };
    expect(runKeyAction('F', table)).toBe(true);
    expect(runKeyAction('u', table)).toBe(true);
    expect(runKeyAction('x', table)).toBe(false);
    expect(calls).toEqual(['fullscreen', 'aurora']);
  });

  it('closes only the topmost open panel on Escape and defers to open dialogs', () => {
    expect(resolveEscapePanel({ helpOpen: true, consoleOpen: true, moreOpen: true, stationOpen: true, lunarOpen: true, modalOpen: true })).toBeNull();
    expect(resolveEscapePanel({ helpOpen: true, consoleOpen: true, moreOpen: true, stationOpen: true, lunarOpen: true })).toBe('help');
    expect(resolveEscapePanel({ helpOpen: false, consoleOpen: true, moreOpen: true, stationOpen: true, lunarOpen: true })).toBe('console');
    expect(resolveEscapePanel({ helpOpen: false, consoleOpen: false, moreOpen: true, stationOpen: true, lunarOpen: true })).toBe('more');
    expect(resolveEscapePanel({ helpOpen: false, consoleOpen: false, moreOpen: false, stationOpen: true, lunarOpen: true })).toBe('station');
    expect(resolveEscapePanel({ helpOpen: false, consoleOpen: false, moreOpen: false, stationOpen: false, lunarOpen: true })).toBe('lunar');
    expect(resolveEscapePanel({ helpOpen: false, consoleOpen: false, moreOpen: false, stationOpen: false, lunarOpen: false })).toBeNull();
  });

  it('falls back when opener is detached or inside the hidden container', () => {
    const external = { isConnected: true };
    const inside = { isConnected: true };
    const detached = { isConnected: false };
    const fallback = { isConnected: true };
    const container = { contains: (node: unknown) => node === inside };
    expect(resolveFocusTarget(external, container, fallback)).toBe(external);
    expect(resolveFocusTarget(inside, container, fallback)).toBe(fallback);
    expect(resolveFocusTarget(detached, container, fallback)).toBe(fallback);
    expect(resolveFocusTarget(null, container, fallback)).toBe(fallback);
  });

  it('uses scroll-allowing focus() on app.ts Escape/close focus-return paths', () => {
    const src = readFileSync(resolve('src/ui/app.ts'), 'utf8');
    expect(src).not.toContain('focusQuiet(helpBtn)');
    expect(src).not.toContain('focusQuiet(elConsoleBtn)');
    expect(src).not.toContain('focusQuiet(target)');
    expect(src).not.toContain('focusQuiet(lunar.open)');
    expect(src).not.toContain('focusQuiet(siteToggle)');
    expect(src).not.toContain("focusQuiet(more.querySelector('summary'))");
  });

  it('uses scrollIntoView nearest on sub-dialog close focus-return paths', () => {
    for (const file of [
      'src/ui/field-guide.ts',
      'src/ui/observing-list.ts',
      'src/ui/offline-card.ts',
      'src/ui/tonight.ts',
      'src/ui/model-viewer.ts',
      'src/ui/surface-imagery.ts',
      'src/ui/solar-view.ts',
    ]) {
      const src = readFileSync(resolve(file), 'utf8');
      const closeIdx = src.indexOf("dialog.addEventListener('close'");
      expect(closeIdx, `${file} close handler`).toBeGreaterThan(-1);
      const closeBlock = src.slice(closeIdx, closeIdx + 1200);
      expect(closeBlock, `${file} close focus should scroll`).not.toMatch(/preventScroll\s*:\s*true/);
      expect(closeBlock, `${file} close focus should call scrollIntoView`).toContain("scrollIntoView({ block: 'nearest' })");
    }
  });

  it('keeps .tonight-pass p.observe-save-note full-width with flex-basis auto on narrow screens', () => {
    const css = readFileSync(resolve('src/style.css'), 'utf8');
    expect(css).toMatch(/@media\s*\(max-width:\s*555px\)\s*\{[^}]*\.tonight-pass\s+p\.observe-save-note\s*\{[^}]*width:\s*100%[^}]*flex-basis:\s*auto/);
  });
});
