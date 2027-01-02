import { describe, expect, it } from 'vitest';
import { elementFacts, formatAge, formatElementBanner, headerPill } from '../src/data/status';
import { ensureLanguage, translate, type Lang } from '../src/i18n';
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

  it('localizes status banner, headerPill, and ahead-of-clock age across all 8 locales with en fallback', async () => {
    const langs: Lang[] = ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'];
    await Promise.all(langs.map((l) => ensureLanguage(l)));
    const cached = elementFacts(
      entry({ noradId: 25544, origin: 'cached', epochMs: now - 90 * 3_600_000 }),
      now,
      { liveError: 'HTTP 503', pendingLive: true },
    );
    const bundled = elementFacts(
      entry({ noradId: 25544, origin: 'bundled', epochMs: now + 6 * 3_600_000 }),
      now,
      { pendingLive: false },
    );
    const live = elementFacts(
      entry({ noradId: 25544, origin: 'live', epochMs: now - 2 * 3_600_000 }),
      now,
    );
    const missing = elementFacts(null, now);
    const enAge = formatAge(-6, 'en');
    const enCached = formatElementBanner(cached, 'en').text;
    const enPill = headerPill(cached, 'en', false).text;
    const enMissing = headerPill(missing, 'en', false).text;
    expect(formatAge(-6, 'xx' as Lang)).toBe(enAge);
    expect(formatElementBanner(cached, 'xx' as Lang).text).toBe(enCached);
    expect(headerPill(cached, 'xx' as Lang, false).text).toBe(enPill);
    expect(headerPill(missing, 'xx' as Lang, false).text).toBe(enMissing);
    for (const l of langs) {
      expect(translate(l, 'elStatus').split('|').length, `${l}.elStatus slots`).toBe(16);
      const outputs = [
        formatAge(-6, l),
        formatElementBanner(cached, l).text,
        formatElementBanner(bundled, l).text,
        formatElementBanner(live, l).text,
        formatElementBanner(missing, l).text,
        headerPill(cached, l, false).text,
        headerPill(bundled, l, false).text,
        headerPill(live, l, true).text,
        headerPill(missing, l, false).text,
      ];
      for (const txt of outputs) {
        expect(txt.trim().length).toBeGreaterThan(0);
        expect(txt).not.toContain('。 ');
        expect(txt).not.toMatch(/ {2}/);
        if (l !== 'zh' && l !== 'ja') expect(txt).not.toMatch(/\p{Script=Han}/u);
      }
      if (l !== 'en') {
        expect(outputs[0]).not.toBe(enAge);
        expect(outputs[1]).not.toBe(enCached);
        expect(outputs[5]).not.toBe(enPill);
        expect(outputs[8]).not.toBe(enMissing);
      }
    }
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
