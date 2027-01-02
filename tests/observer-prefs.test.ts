import { describe, expect, it } from 'vitest';
import {
  PREFS_KEY,
  invalidCoordKeys,
  isValidCoords,
  parseStoredPrefs,
  serializePrefs,
} from '../src/ui/observer-prefs';

const sanitizeIds = (input: unknown): number[] =>
  Array.isArray(input) ? input.filter((v): v is number => typeof v === 'number' && v > 0) : [];

describe('observer-prefs', () => {
  it('validates coordinate ranges and finite values', () => {
    expect(isValidCoords(0, 0)).toBe(true);
    expect(isValidCoords(90, -180)).toBe(true);
    expect(isValidCoords(-90.1, 0)).toBe(false);
    expect(isValidCoords(0, 181)).toBe(false);
    expect(isValidCoords(Number.NaN, 10)).toBe(false);
    expect(isValidCoords('10', 20)).toBe(false);
  });

  it('safely parses corrupted, partial, and oversized stored prefs', () => {
    expect(PREFS_KEY).toBe('orbit-watch-prefs');
    expect(parseStoredPrefs(null, sanitizeIds)).toEqual({
      coords: null,
      visibleOnly: false,
      pinned: [],
      watchlist: [],
      theme: 'glass',
    });
    expect(parseStoredPrefs('{not-json', sanitizeIds).theme).toBe('glass');

    const parsed = parseStoredPrefs(JSON.stringify({
      coords: { lat: 39.9, lon: 116.4, heightM: Number.POSITIVE_INFINITY },
      visibleOnly: true,
      pinned: [1, -2, 3.5, 4, 5, 6, 7, 8],
      watchlist: [25544, -1],
      theme: 'solid',
    }), sanitizeIds);

    expect(parsed).toEqual({
      coords: { lat: 39.9, lon: 116.4, heightM: 0 },
      visibleOnly: true,
      pinned: [5, 6, 7, 8],
      watchlist: [25544],
      theme: 'solid',
    });

    const roundTrip = parseStoredPrefs(serializePrefs(parsed), sanitizeIds);
    expect(roundTrip).toEqual(parsed);
  });

  it('drops invalid stored coordinates while keeping other prefs', () => {
    const parsed = parseStoredPrefs(JSON.stringify({
      coords: { lat: 120, lon: 0 },
      visibleOnly: 1,
      theme: 'unknown',
    }), sanitizeIds);
    expect(parsed.coords).toBeNull();
    expect(parsed.visibleOnly).toBe(false);
    expect(parsed.theme).toBe('glass');
  });

  it('reports invalid latitude and longitude field keys', () => {
    expect(invalidCoordKeys([
      { key: 'invalidLat', rawValue: '31.23', valueAsNumber: 31.23, outOfRange: false },
      { key: 'invalidLon', rawValue: '121.47', valueAsNumber: 121.47, outOfRange: false },
    ])).toEqual([]);

    expect(invalidCoordKeys([
      { key: 'invalidLat', rawValue: '  ', valueAsNumber: Number.NaN, outOfRange: false },
      { key: 'invalidLon', rawValue: '200', valueAsNumber: 200, outOfRange: true },
    ])).toEqual(['invalidLat', 'invalidLon']);
  });
});
