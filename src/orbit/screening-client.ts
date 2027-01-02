import type { RunScreeningOptions, ScreenInputObject, ScreenReport } from './screening';
import type { DensityCell } from './density';
import type { Omm } from '../types';
import type { ObservationPlan } from './plan';
import type { PlanInputItem, RunPlanOptions } from './plan-run';
import type { PassForecast } from './passes';

export interface ScreeningResult {
  report: ScreenReport;
  poolLength: number;
  elapsedMs: number;
  viaWorker: boolean;
}

interface Pending {
  resolve: (result: ScreeningResult) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface DensityResult {
  cells: DensityCell[];
  catalogCount: number;
  loadedLength: number;
  starlinkReadyCount: number;
  elapsedMs: number;
  viaWorker: boolean;
}

export interface PlanResult {
  plan: ObservationPlan;
  elapsedMs: number;
  viaWorker: boolean;
}

interface PlanPending {
  resolve: (result: PlanResult) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface ForecastResult {
  forecast: PassForecast;
  elapsedMs: number;
  viaWorker: boolean;
}

interface ForecastPending {
  resolve: (result: ForecastResult) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface DensityPending {
  resolve: (result: DensityResult) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** Runs approach screening in a worker so the globe thread keeps drawing. */
export class ScreeningClient {
  private worker: Worker | null = null;
  private failed = false;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly densityPending = new Map<number, DensityPending>();
  private readonly planPending = new Map<number, PlanPending>();
  private readonly forecastPending = new Map<number, ForecastPending>();
  private densityGen = -1;

  constructor() {
    try {
      this.worker = new Worker(new URL('./screening.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      this.failed = true;
      return;
    }
    this.worker.onmessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        id: number;
        ok: boolean;
        report?: ScreenReport;
        poolLength?: number;
        cells?: DensityCell[];
        plan?: ObservationPlan;
        forecast?: PassForecast;
        catalogCount?: number;
        loadedLength?: number;
        starlinkReadyCount?: number;
        elapsedMs?: number;
        error?: string;
      };
      if (data.type === 'plan') {
        const pending = this.planPending.get(data.id);
        if (!pending) return;
        this.planPending.delete(data.id);
        clearTimeout(pending.timer);
        if (data.ok && data.plan) {
          pending.resolve({ plan: data.plan, elapsedMs: data.elapsedMs ?? 0, viaWorker: true });
        } else {
          pending.reject(new Error(data.error || 'plan worker failed'));
        }
        return;
      }
      if (data.type === 'forecast') {
        const pending = this.forecastPending.get(data.id);
        if (!pending) return;
        this.forecastPending.delete(data.id);
        clearTimeout(pending.timer);
        if (data.ok && data.forecast) {
          pending.resolve({ forecast: data.forecast, elapsedMs: data.elapsedMs ?? 0, viaWorker: true });
        } else {
          pending.reject(new Error(data.error || 'forecast worker failed'));
        }
        return;
      }
      if (data.type === 'density') {
        const pending = this.densityPending.get(data.id);
        if (!pending) return;
        this.densityPending.delete(data.id);
        clearTimeout(pending.timer);
        if (data.ok && data.cells) {
          pending.resolve({
            cells: data.cells,
            catalogCount: data.catalogCount ?? 0,
            loadedLength: data.loadedLength ?? 0,
            starlinkReadyCount: data.starlinkReadyCount ?? 0,
            elapsedMs: data.elapsedMs ?? 0,
            viaWorker: true,
          });
        } else {
          pending.reject(new Error(data.error || 'density worker failed'));
        }
        return;
      }
      const pending = this.pending.get(data.id);
      if (!pending) return;
      this.pending.delete(data.id);
      clearTimeout(pending.timer);
      if (data.ok && data.report) {
        pending.resolve({
          report: data.report,
          poolLength: data.poolLength ?? 0,
          elapsedMs: data.elapsedMs ?? 0,
          viaWorker: true,
        });
      } else {
        pending.reject(new Error(data.error || 'screening worker failed'));
      }
    };
    this.worker.onerror = () => {
      this.failed = true;
      for (const pending of this.pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error('screening worker failed'));
      }
      this.pending.clear();
      for (const pending of this.densityPending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error('density worker failed'));
      }
      this.densityPending.clear();
      for (const pending of this.planPending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error('plan worker failed'));
      }
      this.planPending.clear();
      for (const pending of this.forecastPending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error('forecast worker failed'));
      }
      this.forecastPending.clear();
    };
  }

  get available(): boolean {
    return !!this.worker && !this.failed;
  }

  request(primary: ScreenInputObject, pool: ScreenInputObject[], options: RunScreeningOptions): Promise<ScreeningResult> {
    if (!this.worker || this.failed) return Promise.reject(new Error('screening worker unavailable'));
    const id = this.nextId;
    this.nextId += 1;
    return new Promise<ScreeningResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('screening worker timed out'));
      }, 60_000);
      this.pending.set(id, { resolve, reject, timer });
      this.worker?.postMessage({ type: 'screen', id, primary, pool, options });
    });
  }

  /**
   * Density binning in the worker. Catalog element sets are sent once per
   * catalog generation; later calls for the same generation pass omms=null.
   */
  density(gen: number, omms: Omm[] | null, timeMs: number, starlinkLatLon: Float32Array): Promise<DensityResult> {
    if (!this.worker || this.failed) return Promise.reject(new Error('density worker unavailable'));
    if (gen !== this.densityGen) {
      if (!omms) return Promise.reject(new Error('density catalog not initialized'));
      this.worker.postMessage({ type: 'density-init', gen, omms });
      this.densityGen = gen;
    }
    const id = this.nextId;
    this.nextId += 1;
    return new Promise<DensityResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.densityPending.delete(id);
        reject(new Error('density worker timed out'));
      }, 60_000);
      this.densityPending.set(id, { resolve, reject, timer });
      this.worker?.postMessage({ type: 'density', id, gen, timeMs, starlinkLatLon });
    });
  }

  /** Observation plan in the worker; rejects when unavailable so callers can fall back. */
  plan(items: PlanInputItem[], options: RunPlanOptions): Promise<PlanResult> {
    if (!this.worker || this.failed) return Promise.reject(new Error('plan worker unavailable'));
    const id = this.nextId;
    this.nextId += 1;
    return new Promise<PlanResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.planPending.delete(id);
        reject(new Error('plan worker timed out'));
      }, 120_000);
      this.planPending.set(id, { resolve, reject, timer });
      this.worker?.postMessage({ type: 'plan', id, items, options });
    });
  }

  /** Single-satellite pass forecast in the worker; rejects when unavailable. */
  forecast(item: PlanInputItem, options: RunPlanOptions): Promise<ForecastResult> {
    if (!this.worker || this.failed) return Promise.reject(new Error('forecast worker unavailable'));
    const id = this.nextId;
    this.nextId += 1;
    return new Promise<ForecastResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.forecastPending.delete(id);
        reject(new Error('forecast worker timed out'));
      }, 120_000);
      this.forecastPending.set(id, { resolve, reject, timer });
      this.worker?.postMessage({ type: 'forecast', id, item, options });
    });
  }

  dispose(): void {
    const error = new Error('screening worker disposed');
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    for (const pending of this.densityPending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    for (const pending of this.planPending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    for (const pending of this.forecastPending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
    this.densityPending.clear();
    this.planPending.clear();
    this.forecastPending.clear();
    this.worker?.terminate();
    this.worker = null;
    this.failed = true;
  }
}
