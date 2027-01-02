import { describe, expect, it } from 'vitest';
import {
  decideStarlinkClick,
  resolveShellReplay,
  resolveStarlinkFailure,
  shouldSkipShellRebuild,
} from '../src/ui/starlink-state';
import { createLatestSlot } from '../src/ui/lazy-modules';

describe('starlink state machine', () => {
  it('ignores duplicate clicks while loading and toggles or retries properly afterward', () => {
    expect(decideStarlinkClick({ phase: 'loading', hasEntries: false, isEnabled: false })).toBe('ignore-loading');
    expect(decideStarlinkClick({ phase: 'loading', hasEntries: true, isEnabled: true })).toBe('ignore-loading');
    expect(decideStarlinkClick({ phase: 'idle', hasEntries: false, isEnabled: false })).toBe('load');
    expect(decideStarlinkClick({ phase: 'success', hasEntries: true, isEnabled: true })).toBe('toggle-off');
    expect(decideStarlinkClick({ phase: 'success', hasEntries: true, isEnabled: false })).toBe('toggle-on');
    expect(decideStarlinkClick({ phase: 'cached', hasEntries: true, isEnabled: false })).toBe('toggle-on');
    // After a failure with no cached entries, or explicit failure phase, clicking retries load.
    expect(decideStarlinkClick({ phase: 'failure', hasEntries: false, isEnabled: false })).toBe('load');
    expect(decideStarlinkClick({ phase: 'failure', hasEntries: true, isEnabled: false })).toBe('load');
  });

  it('classifies HTTP 403, timeout, and generic failures with cache preservation', () => {
    expect(resolveStarlinkFailure(new Error('HTTP 403 forbidden'), false)).toEqual({
      phase: 'failure',
      kind: 'forbidden',
      status: 403,
      keptPrevious: false,
    });
    const timeout = new Error('aborted');
    timeout.name = 'TimeoutError';
    expect(resolveStarlinkFailure(timeout, true)).toEqual({
      phase: 'cached',
      kind: 'timeout',
      status: null,
      keptPrevious: true,
    });
    expect(resolveStarlinkFailure(new Error('offline'), false)).toEqual({
      phase: 'failure',
      kind: 'other',
      status: null,
      keptPrevious: false,
    });
  });

  it('replays the latest catalog list when catalog changes during in-flight load', () => {
    const slot = createLatestSlot<string[]>();
    slot.set(['SAT-A']);
    const pending = resolveShellReplay({
      disposed: false,
      clientReady: false,
      isActive: true,
      pending: slot.get(),
      incoming: ['SAT-B', 'SAT-C'],
    });
    expect(pending).toEqual({ initPayload: null, nextPending: ['SAT-B', 'SAT-C'] });
    if (pending.nextPending) slot.set(pending.nextPending);

    const ready = resolveShellReplay({
      disposed: false,
      clientReady: true,
      isActive: true,
      pending: slot.take(),
    });
    expect(ready).toEqual({ initPayload: ['SAT-B', 'SAT-C'], nextPending: null });
    expect(slot.get()).toBeNull();
  });

  it('defers worker init if closed while loading and replays cleanly when reopened', () => {
    const slot = createLatestSlot<string[]>();
    slot.set(['SAT-1', 'SAT-2']);

    // Worker chunk resolves while user closed Starlink layer: keep pending, do not init.
    const whileClosed = resolveShellReplay({
      disposed: false,
      clientReady: true,
      isActive: false,
      pending: slot.get(),
    });
    expect(whileClosed).toEqual({ initPayload: null, nextPending: ['SAT-1', 'SAT-2'] });
    expect(
      shouldSkipShellRebuild({ sameList: true, clientReady: true, hasPending: true, isActive: false }),
    ).toBe(true);

    // User reopens Starlink with the same catalog list: must NOT skip rebuild.
    expect(
      shouldSkipShellRebuild({ sameList: true, clientReady: true, hasPending: true, isActive: true }),
    ).toBe(false);
    const onReopen = resolveShellReplay({
      disposed: false,
      clientReady: true,
      isActive: true,
      pending: slot.take(),
    });
    expect(onReopen).toEqual({ initPayload: ['SAT-1', 'SAT-2'], nextPending: null });
    expect(slot.get()).toBeNull();
  });

  it('retries cleanly after a transient failure even when the catalog list is unchanged', () => {
    const slot = createLatestSlot<string[]>();
    slot.set(['SAT-RETRY']);

    // Load failed -> clientReady is false, pending remains intact.
    const failed = resolveShellReplay({
      disposed: false,
      clientReady: false,
      isActive: true,
      pending: slot.get(),
    });
    expect(failed.nextPending).toEqual(['SAT-RETRY']);

    // Next active click/rebuild with the same list must proceed to retry loading.
    expect(
      shouldSkipShellRebuild({ sameList: true, clientReady: false, hasPending: true, isActive: true }),
    ).toBe(false);
    expect(
      shouldSkipShellRebuild({ sameList: true, clientReady: true, hasPending: false, isActive: true }),
    ).toBe(true);

    // Disposal always drops pending work.
    const disposed = resolveShellReplay({
      disposed: true,
      clientReady: true,
      isActive: true,
      pending: slot.get(),
    });
    expect(disposed).toEqual({ initPayload: null, nextPending: null });
  });
});
