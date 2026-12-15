import { describe, expect, it } from 'vitest';
import { SOLAR_BODIES } from '../src/orbit/solar-system';
import { formatSolarHash, formatUrlState, parseUrlState } from '../src/ui/url-state';

describe('url state', () => {
  it('round-trips satellite and time', () => {
    expect(parseUrlState(formatUrlState(25994, 1_765_000_000_000))).toEqual({
      satId: 25994,
      timeMs: 1_765_000_000_000,
    });
  });

  it('ignores missing or invalid values', () => {
    expect(parseUrlState('')).toEqual({ satId: null, timeMs: null });
    expect(parseUrlState('#sat=abc&t=-5')).toEqual({ satId: null, timeMs: null });
    expect(parseUrlState('#sat=25544')).toEqual({ satId: 25544, timeMs: null });
  });

  it('round-trips every close-up with millisecond precision', () => {
    const utc = '2028-02-29T23:59:59.087Z';
    for (const solarBody of SOLAR_BODIES) {
      const hash = `#solar=${solarBody.id}&utc=${utc}`;
      expect(formatSolarHash(solarBody.id, Date.parse(utc))).toBe(hash);
      expect(parseUrlState(hash)).toEqual({ satId: null, timeMs: Date.parse(utc), solarBody });
    }
  });

  it('rejects the entire solar link on invalid, duplicate or mixed parameters', () => {
    const valid = '#solar=mars&utc=2026-03-01T12:34:56.789Z';
    for (const hash of [
      valid.replace('mars', 'moon'), valid.replace('mars', 'constructor'), '#solar=mars',
      valid.replace('03-01', '02-30'), valid.slice(0, -1), valid.replace('2026', '9999'),
      valid + '&solar=sun', valid + '&utc=0', valid + '&sat=25994&t=123', valid + '&cam=1',
    ]) expect(parseUrlState(hash)).toEqual({ satId: null, timeMs: null });
    for (const ms of [NaN, Infinity, Date.UTC(1957, 0, 1) - 1, Date.UTC(2101, 0, 1)]) {
      expect(formatSolarHash('earth', ms)).toBeNull();
    }
  });
});
