import { describe, expect, it } from 'vitest';
import { binDensity } from '../src/orbit/density';
import { formatDensityUnit } from '../src/ui/density-view';

describe('satellite density bins', () => {
  it('counts positions that share a cell and drops empty or invalid ones', () => {
    const cells = binDensity(
      [
        { lat: 12, lon: 10 },
        { lat: 19, lon: 15 },
        { lat: -5, lon: 190 },
        { lat: Number.NaN, lon: 0 },
      ],
      10,
      10,
    );
    const tropic = cells.find((cell) => cell.lat0 === 10 && cell.lon0 === 10);
    expect(tropic?.count).toBe(2);
    const wrapped = cells.find((cell) => cell.lon0 === -170);
    expect(wrapped?.count).toBe(1);
    expect(cells.reduce((sum, cell) => sum + cell.count, 0)).toBe(3);
  });

  it('formats the density legend unit across all 8 locales without Han residue or double spaces', () => {
    const en = formatDensityUnit(10, 15, 'en');
    expect(en).toBe('satellites per 10°×15° cell');
    expect(formatDensityUnit(10, 15, 'xx')).toBe(en);
    for (const lang of ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const) {
      const label = formatDensityUnit(10, 15, lang);
      expect(label).toContain('10°×15°');
      expect(label).not.toMatch(/  /);
      if (lang !== 'en') expect(label).not.toBe(en);
      if (lang !== 'zh' && lang !== 'ja') expect(label).not.toMatch(/\p{Script=Han}/u);
    }
  });
});
