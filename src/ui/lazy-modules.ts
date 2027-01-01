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
