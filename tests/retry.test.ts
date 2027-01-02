import { describe, expect, it } from 'vitest';
import { backoffDelayMs, classifyError, classifyFailure, errorText, formatGroupLoadStatus, retryAsync } from '../src/data/retry';
import { fetchGroupResilient } from '../src/data/celestrak';

describe('Starlink request retry', () => {
  it('backs off exponentially and caps the wait', () => {
    expect(backoffDelayMs(0)).toBe(1000);
    expect(backoffDelayMs(1)).toBe(2000);
    expect(backoffDelayMs(2)).toBe(4000);
    expect(backoffDelayMs(3)).toBe(8000);
    expect(backoffDelayMs(6)).toBe(8000);
  });

  it('recognizes HTTP 403, timeout, and offline', () => {
    expect(classifyFailure({ status: 403 })).toBe('forbidden');
    expect(classifyFailure({ name: 'TimeoutError', message: 'The operation was aborted' })).toBe('timeout');
    expect(classifyFailure({ offline: true, message: 'failed' })).toBe('offline');
    expect(classifyFailure({ status: 500 })).toBe('http');
  });

  it('retries an HTTP 403 and then keeps the successful payload', async () => {
    const sleeps: number[] = [];
    let calls = 0;
    const result = await fetchGroupResilient('starlink', {
      tries: 4,
      baseMs: 1000,
      isOnline: () => true,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      fetchImpl: async () => {
        calls += 1;
        if (calls < 3) throw Object.assign(new Error('HTTP 403'), { status: 403 });
        return [{ OBJECT_NAME: 'STARLINK-1', NORAD_CAT_ID: 1 } as never];
      },
    });
    expect(calls).toBe(3);
    expect(sleeps).toEqual([1000, 2000]);
    expect(result.list).toHaveLength(1);
    expect(result.origin).toBe('live');
  });

  it('does not call the network while offline, then succeeds when the browser is back online', async () => {
    let online = false;
    let calls = 0;
    await expect(
      fetchGroupResilient('starlink', {
        tries: 2,
        isOnline: () => online,
        waitUntilOnline: async () => {
          online = false;
        },
        sleep: async () => undefined,
        fetchImpl: async () => {
          calls += 1;
          return [];
        },
      }),
    ).rejects.toThrow(/offline/);
    expect(calls).toBe(0);
    online = true;
    const result = await fetchGroupResilient('starlink', {
      tries: 2,
      isOnline: () => online,
      sleep: async () => undefined,
      fetchImpl: async () => {
        calls += 1;
        return [{ OBJECT_NAME: 'STARLINK-2', NORAD_CAT_ID: 2 } as never];
      },
    });
    expect(calls).toBe(1);
    expect(result.list[0].OBJECT_NAME).toBe('STARLINK-2');
    expect(result.origin).toBe('live');
  });

  it('uses the previously fetched list when CelesTrak says the group has not updated', async () => {
    let calls = 0;
    const sleeps: number[] = [];
    const result = await fetchGroupResilient('starlink', {
      tries: 4,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      readCache: async () => ({ retrieved: '2026-12-12T16:40:55Z', list: [{ OBJECT_NAME: 'STARLINK-CACHED', NORAD_CAT_ID: 9 } as never] }),
      writeCache: async () => undefined,
      fetchImpl: async () => {
        calls += 1;
        throw Object.assign(new Error('HTTP 403: CelesTrak says this group has not updated since the last download.'), {
          status: 403,
          retryable: false,
        });
      },
    });
    expect(calls).toBe(1);
    expect(sleeps).toEqual([]);
    expect(result.origin).toBe('cached');
    expect(result.retrieved).toBe('2026-12-12T16:40:55Z');
    expect(result.list[0].NORAD_CAT_ID).toBe(9);
  });

  it('stops after a timeout and says the request timed out', async () => {
    const seen: string[] = [];
    await expect(
      retryAsync(
        async () => {
          throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
        },
        {
          tries: 2,
          baseMs: 1000,
          sleep: async () => undefined,
          onStatus: (status) => seen.push(formatGroupLoadStatus(status, 'Starlink')),
        },
      ),
    ).rejects.toThrow(/timeout/i);
    expect(seen.some((line) => line.includes('timed out'))).toBe(true);
    expect(seen.some((line) => line.includes('Retry 1 of 2'))).toBe(true);
  });

  it('describes a cached failure separately from a hard failure', () => {
    const cached = formatGroupLoadStatus(
      { phase: 'cached', attempt: 3, tries: 4, waitMs: 0, kind: 'forbidden', status: 403, keptPrevious: true },
      'Starlink',
    );
    expect(cached).toContain('already fetched');
    expect(cached).toContain('403');
    const failed = formatGroupLoadStatus(
      { phase: 'failure', attempt: 3, tries: 4, waitMs: 0, kind: 'forbidden', status: 403, keptPrevious: false },
      'Starlink',
    );
    expect(failed).toContain('could not be loaded');
    expect(failed).toContain('No new constellation');
  });

  it('extracts errorText consistently across Error, primitives, objects, null, and undefined', () => {
    expect(errorText(new Error('boom'))).toBe('boom');
    expect(errorText(new Error('boom'), 'fallback')).toBe('boom');
    expect(errorText('plain')).toBe('plain');
    expect(errorText(404)).toBe('404');
    expect(errorText({ code: 'E' })).toBe('[object Object]');
    expect(errorText(null)).toBe('');
    expect(errorText(undefined)).toBe('');
    expect(errorText('plain', 'fallback')).toBe('fallback');
    expect(errorText(null, 'error')).toBe('error');
    expect(errorText(undefined, 'error')).toBe('error');
  });

  it('classifies errors using status, Error metadata, message text, and offline override', () => {
    expect(classifyError(new Error('anything'), 403)).toBe('forbidden');
    expect(classifyError(new Error('anything'), 503)).toBe('http');
    expect(classifyError(new Error('anything'), 200)).toBe('other');
    expect(classifyError(new Error('anything'), Number.NaN)).toBe('other');
    expect(classifyError(new Error('server down'), 500, true)).toBe('offline');
    expect(classifyError(Object.assign(new Error('aborted'), { name: 'AbortError' }))).toBe('timeout');
    expect(classifyError(Object.assign(new Error('slow'), { name: 'TimeoutError' }))).toBe('timeout');
    expect(classifyError('Request timeout')).toBe('timeout');
    expect(classifyError('Failed to fetch')).toBe('offline');
    expect(classifyError('NetworkError when attempting to fetch resource')).toBe('offline');
    expect(classifyError(null)).toBe('other');
    expect(classifyError(undefined)).toBe('other');
  });
});
