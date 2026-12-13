import { describe, expect, it } from 'vitest';
import { elementFacts, formatElementBanner } from '../src/data/status';
import { chooseFallback, classifyRegime, filterSatellites } from '../src/data/catalog';
import type { SatEntry } from '../src/types';

function entry(partial: Partial<SatEntry> & Pick<SatEntry, 'noradId' | 'origin' | 'epochMs'>): SatEntry {
  return {
    name: partial.name ?? 'TEST',
    objectId: '2026-001A',
    group: partial.group ?? 'stations',
    omm: partial.omm ?? ({} as SatEntry['omm']),
    fetchedAt: partial.fetchedAt ?? '2026-12-12T16:00:00Z',
    sourceUrl: 'https://celestrak.org/NORAD/elements/gp.php',
    ...partial,
  };
}

describe('element status', () => {
  const now = Date.parse('2026-12-12T16:00:00Z');

  it('labels a bundled snapshot as bundled, not as a live download', () => {
    const facts = elementFacts(
      entry({ noradId: 25544, origin: 'bundled', epochMs: Date.parse('2026-12-12T05:26:46Z'), fetchedAt: '2026-12-12T16:04:00Z' }),
      now,
      { liveError: 'network down', pendingLive: false },
    );
    const banner = formatElementBanner(facts, 'en');
    expect(banner.level).toBe('warn');
    expect(banner.text).toContain('Bundled snapshot');
    expect(banner.text).toContain('Not a live download');
    expect(banner.text).toContain('2026-12-12 05:26:46 UTC');
    expect(banner.text).toContain('network down');
    const zh = formatElementBanner(facts, 'zh');
    expect(zh.text).toContain('不是实时下载');
    expect(zh.text).toContain('2026-12-12 05:26:46 UTC');
  });

  it('labels a fresh live fetch as live', () => {
    const facts = elementFacts(
      entry({ noradId: 25544, origin: 'live', epochMs: Date.parse('2026-12-12T12:00:00Z') }),
      now,
    );
    const banner = formatElementBanner(facts, 'en');
    expect(banner.level).toBe('ok');
    expect(banner.text.startsWith('Live CelesTrak GP')).toBe(true);
  });

  it('refuses pass copy when elements are missing', () => {
    const banner = formatElementBanner(elementFacts(null, now), 'en');
    expect(banner.level).toBe('bad');
    expect(banner.text).toContain('not shown');
  });

  it('warns when the epoch is stale even if the fetch was live', () => {
    const facts = elementFacts(
      entry({ noradId: 25544, origin: 'live', epochMs: now - 80 * 3_600_000 }),
      now,
    );
    expect(facts.stale).toBe(true);
    const banner = formatElementBanner(facts, 'en');
    expect(banner.level).toBe('warn');
    expect(banner.text).toContain('stale');
  });

  it('prefers the fallback with the newer ISS epoch', () => {
    const older = [entry({ noradId: 25544, origin: 'bundled', epochMs: 1_000 })];
    const newer = [entry({ noradId: 25544, origin: 'cached', epochMs: 2_000 })];
    expect(chooseFallback(newer, older).origin).toBe('cached');
    expect(chooseFallback(older, newer).origin).toBe('bundled');
    expect(chooseFallback(null, older).origin).toBe('bundled');
  });

  it('filters by name and NORAD', () => {
    const list = [
      entry({ noradId: 25544, name: 'ISS (ZARYA)', origin: 'live', epochMs: 1, group: 'stations' }),
      entry({ noradId: 20580, name: 'HST', origin: 'live', epochMs: 1, group: 'science' }),
    ];
    expect(filterSatellites(list, 'hst', new Set(['stations', 'science'])).map((item) => item.noradId)).toEqual([20580]);
    expect(filterSatellites(list, '25544', new Set(['stations'])).map((item) => item.noradId)).toEqual([25544]);
    expect(filterSatellites(list, '', new Set(['science'])).map((item) => item.noradId)).toEqual([20580]);
  });
});

describe('orbit range filtering', () => {
  it('filters by mean altitude and inclination', async () => {
    const { loadBundledEntries } = await import('./helpers');
    const entries = loadBundledEntries();
    const enabled = new Set(entries.map((entry) => entry.group));
    const issBand = filterSatellites(entries, '', enabled, { altMinKm: 350, altMaxKm: 500, incMinDeg: 50, incMaxDeg: 53 });
    expect(issBand.some((entry) => entry.noradId === 25544)).toBe(true);
    expect(issBand.some((entry) => entry.noradId === 25994)).toBe(false);
    const polar = filterSatellites(entries, '', enabled, { incMinDeg: 97, incMaxDeg: 99 });
    expect(polar.some((entry) => entry.noradId === 25994)).toBe(true);
    expect(polar.some((entry) => entry.noradId === 25544)).toBe(false);
  });
  it('sorts by norad, altitude, inclination and epoch freshness', async () => {
    const { loadBundledEntries } = await import('./helpers');
    const entries = loadBundledEntries();
    const enabled = new Set(entries.map((entry) => entry.group));
    const byNorad = filterSatellites(entries, '', enabled, {}, 'norad');
    expect(byNorad[0].noradId).toBeLessThan(byNorad[1].noradId);
    const byEpoch = filterSatellites(entries, '', enabled, {}, 'epoch');
    expect(byEpoch[0].epochMs).toBeGreaterThanOrEqual(byEpoch[1].epochMs);
    const byInc = filterSatellites(entries, '', enabled, {}, 'inc');
    expect(Number(byInc[0].omm.INCLINATION)).toBeLessThanOrEqual(Number(byInc[1].omm.INCLINATION));
    const byAlt = filterSatellites(entries, '', enabled, {}, 'alt');
    expect(byAlt.length).toBe(byNorad.length);
    expect(byAlt[0].noradId).not.toBe(byNorad[0].noradId);
  });
  it('classifies orbit regimes and filters by them', async () => {
    expect(classifyRegime(15.5, 0.001)).toBe('leo');
    expect(classifyRegime(2.0, 0.001)).toBe('meo');
    expect(classifyRegime(1.0027, 0.0002)).toBe('geo');
    expect(classifyRegime(2.0, 0.7)).toBe('heo');
    const { loadBundledEntries } = await import('./helpers');
    const entries = loadBundledEntries();
    const enabled = new Set(entries.map((entry) => entry.group));
    const leo = filterSatellites(entries, '', enabled, {}, 'name', 'leo');
    expect(leo.some((entry) => entry.noradId === 25544)).toBe(true);
    const geo = filterSatellites(entries, '', enabled, {}, 'name', 'geo');
    expect(geo.some((entry) => entry.noradId === 25544)).toBe(false);
  });
});
