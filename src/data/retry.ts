export type FetchKind = 'forbidden' | 'timeout' | 'offline' | 'http' | 'other';

export interface GroupLoadStatus {
  phase: 'loading' | 'waiting' | 'offline' | 'success' | 'failure' | 'cached';
  attempt: number;
  tries: number;
  waitMs: number;
  kind: FetchKind | null;
  status: number | null;
  keptPrevious: boolean;
}

export function classifyFailure(input: { status?: number | null; name?: string; message?: string; offline?: boolean }): FetchKind {
  if (input.offline) return 'offline';
  if (input.status === 403) return 'forbidden';
  if (input.status != null && input.status >= 400) return 'http';
  const name = (input.name ?? '').toLowerCase();
  const message = (input.message ?? '').toLowerCase();
  if (name.includes('timeout') || name === 'aborterror' || message.includes('timeout') || message.includes('aborted')) {
    return 'timeout';
  }
  if (message.includes('failed to fetch') || message.includes('networkerror') || message.includes('offline')) return 'offline';
  return 'other';
}

/** attempt 0 waits base ms, then base*2, base*4, capped. */
export function backoffDelayMs(attemptIndex: number, baseMs = 1000, capMs = 8000): number {
  const step = Math.max(0, attemptIndex);
  return Math.min(capMs, baseMs * 2 ** step);
}

export function formatGroupLoadStatus(status: GroupLoadStatus, group: string): string {
  if (status.phase === 'success') return `${group} loaded`;
  if (status.phase === 'cached') {
    return `${group} request failed. Showing the data already fetched. ${status.kind ?? 'error'}${status.status ? ` HTTP ${status.status}` : ''}`;
  }
  if (status.phase === 'failure') {
    return `${group} could not be loaded. ${reason(status)} No new constellation is drawn.`;
  }
  if (status.phase === 'offline') {
    return `${group} is waiting for a network connection. The request will resume when the browser is online.`;
  }
  if (status.phase === 'waiting') {
    return `${group} ${reason(status)} Retry ${status.attempt + 1} of ${status.tries} in ${Math.round(status.waitMs / 100) / 10}s.`;
  }
  return `${group} loading, attempt ${status.attempt + 1} of ${status.tries}.`;
}

function reason(status: GroupLoadStatus): string {
  if (status.kind === 'forbidden') return 'CelesTrak refused the request (HTTP 403).';
  if (status.kind === 'timeout') return 'The request timed out.';
  if (status.kind === 'offline') return 'The browser is offline.';
  if (status.kind === 'http') return `The server returned HTTP ${status.status ?? '?'}.`;
  return 'The request failed.';
}

export const errorText = (error: unknown, fallback?: string): string => (
  error instanceof Error ? error.message : (fallback ?? String(error ?? ''))
);

export function classifyError(error: unknown, status: number | null = null, offline = false): FetchKind {
  return classifyFailure({
    status: status !== null && Number.isFinite(status) ? status : null,
    name: error instanceof Error ? error.name : '',
    message: errorText(error),
    offline,
  });
}

export async function retryAsync<T>(
  run: (attempt: number) => Promise<T>,
  options: {
    tries?: number;
    baseMs?: number;
    sleep?: (ms: number) => Promise<void>;
    isOnline?: () => boolean;
    waitUntilOnline?: () => Promise<void>;
    onStatus?: (status: GroupLoadStatus) => void;
    group?: string;
  } = {},
): Promise<T> {
  const tries = options.tries ?? 4;
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const isOnline = options.isOnline ?? (() => true);
  let lastError: unknown = new Error('request failed');
  const emit = (
    phase: GroupLoadStatus['phase'],
    attempt: number,
    waitMs = 0,
    kind: FetchKind | null = null,
    status: number | null = null,
  ) => options.onStatus?.({
    phase,
    attempt,
    tries,
    waitMs,
    kind,
    status: status !== null && Number.isFinite(status) ? status : null,
    keptPrevious: false,
  });
  for (let attempt = 0; attempt < tries; attempt += 1) {
    if (!isOnline()) {
      emit('offline', attempt, 0, 'offline');
      if (options.waitUntilOnline) await options.waitUntilOnline();
      else await sleep(backoffDelayMs(attempt, options.baseMs));
      if (!isOnline()) {
        lastError = Object.assign(new Error('offline'), { kind: 'offline' });
        continue;
      }
    }
    emit('loading', attempt);
    try {
      return await run(attempt);
    } catch (error) {
      lastError = error;
      const status = typeof error === 'object' && error && 'status' in error ? Number((error as { status?: number }).status) : null;
      const kind = classifyError(error, status);
      if (typeof error === 'object' && error && 'retryable' in error && (error as { retryable?: boolean }).retryable === false) {
        throw error;
      }
      if (attempt >= tries - 1) break;
      const waitMs = backoffDelayMs(attempt, options.baseMs);
      emit('waiting', attempt, waitMs, kind, status);
      await sleep(waitMs);
    }
  }
  throw lastError;
}

export interface CooldownGate {
  canAttempt: (now?: number) => boolean;
  fail: (now?: number) => void;
  reset: () => void;
}

/** Gate retries behind a fixed cooldown window after failure, with immediate reset support. */
export function createCooldownGate(
  cooldownMs: number,
  now: () => number = () => performance.now(),
): CooldownGate {
  let retryAt = 0;
  return {
    canAttempt: (at = now()) => at >= retryAt,
    fail: (at = now()) => {
      retryAt = at + cooldownMs;
    },
    reset: () => {
      retryAt = 0;
    },
  };
}
