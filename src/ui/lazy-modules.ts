import { errorText } from '../data/retry';

export type LazyLoader<T> = () => Promise<T>;

const ASSET_URL_RE = /https?:\/\/[^\s'"]+\/assets\/[^\s'"]+\.js(?:\?[^\s'"]*)?/;

/**
 * Extract a same-origin /assets/*.js URL from a browser dynamic import failure message
 * so retries can append a cache-busting query and bypass Chromium's failed ES Module Map entry.
 */
export function extractRetryAssetUrl(error: unknown, origin: string): string | null {
  const message = errorText(error);
  const match = ASSET_URL_RE.exec(message);
  if (!match) return null;
  try {
    const parsed = new URL(match[0]);
    if (parsed.origin !== origin || !parsed.pathname.startsWith('/assets/') || !parsed.pathname.endsWith('.js')) {
      return null;
    }
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return null;
  }
}

const defaultImportByUrl = <T>(url: string): Promise<T> => import(/* @vite-ignore */ url) as Promise<T>;

/**
 * Resolve a named export either directly from a dynamic import namespace or
 * from a Rollup synthetic Module namespace re-exported under a minified key
 * when a failed chunk is retried via `?retry=<n>`.
 */
export function resolveModuleExport<T>(mod: unknown, name: string): T | null {
  if (!mod || typeof mod !== 'object') return null;
  const rec = mod as Record<string, unknown>;
  if (name in rec && rec[name] !== undefined) return rec[name] as T;
  for (const val of Object.values(rec)) {
    if (val && typeof val === 'object' && Symbol.toStringTag in val && name in val) {
      const entry = (val as Record<string, unknown>)[name];
      if (entry !== undefined) return entry as T;
    }
  }
  return null;
}

/**
 * Cache a dynamic import once it resolves, deduplicate concurrent callers,
 * and clear the cached promise on rejection so the next user action retries.
 * In browsers, failed ES module URLs stay poisoned in the document module map,
 * so same-origin /assets/*.js failures retry with a `?retry=<n>` query parameter.
 */
export function createLazyLoader<T>(
  load: () => Promise<T>,
  options?: { origin?: string; importByUrl?: (url: string) => Promise<T> },
): LazyLoader<T> {
  let promise: Promise<T> | null = null;
  let retryUrl: string | null = null;
  let attempt = 0;
  const getOrigin = () => options?.origin ?? (typeof location !== 'undefined' ? location.origin : '');
  const importByUrl = options?.importByUrl ?? defaultImportByUrl<T>;
  return () => {
    if (!promise) {
      const next = retryUrl && attempt > 0
        ? importByUrl(`${retryUrl}?retry=${attempt}`)
        : load();
      promise = next.catch((error) => {
        const extracted = extractRetryAssetUrl(error, getOrigin());
        if (extracted) retryUrl = extracted;
        if (retryUrl) attempt += 1;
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

/**
 * Block automatic background retries after a lazy chunk fails,
 * while still allowing explicit user actions to reset and retry.
 */
export function createRetryGate() {
  let failed = false;
  return {
    skip: (retry = false) => (retry ? (failed = false) : failed),
    fail: () => { failed = true; },
    ok: () => { failed = false; },
    get failed() { return failed; },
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

export interface LocaleNoticeControl {
  el: HTMLDivElement;
  text: HTMLSpanElement;
  button: HTMLButtonElement;
  setBusy: (busy: boolean) => void;
  show: (message: string, retryLabel: string) => void;
  hide: () => void;
}

/**
 * Build a consistent .locale-notice banner with role="status", an aria-disabled
 * retry button, and a literal whitespace text node so textContent/screen readers
 * never concatenate message text with the button label (e.g. "offline.Retry").
 */
export function createLocaleNotice(
  id: string,
  onRetry: () => void,
  signal?: AbortSignal,
): LocaleNoticeControl {
  const el = document.createElement('div');
  el.id = id;
  el.className = 'locale-notice';
  el.hidden = true;
  const text = document.createElement('span');
  text.setAttribute('role', 'status');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ghost';
  const setBusy = (busy: boolean) => button.setAttribute('aria-disabled', String(busy));
  setBusy(false);
  button.addEventListener(
    'click',
    () => {
      if (button.getAttribute('aria-disabled') === 'true') return;
      onRetry();
    },
    signal ? { signal } : undefined,
  );
  el.append(text, ' ', button);
  return {
    el,
    text,
    button,
    setBusy,
    show(message, retryLabel) {
      text.textContent = message;
      button.textContent = retryLabel;
      el.hidden = false;
    },
    hide() {
      el.hidden = true;
    },
  };
}
