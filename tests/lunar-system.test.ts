import { describe, expect, it } from 'vitest';
import { EARTH_RADIUS_KM, type SceneVec } from '../src/orbit/geo';
import { ensureLanguage, LANGS } from '../src/i18n';
import type { Lang } from '../src/i18n';
import {
  formatApolloLocationCopy,
  formatApolloSiteLabel,
  formatLunarNoteCopy,
  formatLunarReadoutCopy,
  getLunarCopy,
  lunarFrameRotation,
  lunarOrbitAt,
  lunarPhaseIndex,
  lunarSystemAt,
} from '../src/orbit/lunar-system';

const length = (v: SceneVec) => Math.hypot(v.x, v.y, v.z);
const dot = (a: SceneVec, b: SceneVec) => a.x * b.x + a.y * b.y + a.z * b.z;
const radiansToDegrees = 180 / Math.PI;
const date = new Date('2024-04-08T18:21:00Z');

describe('Earth–Moon ephemeris', () => {
  // JPL Horizons, Moon (301) seen from Earth's center (500@399), quantities
  // 2, 14, 20 at 2024-04-08 18:21 UTC; angles in degrees, range in km.
  // https://ssd.jpl.nasa.gov/api/horizons.api?format=json&COMMAND=%27301%27&CENTER=%27500%40399%27&EPHEM_TYPE=%27OBSERVER%27&START_TIME=%272024-04-08+18%3A21%27&STOP_TIME=%272024-04-08+18%3A22%27&STEP_SIZE=%271+m%27&QUANTITIES=%272%2C14%2C20%27&ANG_FORMAT=%27DEG%27&CSV_FORMAT=%27YES%27&RANGE_UNITS=%27KM%27
  it('matches JPL range and apparent equatorial direction within visualization tolerances', () => {
    const { moon, moonDistanceKm, sunDirection } = lunarSystemAt(date);
    expect(Math.abs(moonDistanceKm - 359_807.94570)).toBeLessThan(50);
    expect(length(moon) * EARTH_RADIUS_KM).toBeCloseTo(moonDistanceKm, 6);
    expect(length(sunDirection)).toBeCloseTo(1, 10);
    const ra = (Math.atan2(-moon.z, moon.x) + lunarFrameRotation(date)) * radiansToDegrees;
    const dec = Math.asin(moon.y / length(moon)) * radiansToDegrees;
    expect(Math.abs(ra - 17.77376)).toBeLessThan(0.05);
    expect(Math.abs(dec - 7.91645)).toBeLessThan(0.05);
    // Over the western hemisphere during the April 2024 solar eclipse.
    expect(moon.z).toBeGreaterThan(0);
    expect(dot(moon, sunDirection) / length(moon)).toBeGreaterThan(0.999);
  });

  it('resolves lunar libration instead of locking the center of the near side to Earth', () => {
    const { moon, moonNorth: n, moonPrime: p } = lunarSystemAt(date);
    const east = { x: n.y * p.z - n.z * p.y, y: n.z * p.x - n.x * p.z, z: n.x * p.y - n.y * p.x };
    const subEarthLon = Math.atan2(-dot(moon, east), -dot(moon, p)) * radiansToDegrees;
    const subEarthLat = Math.asin(-dot(moon, n) / length(moon)) * radiansToDegrees;
    expect(length(n)).toBeCloseTo(1, 10);
    expect(length(p)).toBeCloseTo(1, 10);
    expect(dot(n, p)).toBeCloseTo(0, 10);
    expect(Math.abs(subEarthLon - 1.977399)).toBeLessThan(0.1);
    expect(Math.abs(subEarthLat - (-0.463852))).toBeLessThan(0.1);
  });

  // NASA GSFC UT phase table: https://eclipse.gsfc.nasa.gov/phase/phases2001.html
  it.each([
    ['2024-04-08T18:21:00Z', 0, 0],
    ['2024-04-15T19:13:00Z', 90, 0.5],
    ['2024-04-23T23:49:00Z', 180, 1],
    ['2024-05-01T11:27:00Z', 270, 0.5],
  ] as const)('reproduces phase and illumination at %s', (when, phase, lit) => {
    const state = lunarSystemAt(new Date(when));
    const separation = Math.abs(state.elongationDeg - phase);
    expect(Math.min(separation, 360 - separation)).toBeLessThan(0.05);
    expect(Math.abs(state.illumination - lit)).toBeLessThan(0.01);
  });

  it('uses the previous conjunction even when simulation time jumps backward', () => {
    const after = new Date('2024-04-09T18:21:00Z');
    expect(lunarSystemAt(after).ageDays).toBeCloseTo(1, 2);
    expect(lunarSystemAt(new Date('2024-04-08T17:21:00Z')).ageDays).toBeGreaterThan(29);
    expect(lunarSystemAt(after).ageDays).toBeCloseTo(1, 2);
  });

  it('shows a lunar orbit in one frozen frame, not a winding Earth-fixed ground track', () => {
    const orbit = lunarOrbitAt(date);
    expect(orbit).toHaveLength(129);
    expect(orbit[64]).toEqual(lunarSystemAt(date).moon);
    const radii = orbit.map((p) => length(p) * EARTH_RADIUS_KM);
    expect(Math.min(...radii)).toBeGreaterThan(350_000);
    expect(Math.max(...radii)).toBeLessThan(415_000);
    expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(20_000);
    const swept = orbit.slice(1).reduce((total, point, i) =>
      total + Math.acos(dot(point, orbit[i]) / (length(point) * length(orbit[i]))), 0);
    expect(swept).toBeGreaterThan(6);
    expect(swept).toBeLessThan(6.6);
  });

  it('rejects unusable dates and bad orbit sample counts', () => {
    expect(() => lunarSystemAt(new Date(NaN))).toThrow(RangeError);
    expect(() => lunarOrbitAt(date, 0)).toThrow(RangeError);
  });

  it('formats lunar UI copy across all 8 locales with no leaks, double spaces, or Chinese residue', async () => {
    await Promise.all(LANGS.map((code) => ensureLanguage(code)));
    const sample = { elongationDeg: 180, moonDistanceKm: 384400.4, illumination: 0.996 };
    const han = /[\u4e00-\u9fff]/;
    expect(lunarPhaseIndex(0)).toBe(0);
    expect(lunarPhaseIndex(180)).toBe(4);
    expect(lunarPhaseIndex(359)).toBe(0);
    expect(lunarPhaseIndex(-90)).toBe(6);
    const unknown = 'xx' as unknown as Lang;
    expect(getLunarCopy(unknown)).toEqual(getLunarCopy('en'));
    expect(formatApolloLocationCopy(undefined, unknown)).toBe(formatApolloLocationCopy(undefined, 'en'));
    expect(formatLunarNoteCopy('pair', false, unknown)).toBe(formatLunarNoteCopy('pair', false, 'en'));
    expect(formatLunarReadoutCopy(sample, unknown)).toEqual(formatLunarReadoutCopy(sample, 'en'));
    for (const lang of LANGS) {
      const copy = getLunarCopy(lang);
      expect(copy.phases).toHaveLength(8);
      const texts = [
        copy.systemTitle, copy.sites, copy.back, copy.source, copy.exit,
        copy.pair, copy.orbit, copy.moon, copy.earlier, copy.later,
        formatApolloSiteLabel(11, lang),
        formatApolloLocationCopy(undefined, lang),
        formatApolloLocationCopy([11, 0.67416, 23.47314], lang),
        formatLunarNoteCopy('pair', false, lang),
        formatLunarNoteCopy('moon', false, lang),
        formatLunarReadoutCopy(sample, lang).readout,
        formatLunarReadoutCopy(sample, lang).compact,
      ];
      for (const value of texts) {
        expect(value.trim().length, `${lang} non-empty`).toBeGreaterThan(0);
        expect(value, `${lang} double space`).not.toMatch(/ {2}/);
        expect(value, `${lang} leak`).not.toMatch(/undefined|NaN|\[object |\{[a-z]+\}/);
        if (lang !== 'zh' && lang !== 'ja') {
          expect(value, `${lang} unexpected Han`).not.toMatch(han);
        }
      }
      if (lang !== 'en') {
        expect(copy.systemTitle, `${lang}.systemTitle`).not.toBe(getLunarCopy('en').systemTitle);
        expect(copy.pair, `${lang}.pair`).not.toBe(getLunarCopy('en').pair);
        expect(copy.moon, `${lang}.moon`).not.toBe(getLunarCopy('en').moon);
        expect(copy.earlier, `${lang}.earlier`).not.toBe(getLunarCopy('en').earlier);
        expect(copy.later, `${lang}.later`).not.toBe(getLunarCopy('en').later);
        expect(copy.source, `${lang}.source`).not.toBe(getLunarCopy('en').source);
        if (lang !== 'fr') expect(copy.exit, `${lang}.exit`).not.toBe(getLunarCopy('en').exit);
      }
    }
    expect(formatLunarNoteCopy('pair', false, 'zh')).toContain('。切换至「月球近景」');
    expect(formatLunarNoteCopy('pair', false, 'zh')).not.toContain('。 切换至');
    expect(formatLunarNoteCopy('moon', false, 'zh')).not.toContain('阿波罗着陆点');
    expect(formatLunarNoteCopy('pair', true, 'en')).not.toContain('Apollo sites');
    expect(formatApolloLocationCopy([12, -3.0128, -23.4219], 'en')).toBe('Apollo 12 · 3.0128°S 23.4219°W');
    expect(formatApolloLocationCopy([11, 0.67416, 23.47314], 'zh')).toBe('阿波罗11 · 0.67416°N 23.47314°E');
    expect(formatLunarReadoutCopy(sample, 'zh').readout).toContain('满月');
  });
});
