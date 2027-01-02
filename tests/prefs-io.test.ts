import { describe, expect, it } from 'vitest';
import { formatPrefsError, parsePrefs, serializePrefs } from '../src/ui/prefs-io';

describe('prefs export/import', () => {
  it('round-trips and sanitizes', () => {
    const text = serializePrefs({
      watchlist: [25544, 25994], pinned: [25544],
      coords: { lat: 39.9, lon: 116.4, heightM: 44 }, visibleOnly: true, theme: 'solid',
    });
    expect(parsePrefs(text)).toEqual({
      app: 'orbit-watch', version: 1, watchlist: [25544, 25994], pinned: [25544],
      coords: { lat: 39.9, lon: 116.4, heightM: 44 }, visibleOnly: true, theme: 'solid',
    });
  });
  it('accepts a legacy file with no version and still sanitizes it', () => {
    const legacy = { app: 'orbit-watch', watchlist: [7, 7, -1], pinned: [1, 2, 3, 4, 5], theme: 'solid' };
    expect(parsePrefs(JSON.stringify(legacy))).toEqual({
      ...legacy, version: 1, watchlist: [7], pinned: [2, 3, 4, 5], coords: null, visibleOnly: false,
    });
  });
  it.each([2, 0, -1, 1.5, null, '1', true, {}, [1]])('rejects explicit version %j', version => {
    expect(parsePrefs(JSON.stringify({ app: 'orbit-watch', version }))).toBeNull();
  });
  it('rejects foreign or broken files and bad coords', () => {
    expect(parsePrefs('{"app":"other"}')).toBeNull();
    expect(parsePrefs('not json')).toBeNull();
    const bad = parsePrefs(JSON.stringify({
      app: 'orbit-watch', watchlist: [25544, -1], pinned: [1, 2, 3, 4, 5],
      coords: { lat: 999, lon: 0 }, visibleOnly: 'yes',
    }));
    expect(bad?.watchlist).toEqual([25544]);
    expect(bad?.pinned).toEqual([2, 3, 4, 5]);
    expect(bad?.coords).toBeNull();
    expect(bad?.visibleOnly).toBe(false);
  });
  it('localizes file, version, and read import errors', () => {
    expect(formatPrefsError('version', 'zh')).toContain('版本无效');
    expect(formatPrefsError('file', 'en')).toContain('not an ORBIT WATCH');
    expect(formatPrefsError('read', 'zh')).toContain('无法读取');
    const langs = ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const;
    for (const reason of ['file', 'version', 'read'] as const) {
      const en = formatPrefsError(reason, 'en');
      expect(formatPrefsError(reason, 'xx')).toBe(en);
      for (const lang of langs) {
        const msg = formatPrefsError(reason, lang);
        expect(msg.trim().length).toBeGreaterThan(0);
        expect(msg).not.toMatch(/  /);
        if (lang !== 'en') expect(msg).not.toBe(en);
        if (lang !== 'zh' && lang !== 'ja') expect(msg).not.toMatch(/\p{Script=Han}/u);
      }
    }
  });
});
