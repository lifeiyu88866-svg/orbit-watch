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
  lang?: string;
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

export interface PlanReportFormatOptions {
  plan: ObservationPlan;
  visibleOnly: boolean;
  requestedCount: number;
  computedCount: number;
  elapsedMs: number;
  viaWorker: boolean;
  lang: string;
  timeZone: string | null;
  labels: { visibleLikely: string; eclipsed: string; daylight: string };
  formatUtc: (ms: number) => string;
  formatInstant: (ms: number, tz: string | null) => { utc: string; local: string | null };
  formatNumber: (value: number, digits: number) => string;
  formatDuration: (sec: number) => string;
}

export function formatPlanReport(options: PlanReportFormatOptions): {
  text: string;
  visibleRows: ObservationPlan['rows'];
} {
  const {
    plan,
    visibleOnly,
    requestedCount,
    computedCount,
    elapsedMs,
    viaWorker,
    lang,
    timeZone,
    labels,
    formatUtc,
    formatInstant,
    formatNumber,
    formatDuration,
  } = options;
  const zh = lang === 'zh';
  const visibleRows = visibleOnly ? plan.rows.filter((row) => row.visibleLikely) : plan.rows;
  const rows = visibleRows.slice(0, 12).map((row) => {
    const when = row.riseMs == null ? '—' : formatInstant(row.riseMs, timeZone).local ?? formatUtc(row.riseMs);
    const vis = row.visibleLikely ? labels.visibleLikely : !row.sunlit ? labels.eclipsed : labels.daylight;
    return `${row.name} · ${row.noradId} · ${row.origin} · epoch ${formatUtc(row.epochMs)} · rise ${when} · max el ${formatNumber(row.maxElevationDeg, 1)}° · ${row.durationSec == null ? '—' : formatDuration(row.durationSec)} · ${vis}`;
  });
  const head = [
    ...plan.assumptions,
    zh
      ? `计算耗时 ${formatNumber(elapsedMs, 0)} ms（${viaWorker ? 'Worker' : '主线程回退'}）。`
      : `Computed in ${formatNumber(elapsedMs, 0)} ms (${viaWorker ? 'worker' : 'main-thread fallback'}).`,
  ];
  if (visibleOnly) {
    head.push(
      zh
        ? `只显示可能可见：${visibleRows.length}/${plan.rows.length} 次。`
        : `Likely visible only: ${visibleRows.length} of ${plan.rows.length} passes.`,
    );
  }
  if (visibleRows.length > 12) {
    head.push(
      zh
        ? `共 ${visibleRows.length} 次过境，下面只显示最早的 12 次。`
        : `${visibleRows.length} passes found; showing the first 12.`,
    );
  }
  if (requestedCount > computedCount) {
    head.push(
      zh
        ? `收藏共 ${requestedCount} 颗，只计算前 20 颗。`
        : `${requestedCount} watched; computing the first 20.`,
    );
  }
  return {
    text: [...head, rows.length ? rows.join('\n') : zh ? '这个窗口里没有过境。' : 'No pass in this window.'].join('\n'),
    visibleRows,
  };
}
