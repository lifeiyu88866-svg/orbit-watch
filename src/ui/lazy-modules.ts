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
