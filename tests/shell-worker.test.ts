import { afterEach, describe, expect, it, vi } from 'vitest';
import { latLonAltToScene } from '../src/orbit/geo';
import { propagateState, satrecFromOmm } from '../src/orbit/propagate';
import { gstime } from '../src/orbit/sgp4';
import { loadBundledEntries } from './helpers';

interface WorkerLike {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  postMessage: ReturnType<typeof vi.fn>;
}

const entries = loadBundledEntries();
const iss = entries.find((e) => e.noradId === 25544);

async function loadShellWorker(): Promise<WorkerLike> {
  vi.resetModules();
  const selfMock: WorkerLike = {
    onmessage: null,
    postMessage: vi.fn(),
  };
  vi.stubGlobal('self', selfMock);
  await import('../src/orbit/shell.worker');
  return selfMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('shell.worker', () => {
  it('initializes records, propagates exact scene coordinates, and transfers all 4 Float32Array buffers', async () => {
    if (!iss) throw new Error('missing ISS fixture');
    const worker = await loadShellWorker();

    worker.onmessage?.({ data: { type: 'init', omms: [iss.omm] } } as MessageEvent<unknown>);
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
    const ready = worker.postMessage.mock.calls[0][0];
    expect(ready).toMatchObject({ type: 'ready', count: 1 });
    expect(ready.elapsedMs).toBeGreaterThanOrEqual(0);

    const timeMs = iss.epochMs;
    worker.onmessage?.({ data: { type: 'propagate', timeMs } } as MessageEvent<unknown>);
    expect(worker.postMessage).toHaveBeenCalledTimes(2);
    const [msg, opts] = worker.postMessage.mock.calls[1];
    expect(msg.type).toBe('positions');
    expect(msg.timeMs).toBe(timeMs);
    expect(msg.count).toBe(1);
    expect(opts.transfer).toEqual([msg.lat.buffer, msg.lon.buffer, msg.alt.buffer, msg.xyz.buffer]);

    const date = new Date(timeMs);
    const expected = propagateState(satrecFromOmm(iss.omm), date, gstime(date));
    if (!expected) throw new Error('expected valid ISS propagation');
    const scene = latLonAltToScene(expected.latDeg, expected.lonDeg, expected.altKm);
    expect(msg.lat[0]).toBeCloseTo(expected.latDeg, 4);
    expect(msg.lon[0]).toBeCloseTo(expected.lonDeg, 4);
    expect(msg.alt[0]).toBeCloseTo(expected.altKm, 3);
    expect(msg.xyz[0]).toBeCloseTo(scene.x, 4);
    expect(msg.xyz[1]).toBeCloseTo(scene.y, 4);
    expect(msg.xyz[2]).toBeCloseTo(scene.z, 4);
  });

  it('handles empty init and unknown message types cleanly', async () => {
    const worker = await loadShellWorker();
    worker.onmessage?.({ data: { type: 'noop' } } as MessageEvent<unknown>);
    expect(worker.postMessage).not.toHaveBeenCalled();

    worker.onmessage?.({ data: { type: 'init' } } as MessageEvent<unknown>);
    expect(worker.postMessage.mock.calls[0][0]).toMatchObject({ type: 'ready', count: 0 });

    worker.onmessage?.({ data: { type: 'propagate', timeMs: 1_700_000_000_000 } } as MessageEvent<unknown>);
    const res = worker.postMessage.mock.calls[1][0];
    expect(res.count).toBe(0);
    expect(res.lat.length).toBe(0);
    expect(res.xyz.length).toBe(0);
  });
});
