import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadBundledEntries } from './helpers';

interface WorkerLike {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  postMessage: ReturnType<typeof vi.fn>;
}

const entries = loadBundledEntries();
const iss = entries.find((e) => e.noradId === 25544);
const other = entries.find((e) => e.noradId !== 25544);

async function loadScreeningWorker(): Promise<WorkerLike> {
  vi.resetModules();
  const selfMock: WorkerLike = {
    onmessage: null,
    postMessage: vi.fn(),
  };
  vi.stubGlobal('self', selfMock);
  await import('../src/orbit/screening.worker');
  return selfMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('screening.worker', () => {
  it('rejects density requests whose generation does not match density-init', async () => {
    const worker = await loadScreeningWorker();
    worker.onmessage?.({
      data: { type: 'density', id: 1, gen: 4, timeMs: Date.UTC(2026, 11, 1), starlinkLatLon: new Float32Array(0) },
    } as MessageEvent<unknown>);

    expect(worker.postMessage).toHaveBeenCalledTimes(1);
    const res = worker.postMessage.mock.calls[0][0];
    expect(res).toMatchObject({ type: 'density', id: 1, ok: false, error: 'density catalog not initialized' });
    expect(res.elapsedMs).toBeGreaterThanOrEqual(0);
  });

  it('initializes density catalog, filters non-finite starlink pairs, and bins cells', async () => {
    if (!iss || !other) throw new Error('missing fixtures');
    const worker = await loadScreeningWorker();
    worker.onmessage?.({
      data: { type: 'density-init', gen: 2, omms: [iss.omm, other.omm] },
    } as MessageEvent<unknown>);
    expect(worker.postMessage).not.toHaveBeenCalled();

    worker.onmessage?.({
      data: {
        type: 'density',
        id: 2,
        gen: 2,
        timeMs: iss.epochMs,
        starlinkLatLon: new Float32Array([10, 20, Number.NaN, 30, 40, Number.POSITIVE_INFINITY, -15, 110]),
      },
    } as MessageEvent<unknown>);

    const res = worker.postMessage.mock.calls[0][0];
    expect(res.type).toBe('density');
    expect(res.id).toBe(2);
    expect(res.ok).toBe(true);
    expect(res.loadedLength).toBe(2);
    expect(res.catalogCount).toBe(2);
    expect(res.starlinkReadyCount).toBe(2);
    expect(Array.isArray(res.cells)).toBe(true);
    expect(res.cells.length).toBeGreaterThan(0);
  });

  it('handles plan, forecast, and screen messages with structured ok responses', async () => {
    if (!iss || !other) throw new Error('missing fixtures');
    const worker = await loadScreeningWorker();
    const options = {
      startMs: iss.epochMs,
      hours: 2,
      minElevationDeg: 10,
      observer: { latDeg: 39.9075, lonDeg: 116.39723, altKm: 0.05 },
      mode: 'sky' as const,
      timeZone: 'UTC',
      lang: 'en' as const,
    };
    const item = { name: iss.name, noradId: iss.noradId, omm: iss.omm };

    worker.onmessage?.({ data: { type: 'plan', id: 3, items: [item], options } } as MessageEvent<unknown>);
    const planRes = worker.postMessage.mock.calls[0][0];
    expect(planRes).toMatchObject({ type: 'plan', id: 3, ok: true });
    expect(planRes.plan).toBeTruthy();

    worker.onmessage?.({ data: { type: 'forecast', id: 4, item, options } } as MessageEvent<unknown>);
    const forecastRes = worker.postMessage.mock.calls[1][0];
    expect(forecastRes).toMatchObject({ type: 'forecast', id: 4, ok: true });
    expect(forecastRes.forecast).toBeTruthy();

    worker.onmessage?.({
      data: {
        type: 'screen',
        id: 5,
        primary: item,
        pool: [{ name: other.name, noradId: other.noradId, omm: other.omm }],
        options: { startMs: iss.epochMs, hours: 1, thresholdKm: 50 },
      },
    } as MessageEvent<unknown>);
    const screenRes = worker.postMessage.mock.calls[2][0];
    expect(screenRes).toMatchObject({ type: 'screen', id: 5, ok: true, poolLength: 1 });
    expect(screenRes.report).toBeTruthy();
  });
});
