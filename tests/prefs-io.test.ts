import { describe, expect, it } from 'vitest';
import { parsePrefs, serializePrefs } from '../src/ui/prefs-io';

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
});
