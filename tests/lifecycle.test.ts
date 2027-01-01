import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScreeningClient } from '../src/orbit/screening-client';
import { attachPageHideCleanup, createIdleScheduler, createLazyLoader } from '../src/ui/lazy-modules';
import { mountSolarObservation } from '../src/ui/solar-observation';
import { createCooldownGate } from '../src/data/retry';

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

describe('createIdleScheduler', () => {
  it('uses requestIdleCallback, skips disposed tasks, and cancels pending handles on cancelAll', () => {
    let disposed = false;
    let nextId = 1;
    const callbacks = new Map<number, () => void>();
    const cancelIdleCallback = vi.fn((id: number) => callbacks.delete(id));
    const scheduler = createIdleScheduler(
      {
        requestIdleCallback: vi.fn((cb: () => void) => {
          const id = nextId++;
          callbacks.set(id, cb);
          return id;
        }),
        cancelIdleCallback,
        setTimeout: vi.fn(() => 0),
        clearTimeout: vi.fn(),
      },
      () => disposed,
    );

    const taskA = vi.fn();
    const taskB = vi.fn();
    scheduler.schedule(taskA, 2500);
    scheduler.schedule(taskB, 2500);
    expect(callbacks.size).toBe(2);

    // Cancel cancels both queued handles.
    scheduler.cancelAll();
    expect(cancelIdleCallback).toHaveBeenCalledTimes(2);
    expect(callbacks.size).toBe(0);

    // Once disposed, new tasks are ignored and previously queued callbacks do not fire.
    scheduler.schedule(taskA, 2500);
    expect(callbacks.size).toBe(1);
    disposed = true;
    const [lateCb] = [...callbacks.values()];
    lateCb();
    expect(taskA).not.toHaveBeenCalled();
    scheduler.schedule(taskB, 2500);
    expect(callbacks.size).toBe(1);
  });

  it('falls back to capped setTimeout and clears handles on cancelAll when requestIdleCallback is absent', () => {
    const setTimeoutSpy = vi.fn(() => 42);
    const clearTimeoutSpy = vi.fn();
    const scheduler = createIdleScheduler(
      {
        setTimeout: setTimeoutSpy,
        clearTimeout: clearTimeoutSpy,
      },
      () => false,
    );

    scheduler.schedule(vi.fn(), 2500);
    expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 1500);
    scheduler.cancelAll();
    expect(clearTimeoutSpy).toHaveBeenCalledWith(42);
  });
});

describe('launch-sites lazy loader dedup and retry', () => {
  it('deduplicates concurrent loads, retries after failure, and caches after success', async () => {
    let attempts = 0;
    let rejectFirst!: (err: Error) => void;
    const load = createLazyLoader(() => {
      attempts += 1;
      if (attempts === 1) {
        return new Promise<Map<string, string>>((_, reject) => {
          rejectFirst = reject;
        });
      }
      return Promise.resolve(new Map([['AFETR', 'Cape Canaveral']]));
    });

    const p1 = load();
    const p2 = load();
    expect(attempts).toBe(1);
    rejectFirst(new Error('offline'));
    await expect(p1).rejects.toThrow('offline');
    await expect(p2).rejects.toThrow('offline');

    const ok1 = await load();
    const ok2 = await load();
    expect(attempts).toBe(2);
    expect(ok1.get('AFETR')).toBe('Cape Canaveral');
    expect(ok2).toBe(ok1);
  });
});

describe('createCooldownGate', () => {
  it('blocks retries during 15s cooldown after failure and unlocks immediately on reset()', () => {
    let clock = 1000;
    const gate = createCooldownGate(15_000, () => clock);
    expect(gate.canAttempt()).toBe(true);

    gate.fail();
    expect(gate.canAttempt()).toBe(false);
    clock += 14_999;
    expect(gate.canAttempt()).toBe(false);
    clock += 1;
    expect(gate.canAttempt()).toBe(true);

    gate.fail();
    expect(gate.canAttempt()).toBe(false);
    gate.reset();
    expect(gate.canAttempt()).toBe(true);
  });
});
