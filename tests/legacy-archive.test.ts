import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { compareLegacySets, formatLegacyArchiveReport, legacyEntry, loadLegacyArchive, parseLegacyTle, summarizeLegacySets, tleEpochMs, yearlyFirstSets, downsampleSets } from '../src/orbit/legacy';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const text = readFileSync(resolve(root, 'public/data/legacy/zarya.txt'), 'utf8');

describe('CelesTrak legacy ISS archive', () => {
  it('parses the real archived element sets and their epochs', () => {
    const sets = parseLegacyTle(text);
    expect(sets.length).toBe(10214);
    expect(sets.every((item) => item.noradId === 25544)).toBe(true);
    const first = sets[0];
    const last = sets[sets.length - 1];
    expect(new Date(first.epochMs).toISOString().slice(0, 10)).toBe('1998-11-20');
    expect(new Date(last.epochMs).toISOString().slice(0, 10)).toBe('2004-12-31');
    expect(first.inclinationDeg).toBeCloseTo(51.5908, 4);
    expect(last.inclinationDeg).toBeCloseTo(51.6395, 4);
    expect(first.meanMotion).toBeGreaterThan(last.meanMotion);
    expect(tleEpochMs(first.line1)).toBe(first.epochMs);
  });

  it('compares two real historical sets at the later epoch', () => {
    const sets = parseLegacyTle(text);
    const compared = compareLegacySets(sets[0], sets[sets.length - 1]);
    expect(compared.older.epochMs).toBeLessThan(compared.newer.epochMs);
    expect(compared.dMeanMotion).toBeLessThan(0);
    expect(compared.separationKm).not.toBeNull();
    // ECI Euclidean distance between the two SGP4 positions at the 2004 epoch.
    // A spherical-Earth conversion of lat/lon/alt would give 3547.0 km instead.
    expect(compared.separationKm!).toBeCloseTo(3553.1, 1);
    expect(compared.comparedAtMs).toBe(sets[sets.length - 1].epochMs);
  });

  it('summarizes ranges across the whole archive', () => {
    const summary = summarizeLegacySets(parseLegacyTle(text));
    expect(summary?.count).toBe(10214);
    expect(summary?.inclinationDeg.min).toBeCloseTo(51.5496, 4);
    expect(summary?.inclinationDeg.max).toBeCloseTo(51.6443, 4);
    expect(summary?.meanMotion.min).toBeCloseTo(15.55693499, 8);
    expect(summary?.meanMotion.max).toBeCloseTo(16.05621877, 8);
    expect(summarizeLegacySets([])).toBeNull();
  });

  it('picks the first set of each year', () => {
    const yearly = yearlyFirstSets(parseLegacyTle(text));
    expect(yearly.map((row) => row.year)).toEqual([1998, 1999, 2000, 2001, 2002, 2003, 2004]);
    expect(yearly[0].set.inclinationDeg).toBeCloseTo(51.5908, 4);
    for (const row of yearly) {
      expect(new Date(row.set.epochMs).getUTCFullYear()).toBe(row.year);
    }
  });

  it('does not invent a history when the catalog number has no legacy archive', async () => {
    expect(legacyEntry(999999001)).toBeNull();
    const load = await loadLegacyArchive(999999001, (async () => {
      throw new Error('should not fetch');
    }) as typeof fetch);
    expect(load.available).toBe(false);
    expect(load.sets).toHaveLength(0);
    expect(load.note).toMatch(/No public CelesTrak legacy archive/);
    expect(load.note).toMatch(/No historical comparison is shown/);
    expect(load.note).not.toMatch(/same element set/);
  });

  it('unzips the archive directly when no local server exists (Android)', async () => {
    const { zipSync, strToU8 } = await import('fflate');
    const zipped = zipSync({ 'zarya.txt': strToU8(text) });
    const load = await loadLegacyArchive(25544, (async (url: string) => {
      if (String(url).includes('/api/legacy/')) return new Response('no', { status: 404 });
      return new Response(zipped, { status: 200 });
    }) as typeof fetch);
    expect(load.origin).toBe('live');
    expect(load.sets).toHaveLength(10214);
  });

  it('uses the bundled ISS file when the live archive cannot be fetched', async () => {
    const load = await loadLegacyArchive(25544, (async (url: string) => {
      if (String(url).includes('/api/legacy/')) return new Response('no', { status: 502 });
      return new Response(text, { status: 200 });
    }) as typeof fetch);
    expect(load.origin).toBe('bundled');
    expect(load.sets).toHaveLength(10214);
    expect(load.url).toBe('https://celestrak.org/NORAD/archives/legacy/zarya.zip');
    expect(load.note).toMatch(/bundled copy/);
    expect(load.note).toMatch(/2004/);
  });
});

  describe('downsampleSets', () => {
    it('keeps first, last, and the requested count', () => {
      const sets = parseLegacyTle(text);
      const sampled = downsampleSets(sets, 400);
      expect(sampled).toHaveLength(400);
      expect(sampled[0]).toBe(sets[0]);
      expect(sampled[sampled.length - 1]).toBe(sets[sets.length - 1]);
    for (let i = 1; i < sampled.length; i += 1) {
      expect(sampled[i].epochMs).toBeGreaterThanOrEqual(sampled[i - 1].epochMs);
    }
    expect(downsampleSets(sets.slice(0, 3), 400)).toHaveLength(3);
  });
});

describe('formatLegacyArchiveReport', () => {
  it('formats bilingual summary text for archived element sets', () => {
    const ordered = parseLegacyTle(text).slice(0, 5);
    const load = {
      noradId: 25544,
      available: true,
      origin: 'bundled' as const,
      source: 'CelesTrak legacy TLE archive',
      url: 'https://celestrak.org/NORAD/archives/legacy/zarya.zip',
      name: 'ISS (ZARYA)',
      sets: ordered,
      error: null,
      note: 'Bundled note',
    };
    const base = {
      load,
      ordered,
      currentOrigin: 'live',
      currentEpochMs: Date.UTC(2026, 0, 1, 0, 0, 0),
      currentInclinationDeg: 51.64,
      formatUtc: (ms: number) => new Date(ms).toISOString(),
      formatNumber: (value: number, digits: number) => value.toFixed(digits),
    };
    const en = formatLegacyArchiveReport({ ...base, lang: 'en' });
    expect(en).toContain('5 element sets.');
    expect(en).toContain('Archive-wide ranges over 5 sets');
    expect(en).toContain('Current live set epoch 2026-01-01T00:00:00.000Z');

    const zh = formatLegacyArchiveReport({ ...base, lang: 'zh' });
    expect(zh).toContain('共 5 套根数。');
    expect(zh).toContain('全档案 5 套范围');
    expect(zh).toContain('当前 live 根数历元 2026-01-01T00:00:00.000Z');
  });
});
