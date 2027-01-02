import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CityFile } from '../src/data/cities';

interface WorkerLike {
  location: { origin: string };
  onmessage: ((event: MessageEvent<{ id: number; url: string }>) => Promise<void> | void) | null;
  postMessage: ReturnType<typeof vi.fn>;
}

async function loadCitiesWorker(fetchImpl: typeof fetch): Promise<WorkerLike> {
  vi.resetModules();
  const selfMock: WorkerLike = {
    location: { origin: 'https://orbit.example' },
    onmessage: null,
    postMessage: vi.fn(),
  };
  vi.stubGlobal('self', selfMock);
  vi.stubGlobal('fetch', fetchImpl);
  await import('../src/data/cities.worker');
  return selfMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('cities.worker', () => {
  it('resolves relative URLs against self.location.origin and posts a structured index', async () => {
    const doc: CityFile = {
      retrieved: '2026-12-01',
      url: 'https://orbit.example/data/cities.json',
      cities: [
        [1816670, 'Beijing', 'Beijing', 'CN', 39.9075, 116.39723, 18960744, 'Asia/Shanghai', 43, ['北京']],
      ],
    };
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => doc }) as Response);
    const worker = await loadCitiesWorker(fetchMock);
    await worker.onmessage?.({ data: { id: 7, url: '/data/cities.json' } } as MessageEvent<{ id: number; url: string }>);

    expect(fetchMock).toHaveBeenCalledWith('https://orbit.example/data/cities.json');
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
    const payload = worker.postMessage.mock.calls[0][0];
    expect(payload.id).toBe(7);
    expect(payload.ok).toBe(true);
    expect(payload.index.cities).toHaveLength(1);
    expect(payload.index.cities[0].name).toBe('Beijing');
    expect(payload.index.retrieved).toBe('2026-12-01');
  });

  it('posts a structured error for non-OK HTTP responses', async () => {
    const fetchMock = vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) }) as Response);
    const worker = await loadCitiesWorker(fetchMock);
    await worker.onmessage?.({ data: { id: 8, url: '/data/cities.json' } } as MessageEvent<{ id: number; url: string }>);

    expect(worker.postMessage).toHaveBeenCalledWith({
      id: 8,
      ok: false,
      error: 'City catalog HTTP 503',
    });
  });

  it('falls back to a default message when a non-Error value is thrown', async () => {
    const fetchMock = vi.fn(async () => {
      throw 'boom';
    });
    const worker = await loadCitiesWorker(fetchMock);
    await worker.onmessage?.({ data: { id: 9, url: '/data/cities.json' } } as MessageEvent<{ id: number; url: string }>);

    expect(worker.postMessage).toHaveBeenCalledWith({
      id: 9,
      ok: false,
      error: 'city index failed',
    });
  });
});
