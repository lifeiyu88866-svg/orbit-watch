import { describe, expect, it, vi } from 'vitest';
import {
  createLatestSlot,
  createLazyLoader,
  createRetryGate,
  extractRetryAssetUrl,
  RADAR_STALE_MS,
  resolveModuleExport,
} from '../src/ui/lazy-modules';
import { LANGS } from '../src/i18n';
import { formatRadarCopy, STALE } from '../src/scene/radar';
import { formatFeedCopy } from '../src/data/point-feeds';

describe('createLazyLoader', () => {
  it('deduplicates concurrent loads and caches the resolved module', async () => {
    let calls = 0;
    let resolveLoad!: (value: { ok: boolean }) => void;
    const loader = createLazyLoader(() => {
      calls += 1;
      return new Promise<{ ok: boolean }>((resolve) => {
        resolveLoad = resolve;
      });
    });

    const p1 = loader();
    const p2 = loader();
    expect(calls).toBe(1);
    resolveLoad({ ok: true });
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe(r2);
    expect(await loader()).toBe(r1);
    expect(calls).toBe(1);
  });

  it('clears the cached promise after a rejection so the next call retries', async () => {
    const fn = vi.fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce('recovered');
    const loader = createLazyLoader(fn);

    await expect(loader()).rejects.toThrow('network down');
    await expect(loader()).resolves.toBe('recovered');
    expect(fn).toHaveBeenCalledTimes(2);
    await expect(loader()).resolves.toBe('recovered');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('keeps RADAR_STALE_MS aligned with src/scene/radar.ts STALE', () => {
    expect(RADAR_STALE_MS).toBe(STALE);
  });

  it('formats radar status, legend, credit, and retry copy across all 8 locales', () => {
    const utc = '2026-01-02 03:04:05 UTC';
    const enFailed = formatRadarCopy({ mode: 'failed', time: 0, stale: false, utc: '' }, 'en');
    for (const lang of LANGS) {
      const globe = formatRadarCopy({ mode: 'globe', time: 0, stale: false, utc: '' }, lang);
      const unsupported = formatRadarCopy({ mode: 'unsupported', time: 0, stale: false, utc: '' }, lang);
      const loading = formatRadarCopy({ mode: 'load', time: 0, stale: false, utc: '' }, lang);
      const failed = formatRadarCopy({ mode: 'failed', time: 0, stale: false, utc: '' }, lang);
      const fresh = formatRadarCopy({ mode: 'load', time: 1_700_000_000_000, stale: false, utc }, lang);
      const stale = formatRadarCopy({ mode: 'load', time: 1_700_000_000_000, stale: true, utc }, lang);
      expect(globe.status.length, `${lang} globe`).toBeGreaterThan(0);
      expect(unsupported.status.length, `${lang} unsupported`).toBeGreaterThan(0);
      expect(loading.status.length, `${lang} loading`).toBeGreaterThan(0);
      expect(loading.key, `${lang} loading key empty`).toBe('');
      expect(failed.status.length, `${lang} failed`).toBeGreaterThan(0);
      expect(fresh.status, `${lang} fresh utc`).toContain(utc);
      expect(fresh.key.length, `${lang} fresh key`).toBeGreaterThan(0);
      expect(fresh.credit, `${lang} credit`).toContain('RainViewer');
      expect(stale.status, `${lang} stale differs`).not.toBe(fresh.status);
      expect(stale.retry, `${lang} refresh differs`).not.toBe(failed.retry);
      if (lang !== 'en') {
        expect(failed.status, `${lang} failed localized`).not.toBe(enFailed.status);
        expect(failed.retry, `${lang} retry localized`).not.toBe(enFailed.retry);
      }
      if (lang !== 'zh' && lang !== 'ja') {
        expect(stale.status + stale.key + stale.credit + stale.retry, `${lang} zh residue`).not.toMatch(/[\u4e00-\u9fff]/);
      }
    }
  });

  it('formats point feed titles, statuses, stale flags, and timestamps across all 8 locales', () => {
    const utc = (ms: number) => `${Math.round(ms / 1000)}Z`;
    const now = 2_000_000;
    for (const lang of LANGS) {
      for (const key of ['quakes', 'flights', 'aurora'] as const) {
        const loading = formatFeedCopy({ key, mode: 'load', failure: '', now, formatUtc: utc }, lang);
        const unsupported = formatFeedCopy({ key, mode: 'unsupported', failure: '', now, formatUtc: utc }, lang);
        const globe = formatFeedCopy({ key, mode: 'globe', failure: '', now, formatUtc: utc }, lang);
        const failed = formatFeedCopy({ key, mode: 'load', failure: 'HTTP 503', now, formatUtc: utc }, lang);
        const unknownFail = formatFeedCopy({ key, mode: 'load', failure: 'unknown', now, formatUtc: utc }, lang);
        const empty = formatFeedCopy({ key, mode: 'load', failure: '', snapshot: { staleAt: now + 1000, count: 0 }, now, formatUtc: utc }, lang);
        const stale = formatFeedCopy({ key, mode: 'load', failure: '', snapshot: { time: 1_000_000, valid: 1_500_000, staleAt: now - 1, count: 12 }, now, formatUtc: utc }, lang);
        expect(failed.warn).toBe(true);
        expect(failed.text).toContain('HTTP 503');
        expect(unknownFail.warn).toBe(true);
        expect(unknownFail.text).not.toContain('unknown');
        expect(stale.stale).toBe(true);
        expect(stale.warn).toBe(true);
        expect(empty.warn).toBe(false);
        expect(stale.text).toContain('12');
        expect(stale.text).toContain('1000Z');
        if (key === 'aurora') expect(stale.text).toContain('1500Z');
        for (const value of [loading.text, unsupported.text, globe.text, failed.text, unknownFail.text, empty.text, stale.text]) {
          expect(value, `${lang}.${key} double space`).not.toMatch(/ {2}/);
          expect(value, `${lang}.${key} leak`).not.toMatch(/undefined|NaN|\[object |\{[a-z]+\}/);
          if (lang !== 'zh' && lang !== 'ja') {
            expect(value, `${lang}.${key} Han residue`).not.toMatch(/[\u4e00-\u9fff]/);
          }
        }
        if (lang !== 'en') {
          const enLoading = formatFeedCopy({ key, mode: 'load', failure: '', now, formatUtc: utc }, 'en');
          expect(loading.text, `${lang}.${key} loading localized`).not.toBe(enLoading.text);
        }
      }
    }
    expect(formatFeedCopy({ key: 'flights', mode: 'load', failure: '', snapshot: { time: 1_000_000, staleAt: now + 1000, count: 5 }, now, formatUtc: utc }, 'zh').text)
      .toContain('快照 1000Z（位置可能更早）');
    expect(formatFeedCopy({ key: 'quakes', mode: 'load', failure: '', snapshot: { staleAt: now + 1000, count: 3 }, now, formatUtc: utc }, 'zh').text)
      .toContain('时间未知');
  });

  it('blocks background retries after failure until explicitly reset', () => {
    const gate = createRetryGate();
    expect(gate.failed).toBe(false);
    expect(gate.skip()).toBe(false);
    gate.fail();
    expect(gate.failed).toBe(true);
    expect(gate.skip()).toBe(true);
    expect(gate.skip(false)).toBe(true);
    // Explicit user retry clears failure and allows one attempt.
    expect(gate.skip(true)).toBe(false);
    expect(gate.failed).toBe(false);
    gate.fail();
    expect(gate.skip()).toBe(true);
    gate.ok();
    expect(gate.failed).toBe(false);
    expect(gate.skip()).toBe(false);
  });

  it('extracts only same-origin /assets/*.js URLs and strips prior query params', () => {
    const origin = 'http://127.0.0.1:4181';
    expect(
      extractRetryAssetUrl(
        new TypeError('Failed to fetch dynamically imported module: http://127.0.0.1:4181/assets/shell-client-Cd32H434.js'),
        origin,
      ),
    ).toBe('http://127.0.0.1:4181/assets/shell-client-Cd32H434.js');
    expect(
      extractRetryAssetUrl(
        new TypeError('Failed to fetch: http://127.0.0.1:4181/assets/shell-client-Cd32H434.js?retry=1'),
        origin,
      ),
    ).toBe('http://127.0.0.1:4181/assets/shell-client-Cd32H434.js');
    expect(
      extractRetryAssetUrl(
        new TypeError('Failed to fetch: https://evil.example/assets/shell-client-Cd32H434.js'),
        origin,
      ),
    ).toBeNull();
    expect(
      extractRetryAssetUrl(
        new TypeError('Failed to fetch: http://127.0.0.1:4181/other/chunk.js'),
        origin,
      ),
    ).toBeNull();
    expect(extractRetryAssetUrl(new Error('network down'), origin)).toBeNull();
  });

  it('retries failed same-origin browser chunks with incrementing ?retry= query params', async () => {
    const origin = 'http://127.0.0.1:4181';
    const baseUrl = `${origin}/assets/shell-client-abc.js`;
    const load = vi.fn<() => Promise<string>>()
      .mockRejectedValueOnce(new TypeError(`Failed to fetch dynamically imported module: ${baseUrl}`));
    const importByUrl = vi.fn<(url: string) => Promise<string>>()
      .mockRejectedValueOnce(new TypeError(`Failed to fetch dynamically imported module: ${baseUrl}?retry=1`))
      .mockResolvedValueOnce('recovered');
    const loader = createLazyLoader(load, { origin, importByUrl });

    await expect(loader()).rejects.toThrow('Failed to fetch');
    await expect(loader()).rejects.toThrow('retry=1');
    await expect(loader()).resolves.toBe('recovered');
    expect(load).toHaveBeenCalledTimes(1);
    expect(importByUrl).toHaveBeenNthCalledWith(1, `${baseUrl}?retry=1`);
    expect(importByUrl).toHaveBeenNthCalledWith(2, `${baseUrl}?retry=2`);
  });

  it('unwraps named exports from both direct and Rollup synthetic Module namespaces on retry', () => {
    const mount = () => 'ok';
    expect(resolveModuleExport({ mountCosmicView: mount }, 'mountCosmicView')).toBe(mount);
    const synthetic = Object.freeze(
      Object.defineProperty({ __proto__: null, mountCosmicView: mount }, Symbol.toStringTag, { value: 'Module' }),
    );
    expect(resolveModuleExport({ D: 1, c: synthetic }, 'mountCosmicView')).toBe(mount);
    expect(resolveModuleExport({ D: 1, c: { mountCosmicView: mount } }, 'mountCosmicView')).toBeNull();
    expect(resolveModuleExport(null, 'mountCosmicView')).toBeNull();
    const syntheticTonight = Object.freeze(
      Object.defineProperty({ __proto__: null, mountTonight: mount }, Symbol.toStringTag, { value: 'Module' }),
    );
    expect(resolveModuleExport({ D: 1, c: syntheticTonight }, 'mountTonight')).toBe(mount);
  });
});

describe('createLatestSlot', () => {
  it('keeps only the latest payload, replays it once via take(), and supports clear()', () => {
    const slot = createLatestSlot<{ id: number; label: string }>();
    expect(slot.get()).toBeNull();
    expect(slot.take()).toBeNull();

    slot.set({ id: 1, label: 'first' });
    slot.set({ id: 2, label: 'latest' });
    expect(slot.get()).toEqual({ id: 2, label: 'latest' });
    expect(slot.take()).toEqual({ id: 2, label: 'latest' });
    expect(slot.get()).toBeNull();
    expect(slot.take()).toBeNull();

    slot.set({ id: 3, label: 'cancelled' });
    slot.clear();
    expect(slot.take()).toBeNull();
  });
});
