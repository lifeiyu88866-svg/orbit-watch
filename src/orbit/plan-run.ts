import type { Omm, PassMode } from '../types';
import { asNumber, periodMinutes } from './metrics';
import { predictPasses, type ObserverSite } from './passes';
import { observationPlan, type ObservationPlan } from './plan';
import { satrecFromOmm } from './propagate';

export interface PlanInputItem {
  noradId: number;
  name: string;
  origin: string;
  epochMs: number;
  omm: Omm;
}

export interface RunPlanOptions {
  lang?: 'en' | 'zh';
  observer: ObserverSite;
  observerLabel: string | null;
  startMs: number;
  windowHours: number;
  mode: PassMode;
  minElevationDeg: number;
  radiusKm: number;
}

/**
 * Full observation-plan pipeline: predict geometric passes per satellite,
 * then assemble the plan. Shared by the worker and the main-thread fallback.
 */
export function runPlan(items: PlanInputItem[], options: RunPlanOptions): ObservationPlan {
  const planItems = items.flatMap((item) => {
    const period = periodMinutes(asNumber(item.omm.MEAN_MOTION));
    const forecast = predictPasses({
      satrec: satrecFromOmm(item.omm),
      observer: options.observer,
      start: new Date(options.startMs),
      windowHours: options.windowHours,
      mode: options.mode,
      minElevationDeg: options.minElevationDeg,
      radiusKm: options.radiusKm,
      periodMin: Number.isFinite(period) ? period : 90,
    });
    if (!forecast.ok) return [];
    return [{
      noradId: item.noradId,
      name: item.name,
      origin: item.origin,
      epochMs: item.epochMs,
      ageHours: (options.startMs - item.epochMs) / 3_600_000,
      passes: forecast.passes,
    }];
  });
  return observationPlan({
    observerLabel: options.observerLabel,
    nowMs: options.startMs,
    windowHours: options.windowHours,
    minElevationDeg: options.minElevationDeg,
    mode: options.mode,
    items: planItems,
    lang: options.lang,
  });
}

import type { PassForecast } from './passes';

/** Single-satellite pass forecast; same options shape as the plan. */
export function runForecast(item: PlanInputItem, options: RunPlanOptions): PassForecast {
  const period = periodMinutes(asNumber(item.omm.MEAN_MOTION));
  return predictPasses({
    satrec: satrecFromOmm(item.omm),
    observer: options.observer,
    start: new Date(options.startMs),
    windowHours: options.windowHours,
    mode: options.mode,
    minElevationDeg: options.minElevationDeg,
    radiusKm: options.radiusKm,
    periodMin: Number.isFinite(period) ? period : 90,
  });
}
