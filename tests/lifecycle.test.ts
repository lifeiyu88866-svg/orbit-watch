import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScreeningClient } from '../src/orbit/screening-client';
import { attachPageHideCleanup } from '../src/ui/lazy-modules';

afterEach(() => vi.unstubAllGlobals());

describe('ScreeningClient.dispose', () => {
  it('terminates worker, rejects pending requests, and blocks subsequent calls', async () => {
    const terminate = vi.fn();
    const postMessage = vi.fn();
    vi.stubGlobal('Worker', class {
      onmessage!: (event: { data: object }) => void;
      onerror!: () => void;
      terminate = terminate;
      postMessage = postMessage;
    });

    const client = new ScreeningClient();
    const densityPromise = client.density(1, [], 0, new Float32Array());
    const forecastPromise = client.forecast(
      { noradId: 25544, name: 'ISS', origin: 'fallback', epochMs: 0, omm: {} as never },
      {
        observer: { latDeg: 0, lonDeg: 0, heightKm: 0 },
        observerLabel: null,
        startMs: 0,
        windowHours: 6,
        mode: 'sky',
        minElevationDeg: 10,
        radiusKm: 500,
        lang: 'en',
      },
    );
    client.dispose();

    expect(terminate).toHaveBeenCalledTimes(1);
    await expect(densityPromise).rejects.toThrow('disposed');
    await expect(forecastPromise).rejects.toThrow('disposed');
    await expect(client.density(1, null, 0, new Float32Array())).rejects.toThrow('unavailable');
  });
});

describe('attachPageHideCleanup', () => {
  it('skips bfcache transitions and runs cleanup at most once on real unload', () => {
    let handler!: (event: { persisted: boolean }) => void;
    const target = {
      addEventListener: vi.fn((type: string, fn: unknown) => {
        if (type === 'pagehide') handler = fn as (event: { persisted: boolean }) => void;
      }),
    };
    const cleanup = vi.fn();
    attachPageHideCleanup(target as unknown as Window, cleanup);

    handler({ persisted: true });
    expect(cleanup).not.toHaveBeenCalled();

    handler({ persisted: false });
    handler({ persisted: false });
    expect(cleanup).toHaveBeenCalledTimes(1);
  });
});
