import { runScreening, type RunScreeningOptions, type ScreenInputObject } from './screening';
import { binDensity } from './density';
import { runForecast, runPlan, type PlanInputItem, type RunPlanOptions } from './plan-run';
import { propagateState, satrecFromOmm } from './propagate';
import type { Omm } from '../types';
import { gstime, type SatRec } from './sgp4';

interface ScreenRequest {
  type: 'screen';
  id: number;
  primary: ScreenInputObject;
  pool: ScreenInputObject[];
  options: RunScreeningOptions;
}

interface DensityInit {
  type: 'density-init';
  gen: number;
  omms: Omm[];
}

interface DensityRequest {
  type: 'density';
  id: number;
  gen: number;
  timeMs: number;
  starlinkLatLon: Float32Array;
}

interface PlanRequest {
  type: 'plan';
  id: number;
  items: PlanInputItem[];
  options: RunPlanOptions;
}

interface ForecastRequest {
  type: 'forecast';
  id: number;
  item: PlanInputItem;
  options: RunPlanOptions;
}

let densityGen = -1;
let densityRecords: SatRec[] = [];

self.onmessage = (event: MessageEvent<ScreenRequest | DensityInit | DensityRequest | PlanRequest | ForecastRequest>) => {
  const message = event.data;
  if (message.type === 'density-init') {
    densityGen = message.gen;
    densityRecords = message.omms.map((omm) => satrecFromOmm(omm));
    return;
  }
  if (message.type === 'density') {
    const started = performance.now();
    try {
      if (message.gen !== densityGen) throw new Error('density catalog not initialized');
      const date = new Date(message.timeMs);
      const gmst = gstime(date);
      const positions: { lat: number; lon: number }[] = [];
      for (const record of densityRecords) {
        const state = propagateState(record, date, gmst);
        if (state) positions.push({ lat: state.latDeg, lon: state.lonDeg });
      }
      const catalogCount = positions.length;
      let starlinkReadyCount = 0;
      for (let i = 0; i + 1 < message.starlinkLatLon.length; i += 2) {
        const lat = message.starlinkLatLon[i];
        const lon = message.starlinkLatLon[i + 1];
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        starlinkReadyCount += 1;
        positions.push({ lat, lon });
      }
      self.postMessage({
        type: 'density',
        id: message.id,
        ok: true,
        cells: binDensity(positions),
        catalogCount,
        loadedLength: densityRecords.length,
        starlinkReadyCount,
        elapsedMs: performance.now() - started,
      });
    } catch (error) {
      self.postMessage({
        type: 'density',
        id: message.id,
        ok: false,
        error: error instanceof Error ? error.message : 'density failed',
        elapsedMs: performance.now() - started,
      });
    }
    return;
  }
  if (message.type === 'plan') {
    const started = performance.now();
    try {
      const plan = runPlan(message.items, message.options);
      self.postMessage({ type: 'plan', id: message.id, ok: true, plan, elapsedMs: performance.now() - started });
    } catch (error) {
      self.postMessage({
        type: 'plan',
        id: message.id,
        ok: false,
        error: error instanceof Error ? error.message : 'plan failed',
        elapsedMs: performance.now() - started,
      });
    }
    return;
  }
  if (message.type === 'forecast') {
    const started = performance.now();
    try {
      const forecast = runForecast(message.item, message.options);
      self.postMessage({ type: 'forecast', id: message.id, ok: true, forecast, elapsedMs: performance.now() - started });
    } catch (error) {
      self.postMessage({
        type: 'forecast',
        id: message.id,
        ok: false,
        error: error instanceof Error ? error.message : 'forecast failed',
        elapsedMs: performance.now() - started,
      });
    }
    return;
  }
  const { id, primary, pool, options } = message;
  const started = performance.now();
  try {
    const { report, poolLength } = runScreening(primary, pool, options);
    self.postMessage({ type: 'screen', id, ok: true, report, poolLength, elapsedMs: performance.now() - started });
  } catch (error) {
    self.postMessage({
      type: 'screen',
      id,
      ok: false,
      error: error instanceof Error ? error.message : 'screening failed',
      elapsedMs: performance.now() - started,
    });
  }
};
