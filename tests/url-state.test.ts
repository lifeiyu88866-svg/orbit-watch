import { describe, expect, it } from 'vitest';
import { SOLAR_BODIES } from '../src/orbit/solar-system';
import { formatSolarHash, formatUrlState, isLocalViewHost, parseSolarUtc, parseUrlState, SOLAR_IDS } from '../src/ui/url-state';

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

  it('interprets atlas fields as UTC at both limits, the epoch and leap day', () => {
    expect(parseSolarUtc('1957-01-01', '00:00')).toBe(Date.UTC(1957, 0, 1));
    expect(parseSolarUtc('1970-01-01', '00:00:00')).toBe(0);
    expect(parseSolarUtc('2028-02-29', '23:59:57')).toBe(Date.UTC(2028, 1, 29, 23, 59, 57));
    expect(parseSolarUtc('2100-12-31', '23:59:59')).toBe(Date.UTC(2100, 11, 31, 23, 59, 59));
  });

  it('rejects empty, impossible, out-of-range or zone-bearing atlas fields', () => {
    for (const date of ['', '1956-12-31', '2101-01-01', '2100-02-29', '2028-02-30', '2028-13-01']) {
      expect(parseSolarUtc(date, '12:00')).toBeNull();
    }
    for (const time of ['', '24:00', '12:60', '12:00:60', '12:00Z', '12:00+08:00']) {
      expect(parseSolarUtc('2028-02-29', time)).toBeNull();
    }
  });

  it('identifies device-only hosts without assuming other hosts are public', () => {
    for (const host of ['LOCALHOST.', 'app.localhost', '127.0.0.1:41739', '127.1', '127.255.0.8',
      '[::1]', '[0:0:0:0:0:0:0:1]', '[::ffff:127.0.0.1]', '0.0.0.0', '[::]']) {
      expect(isLocalViewHost(new URL(`http://${host}/`).hostname), host).toBe(true);
    }
    for (const host of ['localhost.example', 'notlocalhost', '127.0.0.1.example', '192.168.1.2',
      '127.example', '[::ffff:192.0.2.1]', '[2001:db8::1]']) {
      expect(isLocalViewHost(new URL(`https://${host}/`).hostname), host).toBe(false);
    }
  });

  it('round-trips every close-up with millisecond precision', () => {
    const utc = '2028-02-29T23:59:59.087Z';
    expect(SOLAR_IDS).toEqual(SOLAR_BODIES.map((b) => b.id));
    for (const solarBody of SOLAR_BODIES) {
      const hash = `#solar=${solarBody.id}&utc=${utc}`;
      expect(formatSolarHash(solarBody.id, Date.parse(utc))).toBe(hash);
      expect(parseUrlState(hash)).toEqual({ satId: null, timeMs: Date.parse(utc), solarBody: solarBody.id });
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
