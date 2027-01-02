import { describe, expect, it, vi } from 'vitest';
import { createLatestSlot, createLazyLoader, extractRetryAssetUrl, RADAR_STALE_MS } from '../src/ui/lazy-modules';
import { LANGS } from '../src/i18n';
import { formatRadarCopy, STALE } from '../src/scene/radar';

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
