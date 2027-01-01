import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScreeningClient } from '../src/orbit/screening-client';
import { attachPageHideCleanup } from '../src/ui/lazy-modules';
import { mountSolarObservation } from '../src/ui/solar-observation';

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

describe('mountSolarObservation ResizeObserver lifecycle', () => {
  it('observes on mount, disconnects on dispose(), and re-observes on connect()', () => {
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      observe = observe;
      disconnect = disconnect;
      unobserve = vi.fn();
    });

    const makeEl = (): Record<string, unknown> => ({
      hidden: false,
      textContent: '',
      className: '',
      id: '',
      value: '0',
      dataset: {},
      style: {},
      classList: { toggle: vi.fn(), add: vi.fn(), remove: vi.fn() },
      setAttribute: vi.fn(),
      removeAttribute: vi.fn(),
      addEventListener: vi.fn(),
      append: vi.fn(),
      focus: vi.fn(),
      scrollIntoView: vi.fn(),
      querySelector: (): Record<string, unknown> => makeEl(),
    });
    vi.stubGlobal('document', {
      activeElement: null,
      createElement: makeEl,
      querySelector: makeEl,
      getElementById: () => null,
    });

    const observation = mountSolarObservation(
      makeEl() as unknown as HTMLElement,
      makeEl() as unknown as HTMLElement,
      vi.fn(),
    );
    expect(observe).toHaveBeenCalledTimes(1);

    observation.dispose();
    expect(disconnect).toHaveBeenCalledTimes(1);

    observation.connect();
    expect(observe).toHaveBeenCalledTimes(2);
  });
});
