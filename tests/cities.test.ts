import { describe, expect, it } from 'vitest';
import { resolveLocal, suggestCities } from '../src/data/cities';
import { formatInstant } from '../src/ui/format';
import { loadCityIndex } from './helpers';

const index = loadCityIndex();

describe('GeoNames city resolution', () => {
  it('resolves 北京, 上海, and 新加坡 to the published records', () => {
    const beijing = resolveLocal(index, '北京');
    expect(beijing.status).toBe('unique');
    expect(beijing.chosen?.id).toBe(1816670);
    expect(beijing.chosen?.name).toBe('Beijing');
    expect(beijing.chosen?.lat).toBeCloseTo(39.9075, 4);
    expect(beijing.chosen?.lon).toBeCloseTo(116.39723, 4);
    expect(beijing.chosen?.tz).toBe('Asia/Shanghai');
    expect(beijing.chosen?.country).toBe('CN');

    const shanghai = resolveLocal(index, '上海');
    expect(shanghai.chosen?.id).toBe(1796236);
    expect(shanghai.chosen?.lat).toBeCloseTo(31.22222, 4);
    expect(shanghai.chosen?.lon).toBeCloseTo(121.45806, 4);

    const singapore = resolveLocal(index, '新加坡');
    expect(singapore.status).toBe('unique');
    expect(singapore.chosen?.id).toBe(1880252);
    expect(singapore.chosen?.lat).toBeCloseTo(1.28967, 4);
    expect(singapore.chosen?.lon).toBeCloseTo(103.85007, 4);
    expect(singapore.chosen?.tz).toBe('Asia/Singapore');
  });

  it('accepts the English names from the same records', () => {
    expect(resolveLocal(index, 'Beijing').chosen?.id).toBe(1816670);
    expect(resolveLocal(index, 'Singapore').chosen?.id).toBe(1880252);
  });

  it('does not invent a coordinate for an unknown place', () => {
    const miss = resolveLocal(index, 'NotARealPlaceXYZ123');
    expect(miss.status).toBe('none');
    expect(miss.chosen).toBeNull();
  });

  it('formats Beijing local time eight hours ahead of UTC', () => {
    const formatted = formatInstant(Date.parse('2026-12-12T00:00:00Z'), 'Asia/Shanghai');
    expect(formatted.utc.startsWith('2026-12-12 00:00:00')).toBe(true);
    expect(formatted.local?.startsWith('2026-12-12 08:00:00')).toBe(true);
  });

  it('suggests unique matches for exact, prefix, compact, and CJK queries', () => {
    const byPrefix = suggestCities(index, 'beij', 5);
    expect(byPrefix.some((city) => city.id === 1816670)).toBe(true);
    expect(new Set(byPrefix.map((city) => city.id)).size).toBe(byPrefix.length);

    const byCompact = suggestCities(index, 'NewYork', 5);
    expect(byCompact.some((city) => city.name === 'New York City' || city.name === 'New York')).toBe(true);

    const byCjk = suggestCities(index, '新加', 5);
    expect(byCjk[0]?.id).toBe(1880252);

    expect(suggestCities(index, '   ')).toEqual([]);
  });
});
