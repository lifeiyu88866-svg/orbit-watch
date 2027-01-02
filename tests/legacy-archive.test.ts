import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  compareLegacySets,
  ensureLegacyLanguage,
  formatLegacyArchiveReport,
  isLegacyLanguageLoaded,
  legacyEntry,
  loadLegacyArchive,
  parseLegacyTle,
  summarizeLegacySets,
  tleEpochMs,
  yearlyFirstSets,
  downsampleSets,
  type LegacyLocale,
} from '../src/orbit/legacy';
import { legacyTextCached, MAX_LEGACY_ZIP_BYTES, readResponseBytesLimited } from '../server/legacy.mjs';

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

  it('localizes all 11 report blocks across all 8 locales with en fallback', async () => {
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
    const enLines = formatLegacyArchiveReport({ ...base, lang: 'en' }).split('\n');
    expect(formatLegacyArchiveReport({ ...base, lang: 'xx' }).split('\n')).toEqual(enLines);
    expect(formatLegacyArchiveReport({ ...base, lang: '__proto__' }).split('\n')).toEqual(enLines);
    expect(isLegacyLanguageLoaded('en')).toBe(true);
    expect(isLegacyLanguageLoaded('zh')).toBe(true);
    expect(isLegacyLanguageLoaded('ja')).toBe(false);
    // Unloaded non-core locale falls back cleanly to en.
    expect(formatLegacyArchiveReport({ ...base, lang: 'ja' }).split('\n')).toEqual(enLines);

    for (const lang of ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const) {
      expect(await ensureLegacyLanguage(lang)).toBe(true);
      expect(isLegacyLanguageLoaded(lang)).toBe(true);
      const report = formatLegacyArchiveReport({ ...base, lang });
      const localized = report.split('\n').slice(2);
      expect(localized.length).toBeGreaterThanOrEqual(11);
      for (const line of localized) {
        expect(line.trim().length).toBeGreaterThan(0);
        expect(line).not.toMatch(/  /);
        if (lang !== 'zh' && lang !== 'ja') expect(line).not.toMatch(/\p{Script=Han}/u);
      }
      if (lang !== 'en') {
        // Skip yearly numeric line (same across locales) and compare localized lines
        expect(localized[0]).not.toBe(enLines[2]);
        expect(localized[1]).not.toBe(enLines[3]);
        expect(localized[2]).not.toBe(enLines[4]);
        expect(localized[7]).not.toBe(enLines[9]);
        expect(localized[8]).not.toBe(enLines[10]);
        expect(localized.at(-1)).not.toBe(enLines.at(-1));
      }
    }
  });

  it('deduplicates concurrent legacy locale loads and gates retries after failure', async () => {
    const { vi } = await import('vitest');
    vi.resetModules();
    const mod = await import('../src/orbit/legacy');
    expect(await mod.ensureLegacyLanguage('en')).toBe(true);
    expect(await mod.ensureLegacyLanguage('zh')).toBe(true);
    expect(await mod.ensureLegacyLanguage('xx')).toBe(false);

    let failCalls = 0;
    const failing = async () => {
      failCalls += 1;
      throw new Error('offline');
    };
    expect(await mod.ensureLegacyLanguage('ru', { loader: failing })).toBe(false);
    expect(failCalls).toBe(1);
    expect(mod.legacyLanguageFailed('ru')).toBe(true);
    expect(mod.isLegacyLanguageLoaded('ru')).toBe(false);

    // Non-retry follow-up is gated (no retry storm).
    expect(await mod.ensureLegacyLanguage('ru', { loader: failing })).toBe(false);
    expect(failCalls).toBe(1);

    // Explicit retry deduplicates concurrent calls to a single fetch.
    let okCalls = 0;
    let release!: (v: { default: LegacyLocale }) => void;
    const delayed = () => {
      okCalls += 1;
      return new Promise<{ default: LegacyLocale }>((resolve) => { release = resolve; });
    };
    const p1 = mod.ensureLegacyLanguage('ru', { retry: true, loader: delayed });
    const p2 = mod.ensureLegacyLanguage('ru', { retry: true, loader: delayed });
    expect(okCalls).toBe(1);
    const ruPack = (await import('../src/orbit/legacy-locales/ru')).default;
    release({ default: ruPack });
    expect(await Promise.all([p1, p2])).toEqual([true, true]);
    expect(mod.legacyLanguageFailed('ru')).toBe(false);
    expect(mod.isLegacyLanguageLoaded('ru')).toBe(true);
    vi.resetModules();
  });

  it('notifies onState on standalone syncLegacyLanguage failure and recovers on retry', async () => {
    const { vi } = await import('vitest');
    vi.resetModules();
    const mod = await import('../src/orbit/legacy');
    let readyCalls = 0;
    let stateCalls = 0;
    const observedFailed: boolean[] = [];
    const onReady = () => { readyCalls += 1; };
    const onState = () => {
      stateCalls += 1;
      observedFailed.push(mod.legacyLanguageFailed('ja'));
    };

    let shouldFail = true;
    let loaderCalls = 0;
    vi.doMock('../src/orbit/legacy-locales/ja', async () => {
      loaderCalls += 1;
      if (shouldFail) throw new Error('legacy ja offline');
      return vi.importActual('../src/orbit/legacy-locales/ja');
    });

    try {
      mod.syncLegacyLanguage('ja', false, onReady, onState);
      await new Promise((r) => setTimeout(r, 15));
      expect(loaderCalls).toBe(1);
      expect(readyCalls).toBe(0);
      expect(stateCalls).toBe(1);
      expect(observedFailed).toEqual([true]);

      // Non-retry sync skips network (no retry storm).
      mod.syncLegacyLanguage('ja', false, onReady, onState);
      await new Promise((r) => setTimeout(r, 15));
      expect(loaderCalls).toBe(1);
      expect(readyCalls).toBe(0);

      // Explicit retry loads pack, invokes onReady + onState, and clears failed state.
      shouldFail = false;
      mod.syncLegacyLanguage('ja', true, onReady, onState);
      await new Promise((r) => setTimeout(r, 15));
      expect(readyCalls).toBe(1);
      expect(stateCalls).toBe(2);
      expect(observedFailed).toEqual([true, false]);
      expect(mod.legacyLanguageFailed('ja')).toBe(false);
      expect(mod.isLegacyLanguageLoaded('ja')).toBe(true);
    } finally {
      vi.doUnmock('../src/orbit/legacy-locales/ja');
      vi.resetModules();
    }
  });
});

describe('server legacy download byte limit', () => {
  it('accepts responses within the limit and rejects oversized Content-Length or streamed bodies', async () => {
    expect(MAX_LEGACY_ZIP_BYTES).toBe(16 * 1024 * 1024);

    const exact = new Response(new Uint8Array([1, 2, 3, 4]), { headers: { 'content-length': '4' } });
    expect([...await readResponseBytesLimited(exact, 4)]).toEqual([1, 2, 3, 4]);

    let headerCancelled = false;
    const fakeHeaderOversize = {
      headers: new Headers({ 'content-length': '10' }),
      body: { cancel: async () => { headerCancelled = true; }, getReader: () => { throw new Error('should not read'); } },
    } as unknown as Response;
    await expect(readResponseBytesLimited(fakeHeaderOversize, 8)).rejects.toThrow('8 byte limit');
    expect(headerCancelled).toBe(true);

    let streamCancelled = false;
    let reads = 0;
    const chunks = [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5, 6])];
    const fakeSpoofedStream = {
      headers: new Headers({ 'content-length': '3' }),
      body: {
        getReader: () => ({
          read: async () => (reads < chunks.length ? { done: false, value: chunks[reads++] } : { done: true, value: undefined }),
          cancel: async () => { streamCancelled = true; },
          releaseLock: () => {},
        }),
      },
    } as unknown as Response;
    await expect(readResponseBytesLimited(fakeSpoofedStream, 5)).rejects.toThrow('5 byte limit');
    expect(streamCancelled).toBe(true);

    const noStream = {
      headers: new Headers(),
      body: null,
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    } as unknown as Response;
    await expect(readResponseBytesLimited(noStream, 2)).rejects.toThrow('2 byte limit');
    expect([...await readResponseBytesLimited(noStream, 3)]).toEqual([1, 2, 3]);
  });

  it('caches hits, deduplicates concurrent fetches, and avoids caching HTTP errors or oversized bodies', async () => {
    const { vi } = await import('vitest');
    const { zipSync, strToU8 } = await import('fflate');
    const zipped = zipSync({ 'sample.txt': strToU8('LINE1\nLINE2\n') });
    const origFetch = globalThis.fetch;
    try {
      // Invalid slug rejected without fetching
      const invalidSpy = vi.fn(async () => { throw new Error('should not fetch'); });
      globalThis.fetch = invalidSpy as unknown as typeof fetch;
      await expect(legacyTextCached('INVALID/SLUG')).rejects.toThrow('invalid archive name');
      expect(invalidSpy).not.toHaveBeenCalled();

      // Non-2xx throws and does not pollute cache; subsequent retry succeeds and caches
      let httpCalls = 0;
      globalThis.fetch = vi.fn(async () => {
        httpCalls += 1;
        if (httpCalls === 1) return new Response('nope', { status: 503 });
        return new Response(zipped, { status: 200 });
      }) as unknown as typeof fetch;
      await expect(legacyTextCached('r58-http-err')).rejects.toThrow('HTTP 503');
      const firstOk = await legacyTextCached('r58-http-err');
      const secondOk = await legacyTextCached('r58-http-err');
      expect(firstOk).toEqual({ text: 'LINE1\nLINE2\n', cached: false });
      expect(secondOk).toEqual({ text: 'LINE1\nLINE2\n', cached: true });
      expect(httpCalls).toBe(2);

      // Concurrent in-flight requests share one fetch
      let dedupCalls = 0;
      globalThis.fetch = vi.fn(async () => {
        dedupCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        return new Response(zipped, { status: 200 });
      }) as unknown as typeof fetch;
      const [a, b] = await Promise.all([legacyTextCached('r58-dedup'), legacyTextCached('r58-dedup')]);
      expect(dedupCalls).toBe(1);
      expect(a).toEqual({ text: 'LINE1\nLINE2\n', cached: false });
      expect(b).toEqual({ text: 'LINE1\nLINE2\n', cached: true });

      // Oversized Content-Length cancels body and does not poison cache
      let hdrCancelled = false;
      let hdrCalls = 0;
      globalThis.fetch = vi.fn(async () => {
        hdrCalls += 1;
        if (hdrCalls === 1) {
          return {
            ok: true,
            status: 200,
            headers: new Headers({ 'content-length': String(MAX_LEGACY_ZIP_BYTES + 1) }),
            body: { cancel: async () => { hdrCancelled = true; }, getReader: () => { throw new Error('must not read'); } },
          } as unknown as Response;
        }
        return new Response(zipped, { status: 200 });
      }) as unknown as typeof fetch;
      await expect(legacyTextCached('r58-hdr-cap')).rejects.toThrow(`${MAX_LEGACY_ZIP_BYTES} byte limit`);
      expect(hdrCancelled).toBe(true);
      expect(await legacyTextCached('r58-hdr-cap')).toEqual({ text: 'LINE1\nLINE2\n', cached: false });
      expect(hdrCalls).toBe(2);

      // Spoofed Content-Length with chunked overflow cancels reader and does not poison cache
      let chunkCancelled = false;
      let chunkCalls = 0;
      const halfPlus = new Uint8Array(MAX_LEGACY_ZIP_BYTES / 2 + 1);
      globalThis.fetch = vi.fn(async () => {
        chunkCalls += 1;
        if (chunkCalls === 1) {
          let idx = 0;
          return {
            ok: true,
            status: 200,
            headers: new Headers({ 'content-length': '12' }),
            body: {
              getReader: () => ({
                read: async () => (idx++ < 2 ? { done: false, value: halfPlus } : { done: true, value: undefined }),
                cancel: async () => { chunkCancelled = true; },
                releaseLock: () => {},
              }),
            },
          } as unknown as Response;
        }
        return new Response(zipped, { status: 200 });
      }) as unknown as typeof fetch;
      await expect(legacyTextCached('r58-chunk-cap')).rejects.toThrow(`${MAX_LEGACY_ZIP_BYTES} byte limit`);
      expect(chunkCancelled).toBe(true);
      expect(await legacyTextCached('r58-chunk-cap')).toEqual({ text: 'LINE1\nLINE2\n', cached: false });
      expect(chunkCalls).toBe(2);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
