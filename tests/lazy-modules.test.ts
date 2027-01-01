import { describe, expect, it, vi } from 'vitest';
import { createLazyLoader, RADAR_STALE_MS } from '../src/ui/lazy-modules';
import { STALE } from '../src/scene/radar';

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
});
