export type LazyLoader<T> = () => Promise<T>;

/**
 * Cache a dynamic import once it resolves, deduplicate concurrent callers,
 * and clear the cached promise on rejection so the next user action retries.
 */
export function createLazyLoader<T>(load: () => Promise<T>): LazyLoader<T> {
  let promise: Promise<T> | null = null;
  return () => {
    if (!promise) {
      promise = load().catch((error) => {
        promise = null;
        throw error;
      });
    }
    return promise;
  };
}

export interface LatestSlot<T> {
  set: (value: T) => void;
  get: () => T | null;
  take: () => T | null;
  clear: () => void;
}

/**
 * Keep only the most recent pending payload while an async chunk or worker initializes,
 * so rapid toggles or updates replay the latest intent instead of dropping it.
 */
export function createLatestSlot<T>(): LatestSlot<T> {
  let current: T | null = null;
  return {
    set(value) {
      current = value;
    },
    get() {
      return current;
    },
    take() {
      const value = current;
      current = null;
      return value;
    },
    clear() {
      current = null;
    },
  };
}

/** Matches STALE in src/scene/radar.ts; asserted equal in tests/lazy-modules.test.ts. */
export const RADAR_STALE_MS = 20 * 60_000;

export const loadCsvModule = createLazyLoader(() => import('../orbit/csv'));
export const loadIcsModule = createLazyLoader(() => import('../orbit/ics'));
export const loadScreeningModule = createLazyLoader(() => import('../orbit/screening'));
export const loadPlanRunModule = createLazyLoader(() => import('../orbit/plan-run'));
export const loadRadarModule = createLazyLoader(() => import('../scene/radar'));
export const loadPointFeedsModule = createLazyLoader(() => import('../data/point-feeds'));
export const loadStationsModule = createLazyLoader(() => import('../data/stations'));
export const loadLegacyModule = createLazyLoader(() => import('../orbit/legacy'));
export const loadScreeningClientModule = createLazyLoader(() => import('../orbit/screening-client'));
export const loadShellClientModule = createLazyLoader(() => import('../orbit/shell-client'));
export const loadDensityViewModule = createLazyLoader(() => import('./density-view'));
export const loadDistributionModule = createLazyLoader(() => import('./distribution'));
export const loadDensityModule = createLazyLoader(() => import('../orbit/density'));
export const loadPrefsIoModule = createLazyLoader(() => import('./prefs-io'));
export const loadCompareModule = createLazyLoader(() => import('../orbit/compare'));
export const loadHistoryModule = createLazyLoader(() => import('../orbit/history'));
export const loadLibraryModule = createLazyLoader(() => import('../data/library'));
export const loadIpLocationModule = createLazyLoader(() => import('../data/ip-location'));
export const loadChartsModule = createLazyLoader(() => import('./charts'));
export const loadLunarSystemModule = createLazyLoader(() => import('../orbit/lunar-system'));

export interface IdleSchedulerWindow {
  requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
  cancelIdleCallback?: (id: number) => void;
  setTimeout: (cb: () => void, ms: number) => number;
  clearTimeout: (id: number) => void;
}

export interface IdleScheduler {
  schedule: (task: () => void, timeoutMs: number) => void;
  cancelAll: () => void;
}

/**
 * Schedule low-priority tasks via requestIdleCallback (falling back to setTimeout),
 * guarding against disposed state and cancelling queued callbacks on unload.
 */
export function createIdleScheduler(
  win: IdleSchedulerWindow,
  isDisposed: () => boolean,
): IdleScheduler {
  const pending: Array<() => void> = [];
  return {
    schedule(task, timeoutMs) {
      if (isDisposed()) return;
      const run = () => {
        if (!isDisposed()) task();
      };
      if (typeof win.requestIdleCallback === 'function') {
        const handle = win.requestIdleCallback(run, { timeout: timeoutMs });
        pending.push(() => win.cancelIdleCallback?.(handle));
      } else {
        const handle = win.setTimeout(run, Math.min(timeoutMs, 1500));
        pending.push(() => win.clearTimeout(handle));
      }
    },
    cancelAll() {
      while (pending.length) pending.pop()?.();
    },
  };
}

/**
 * Run `cleanup` once when the page actually unloads, skipping bfcache transitions
 * (`event.persisted === true`) so back/forward navigation stays alive.
 */
export function attachPageHideCleanup(
  target: Pick<Window, 'addEventListener'>,
  cleanup: () => void,
  signal?: AbortSignal,
): void {
  let done = false;
  target.addEventListener(
    'pagehide',
    (event) => {
      if (event.persisted || done) return;
      done = true;
      cleanup();
    },
    signal ? { signal } : undefined,
  );
}
