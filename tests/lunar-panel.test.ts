import { describe, expect, it, vi } from 'vitest';
import {
  APOLLO_SITES,
  createLunarSystemLoader,
} from '../src/ui/lunar-panel';

const flushPromises = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('APOLLO_SITES', () => {
  it('lists the six NASA LRO Apollo landing sites with valid planetocentric coordinates', () => {
    expect(APOLLO_SITES.map((s) => s[0])).toEqual([11, 12, 14, 15, 16, 17]);
    for (const [, lat, lon] of APOLLO_SITES) {
      expect(Math.abs(lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(lon)).toBeLessThanOrEqual(180);
    }
  });
});

describe('createLunarSystemLoader', () => {
  it('deduplicates concurrent requests, accumulates needOrbit, and stops once loaded', async () => {
    let resolveLoad!: (mod: { id: string }) => void;
    const load = vi.fn(() => new Promise<{ id: string }>((resolve) => {
      resolveLoad = resolve;
    }));
    const onReady = vi.fn();
    const loader = createLunarSystemLoader({
      load,
      isDisposed: () => false,
      isOrbitMode: () => false,
      onReady,
    });

    loader.request(false);
    loader.request(true);
    expect(load).toHaveBeenCalledTimes(1);
    expect(loader.isPending()).toBe(true);

    resolveLoad({ id: 'ok' });
    await flushPromises();

    expect(loader.isPending()).toBe(false);
    expect(loader.current()).toEqual({ id: 'ok' });
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(onReady).toHaveBeenCalledWith({ id: 'ok' }, true);

    loader.request(true);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('retries after rejection and honors disposed guard', async () => {
    const load = vi.fn<() => Promise<{ v: number }>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ v: 2 });
    const onReady = vi.fn();
    const onError = vi.fn();
    let disposed = false;
    const loader = createLunarSystemLoader({
      load,
      isDisposed: () => disposed,
      isOrbitMode: () => true,
      onReady,
      onError,
    });

    loader.request(false);
    await flushPromises();
    expect(loader.current()).toBeNull();
    expect(loader.isPending()).toBe(false);
    expect(onReady).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);

    loader.request(false);
    await flushPromises();
    expect(loader.current()).toEqual({ v: 2 });
    expect(onReady).toHaveBeenCalledWith({ v: 2 }, true);

    disposed = true;
    const disposedLoad = vi.fn(() => Promise.resolve({ v: 3 }));
    const disposedOnReady = vi.fn();
    const disposedLoader = createLunarSystemLoader({
      load: disposedLoad,
      isDisposed: () => true,
      isOrbitMode: () => false,
      onReady: disposedOnReady,
    });
    disposedLoader.request(true);
    expect(disposedLoad).not.toHaveBeenCalled();
    expect(disposedOnReady).not.toHaveBeenCalled();
  });
});
