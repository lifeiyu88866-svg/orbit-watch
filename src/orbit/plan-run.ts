import type { Omm, PassMode } from '../types';
import { asNumber, periodMinutes } from './metrics';
import { predictPasses, type ObserverSite } from './passes';
import { formatPlanAssumptions, observationPlan, type ObservationPlan } from './plan';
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

interface PlanRunLocale {
  computed: (ms: string, viaWorker: boolean) => string;
  visibleOnly: (shown: number, total: number) => string;
  cap: (total: number) => string;
  watchCap: (requested: number) => string;
  empty: string;
}

const PLAN_RUN_LOCALES: Record<string, PlanRunLocale> = {
  en: {
    computed: (ms, w) => `Computed in ${ms} ms (${w ? 'worker' : 'main-thread fallback'}).`,
    visibleOnly: (s, t) => `Likely visible only: ${s} of ${t} passes.`,
    cap: (n) => `${n} passes found; showing the first 12.`,
    watchCap: (n) => `${n} watched; computing the first 20.`,
    empty: 'No pass in this window.',
  },
  zh: {
    computed: (ms, w) => `计算耗时 ${ms} ms（${w ? 'Worker' : '主线程回退'}）。`,
    visibleOnly: (s, t) => `只显示可能可见：${s}/${t} 次。`,
    cap: (n) => `共 ${n} 次过境，下面只显示最早的 12 次。`,
    watchCap: (n) => `收藏共 ${n} 颗，只计算前 20 颗。`,
    empty: '这个窗口里没有过境。',
  },
  ja: {
    computed: (ms, w) => `計算時間 ${ms} ms（${w ? 'Worker' : 'メインスレッド予備'}）。`,
    visibleOnly: (s, t) => `可視見込みのみ：${s}/${t} 件。`,
    cap: (n) => `${n} 件の通過が見つかりました。最初の 12 件を表示します。`,
    watchCap: (n) => `ウォッチリスト ${n} 件のうち最初の 20 件を計算します。`,
    empty: 'このウィンドウ内に通過はありません。',
  },
  ko: {
    computed: (ms, w) => `계산 시간 ${ms} ms(${w ? 'Worker' : '메인 스레드 대체'}).`,
    visibleOnly: (s, t) => `관측 가능만 표시: ${s}/${t}회.`,
    cap: (n) => `통과 ${n}회를 찾았습니다. 처음 12회를 표시합니다.`,
    watchCap: (n) => `관심 목록 ${n}개 중 처음 20개만 계산합니다.`,
    empty: '이 구간에 통과가 없습니다.',
  },
  ru: {
    computed: (ms, w) => `Вычислено за ${ms} мс (${w ? 'Worker' : 'резервный поток'}).`,
    visibleOnly: (s, t) => `Только вероятно видимые: ${s} из ${t}.`,
    cap: (n) => `Найдено пролётов: ${n}; показаны первые 12.`,
    watchCap: (n) => `В избранном ${n}; рассчитываются первые 20.`,
    empty: 'В этом окне пролётов нет.',
  },
  es: {
    computed: (ms, w) => `Calculado en ${ms} ms (${w ? 'worker' : 'hilo principal'}).`,
    visibleOnly: (s, t) => `Solo probablemente visibles: ${s} de ${t} pasos.`,
    cap: (n) => `${n} pasos hallados; mostrando los primeros 12.`,
    watchCap: (n) => `${n} en seguimiento; calculando los primeros 20.`,
    empty: 'Sin pasos en esta ventana.',
  },
  pt: {
    computed: (ms, w) => `Calculado em ${ms} ms (${w ? 'worker' : 'thread principal'}).`,
    visibleOnly: (s, t) => `Apenas provavelmente visíveis: ${s} de ${t} passagens.`,
    cap: (n) => `${n} passagens encontradas; mostrando as 12 primeiras.`,
    watchCap: (n) => `${n} acompanhados; calculando os primeiros 20.`,
    empty: 'Nenhuma passagem nesta janela.',
  },
  fr: {
    computed: (ms, w) => `Calculé en ${ms} ms (${w ? 'worker' : 'thread principal'}).`,
    visibleOnly: (s, t) => `Probablement visibles uniquement : ${s} sur ${t} passages.`,
    cap: (n) => `${n} passages trouvés ; affichage des 12 premiers.`,
    watchCap: (n) => `${n} suivis ; calcul des 20 premiers.`,
    empty: 'Aucun passage dans cette fenêtre.',
  },
};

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
  const copy = PLAN_RUN_LOCALES[lang] ?? PLAN_RUN_LOCALES.en;
  const visibleRows = visibleOnly ? plan.rows.filter((row) => row.visibleLikely) : plan.rows;
  const rows = visibleRows.slice(0, 12).map((row) => {
    const when = row.riseMs == null ? '—' : formatInstant(row.riseMs, timeZone).local ?? formatUtc(row.riseMs);
    const vis = row.visibleLikely ? labels.visibleLikely : !row.sunlit ? labels.eclipsed : labels.daylight;
    return `${row.name} · ${row.noradId} · ${row.origin} · epoch ${formatUtc(row.epochMs)} · rise ${when} · max el ${formatNumber(row.maxElevationDeg, 1)}° · ${row.durationSec == null ? '—' : formatDuration(row.durationSec)} · ${vis}`;
  });
  const head = [
    ...formatPlanAssumptions(lang, plan.observerLabel, plan.mode, plan.windowHours, plan.minElevationDeg),
    copy.computed(formatNumber(elapsedMs, 0), viaWorker),
  ];
  if (visibleOnly) {
    head.push(copy.visibleOnly(visibleRows.length, plan.rows.length));
  }
  if (visibleRows.length > 12) {
    head.push(copy.cap(visibleRows.length));
  }
  if (requestedCount > computedCount) {
    head.push(copy.watchCap(requestedCount));
  }
  return {
    text: [...head, rows.length ? rows.join('\n') : copy.empty].join('\n'),
    visibleRows,
  };
}
