import type { Omm } from '../types';

export interface ShellPositions {
  timeMs: number;
  elapsedMs: number;
  count: number;
  lat: Float32Array;
  lon: Float32Array;
  alt: Float32Array;
  xyz: Float32Array;
}

/** SGP4 for the whole Starlink set runs in a worker so the globe thread keeps drawing. */
export class ShellClient {
  private worker: Worker | null = null;
  private ready = false;
  private busy = false;
  private discard = false;
  private pending: number | null = null;
  private failed = false;
  onPositions: ((positions: ShellPositions) => void) | null = null;
  onReady: ((count: number, elapsedMs: number) => void) | null = null;
  onError: ((message: string) => void) | null = null;

  constructor(private readonly active: () => boolean = () => true) {
    try {
      this.worker = new Worker(new URL('./shell.worker.ts', import.meta.url), { type: 'module' });
    } catch (error) {
      this.failed = true;
      this.onError?.(error instanceof Error ? error.message : 'Worker unavailable');
      return;
    }
    this.worker.onmessage = (event: MessageEvent) => {
      // A dialog can open between frames, before a ready/positions reply flushes the queue.
      if (!this.active()) this.cancel();
      const data = event.data as { type: string; count?: number; elapsedMs?: number; timeMs?: number; lat?: Float32Array; lon?: Float32Array; alt?: Float32Array; xyz?: Float32Array };
      if (data.type === 'ready') {
        this.ready = true;
        this.busy = false;
        this.onReady?.(data.count ?? 0, data.elapsedMs ?? 0);
        this.flush();
        return;
      }
      if (data.type === 'positions' && data.lat && data.lon && data.alt && data.xyz) {
        this.busy = false;
        if (!this.discard) this.onPositions?.({
          timeMs: data.timeMs ?? 0,
          elapsedMs: data.elapsedMs ?? 0,
          count: data.count ?? data.lat.length,
          lat: data.lat,
          lon: data.lon,
          alt: data.alt,
          xyz: data.xyz,
        });
        this.flush();
      }
    };
    this.worker.onerror = () => {
      this.failed = true;
      this.onError?.('Starlink worker failed. Positions stay on the last good update.');
    };
  }

  get available(): boolean {
    return !!this.worker && !this.failed;
  }

  init(omms: Omm[]): void {
    if (!this.worker) return;
    this.cancel();
    this.ready = false;
    this.worker.postMessage({ type: 'init', omms });
  }

  request(timeMs: number): void {
    this.pending = timeMs;
    this.flush();
  }

  cancel(): void {
    this.pending = null;
    // Keep the single in-flight slot busy until its reply, even if the view reopens.
    this.discard = true;
  }

  private flush(): void {
    if (!this.worker || !this.ready || this.busy || this.pending == null) return;
    const timeMs = this.pending;
    this.pending = null;
    this.discard = false;
    this.busy = true;
    this.worker.postMessage({ type: 'propagate', timeMs });
  }

  dispose(): void {
    this.cancel();
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
    this.busy = false;
    this.failed = true;
  }
}
