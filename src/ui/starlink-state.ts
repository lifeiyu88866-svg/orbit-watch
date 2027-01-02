export type StarlinkPhase = 'idle' | 'loading' | 'success' | 'failure' | 'cached';

export type StarlinkClickAction = 'ignore-loading' | 'toggle-off' | 'toggle-on' | 'load';

export interface StarlinkClickState {
  phase: StarlinkPhase;
  hasEntries: boolean;
  isEnabled: boolean;
}

export function decideStarlinkClick(state: StarlinkClickState): StarlinkClickAction {
  if (state.phase === 'loading') return 'ignore-loading';
  if (state.hasEntries && state.phase !== 'failure') {
    return state.isEnabled ? 'toggle-off' : 'toggle-on';
  }
  return 'load';
}

export function resolveStarlinkFailure(
  error: unknown,
  hasEntries: boolean,
): {
  phase: 'cached' | 'failure';
  kind: 'forbidden' | 'timeout' | 'other';
  status: number | null;
  keptPrevious: boolean;
} {
  const http = error instanceof Error ? Number(/HTTP (\d+)/.exec(error.message)?.[1]) : Number.NaN;
  const kind = http === 403
    ? 'forbidden'
    : error instanceof Error && error.name === 'TimeoutError'
      ? 'timeout'
      : 'other';
  return {
    phase: hasEntries ? 'cached' : 'failure',
    kind,
    status: Number.isFinite(http) ? http : null,
    keptPrevious: hasEntries,
  };
}

export interface ShellReplayResult<T> {
  initPayload: T | null;
  nextPending: T | null;
}

/**
 * Decide whether rebuildStarlink needs to proceed even when the catalog ID list
 * is unchanged (for example, after a transient chunk load failure or after the
 * layer was closed and reopened while the worker chunk was loading).
 */
export function shouldSkipShellRebuild(options: {
  sameList: boolean;
  clientReady: boolean;
  hasPending: boolean;
  isActive: boolean;
}): boolean {
  if (!options.sameList) return false;
  if (options.hasPending && options.isActive) return false;
  if (!options.clientReady && options.isActive) return false;
  return true;
}

/**
 * Resolve what to replay into the shell worker once its lazy module finishes loading
 * or when a new catalog arrives. Preserves the latest catalog list even if toggles
 * happened while loading, defers initialization while inactive, and drops pending
 * init on disposal.
 */
export function resolveShellReplay<T>(options: {
  disposed: boolean;
  clientReady: boolean;
  isActive: boolean;
  pending: T | null;
  incoming?: T | null;
}): ShellReplayResult<T> {
  if (options.disposed) return { initPayload: null, nextPending: null };
  const latest = options.incoming !== undefined ? options.incoming : options.pending;
  if (latest == null) return { initPayload: null, nextPending: null };
  if (!options.clientReady || !options.isActive) {
    return { initPayload: null, nextPending: latest };
  }
  return { initPayload: latest, nextPending: null };
}
