import { propagate, type SatRec } from './sgp4';
import { isVec, satrecFromOmm } from './propagate';
import type { Omm } from '../types';

export interface ScreenObject {
  id: number;
  name: string;
  satrec: SatRec;
  epochMs: number;
}

export interface ScreenOptions {
  lang?: string;
  startMs: number;
  windowMinutes: number;
  stepSec: number;
  thresholdKm: number;
  refineStepSec?: number;
}

export interface ApproachEvent {
  aId: number;
  bId: number;
  aName: string;
  bName: string;
  tMs: number;
  missKm: number;
  stepSec: number;
  refined: boolean;
  aEpochMs: number;
  bEpochMs: number;
  aAgeHours: number;
  bAgeHours: number;
}

export interface ScreenReport {
  kind: 'screening';
  notAWarning: true;
  thresholdKm: number;
  windowMinutes: number;
  stepSec: number;
  refineStepSec: number;
  startMs: number;
  primaryId: number;
  compared: number;
  events: ApproachEvent[];
  notes: string[];
}

interface Vec {
  x: number;
  y: number;
  z: number;
}

function eci(satrec: SatRec, date: Date): Vec | null {
  const pv = propagate(satrec, date);
  if (!pv || !isVec(pv.position) || satrec.error) return null;
  return pv.position;
}

function miss(a: Vec, b: Vec): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export interface ScreenCandidateOptions {
  startMs: number;
  windowMinutes: number;
  /** Coarse sampling step for ranking candidates, in seconds. */
  coarseStepSec?: number;
  limit: number;
}

/**
 * Pick the `limit` objects that come closest to the primary during the window,
 * ranked by their smallest ECI separation on a coarse sample grid. This keeps
 * the detailed screen on the most relevant objects instead of whichever happen
 * to sit first in the catalog. Objects that cannot be propagated at any sample
 * are dropped. The ranking is a coarse minimum, not a closest-approach time.
 */
export function selectScreenCandidates(
  primary: ScreenObject,
  others: ScreenObject[],
  options: ScreenCandidateOptions,
): ScreenObject[] {
  const limit = Math.max(0, Math.floor(options.limit));
  if (limit === 0) return [];
  const coarseStepSec = Math.max(1, options.coarseStepSec ?? 600);
  const startMs = options.startMs;
  const endMs = startMs + options.windowMinutes * 60_000;
  const times: number[] = [];
  for (let t = startMs; t <= endMs; t += coarseStepSec * 1000) times.push(t);
  if (times[times.length - 1] !== endMs) times.push(endMs);
  const primaryPositions = times.map((t) => eci(primary.satrec, new Date(t)));
  const ranked: { item: ScreenObject; coarseMinKm: number }[] = [];
  for (const other of others) {
    if (other.id === primary.id) continue;
    let best = Number.POSITIVE_INFINITY;
    for (let i = 0; i < times.length; i += 1) {
      const a = primaryPositions[i];
      if (!a) continue;
      const b = eci(other.satrec, new Date(times[i]));
      if (!b) continue;
      const distance = miss(a, b);
      if (distance < best) best = distance;
    }
    if (Number.isFinite(best)) ranked.push({ item: other, coarseMinKm: best });
  }
  ranked.sort((a, b) => a.coarseMinKm - b.coarseMinKm || a.item.id - b.item.id);
  return ranked.slice(0, limit).map((row) => row.item);
}

/** Minimum 3D separation of one satellite against others. This is a screen, not a conjunction assessment. */
export function screenApproaches(primary: ScreenObject, others: ScreenObject[], options: ScreenOptions): ScreenReport {
  const stepSec = Math.max(1, options.stepSec);
  const refineStepSec = Math.max(1, Math.min(options.refineStepSec ?? Math.max(1, stepSec / 4), stepSec));
  const thresholdKm = options.thresholdKm;
  const startMs = options.startMs;
  const endMs = startMs + options.windowMinutes * 60_000;
  const notes = options.lang === 'zh'
    ? [
        '这是潜在接近的筛查，不是精确碰撞预警。',
        'TLE/GP 数据没有协方差，不计算碰撞概率。',
        `阈值 ${thresholdKm} km。窗口 ${options.windowMinutes} 分钟，自 ${new Date(startMs).toISOString()} 起。`,
        `最近距离是每 ${stepSec} 秒采样、候选附近再每 ${refineStepSec} 秒采样得到的最小三维间距，不是连续的最接近时刻。`,
        '每行列出该目标所用根数的历元，以及窗口开始时该历元的年龄。',
      ]
    : [
        'This is a screening of potential approaches, not a precise collision warning.',
        'TLE/GP data has no covariance. No collision probability is computed.',
        `Threshold ${thresholdKm} km. Window ${options.windowMinutes} min from ${new Date(startMs).toISOString()}.`,
        `Miss distance is the smallest 3D separation among samples every ${stepSec} s, then every ${refineStepSec} s around a candidate. It is not a continuous time of closest approach.`,
        'Each row lists the element epoch used for that object and how old that epoch is at the start of the window.',
      ];
  const events: ApproachEvent[] = [];
  const peers = others.filter((item) => item.id !== primary.id);
  // Propagate the primary once per sample time, not once per peer per sample.
  const sampleTimes: number[] = [];
  for (let t = startMs; t <= endMs; t += stepSec * 1000) sampleTimes.push(t);
  const primaryPositions = sampleTimes.map((t) => eci(primary.satrec, new Date(t)));
  const refineCache = new Map<number, Vec | null>();
  const primaryAt = (t: number): Vec | null => {
    if (!refineCache.has(t)) refineCache.set(t, eci(primary.satrec, new Date(t)));
    return refineCache.get(t) ?? null;
  };
  for (const other of peers) {
    let best = Number.POSITIVE_INFINITY;
    let bestMs = startMs;
    for (let i = 0; i < sampleTimes.length; i += 1) {
      const a = primaryPositions[i];
      if (!a) continue;
      const b = eci(other.satrec, new Date(sampleTimes[i]));
      if (!b) continue;
      const distance = miss(a, b);
      if (distance < best) {
        best = distance;
        bestMs = sampleTimes[i];
      }
    }
    if (!Number.isFinite(best) || best > thresholdKm) continue;
    let refined = false;
    const fineStart = Math.max(startMs, bestMs - stepSec * 1000);
    const fineEnd = Math.min(endMs, bestMs + stepSec * 1000);
    for (let t = fineStart; t <= fineEnd; t += refineStepSec * 1000) {
      const a = primaryAt(t);
      const b = eci(other.satrec, new Date(t));
      if (!a || !b) continue;
      const distance = miss(a, b);
      refined = true;
      if (distance < best) {
        best = distance;
        bestMs = t;
      }
    }
    if (best > thresholdKm) continue;
    events.push({
      aId: primary.id,
      bId: other.id,
      aName: primary.name,
      bName: other.name,
      tMs: bestMs,
      missKm: best,
      stepSec: refined ? refineStepSec : stepSec,
      refined,
      aEpochMs: primary.epochMs,
      bEpochMs: other.epochMs,
      aAgeHours: (startMs - primary.epochMs) / 3_600_000,
      bAgeHours: (startMs - other.epochMs) / 3_600_000,
    });
  }
  events.sort((a, b) => a.missKm - b.missKm);
  return {
    kind: 'screening',
    notAWarning: true,
    thresholdKm,
    windowMinutes: options.windowMinutes,
    stepSec,
    refineStepSec,
    startMs,
    primaryId: primary.id,
    compared: peers.length,
    events,
    notes,
  };
}

export interface ScreenInputObject {
  id: number;
  name: string;
  omm: Omm;
  epochMs: number;
}

export interface RunScreeningOptions {
  lang?: string;
  startMs: number;
  windowMinutes: number;
  coarseStepSec: number;
  thresholdKm: number;
  limit?: number;
}

/**
 * Full screening pipeline from element sets: rank the pool by coarse minimum
 * separation, then run the detailed screen on the closest `limit` objects.
 * Shared by the worker and the main-thread fallback so both agree.
 */
export function runScreening(
  primary: ScreenInputObject,
  pool: ScreenInputObject[],
  options: RunScreeningOptions,
): { report: ScreenReport; poolLength: number } {
  const toObject = (item: ScreenInputObject): ScreenObject => ({
    id: item.id,
    name: item.name,
    satrec: satrecFromOmm(item.omm),
    epochMs: item.epochMs,
  });
  const primaryObject = toObject(primary);
  const limited = selectScreenCandidates(primaryObject, pool.map(toObject), {
    startMs: options.startMs,
    windowMinutes: options.windowMinutes,
    coarseStepSec: options.coarseStepSec,
    limit: options.limit ?? 40,
  });
  const report = screenApproaches(primaryObject, limited, {
    startMs: options.startMs,
    windowMinutes: options.windowMinutes,
    stepSec: 60,
    thresholdKm: options.thresholdKm,
    refineStepSec: 15,
    lang: options.lang,
  });
  return { report, poolLength: pool.length };
}

export interface SeparationPoint {
  tMs: number;
  km: number;
}

/** ECI separation between two objects sampled across a window, for charting. */
export function separationSeries(
  a: SatRec,
  b: SatRec,
  startMs: number,
  windowMinutes: number,
  maxPoints = 180,
): SeparationPoint[] {
  if (!(windowMinutes > 0) || maxPoints < 2) return [];
  const points: SeparationPoint[] = [];
  const spanMs = windowMinutes * 60_000;
  for (let i = 0; i < maxPoints; i += 1) {
    const tMs = startMs + (spanMs * i) / (maxPoints - 1);
    const date = new Date(tMs);
    const pa = propagate(a, date);
    const pb = propagate(b, date);
    if (!pa || !pb || !isVec(pa.position) || !isVec(pb.position)) continue;
    points.push({
      tMs,
      km: Math.hypot(pa.position.x - pb.position.x, pa.position.y - pb.position.y, pa.position.z - pb.position.z),
    });
  }
  return points;
}

export interface ScreeningReportFormatOptions {
  report: ScreenReport;
  poolLength: number;
  coarseStepSec: number;
  elapsedMs: number;
  viaWorker: boolean;
  lang: string;
  formatUtc: (ms: number) => string;
  formatNumber: (value: number, digits: number) => string;
}

export interface FormattedScreeningReport {
  header: string;
  emptyText: string;
  rows: Array<{ bId: number; tMs: number; title: string; text: string }>;
}

export function formatScreeningReport(options: ScreeningReportFormatOptions): FormattedScreeningReport {
  const { report, poolLength, coarseStepSec, elapsedMs, viaWorker, lang, formatUtc, formatNumber } = options;
  const zh = lang === 'zh';
  const coarseMin = Math.round(coarseStepSec / 60);
  const head = [
    ...report.notes,
    zh
      ? `比较了 ${poolLength} 个非 Starlink 目标中最接近的 ${report.compared} 个（先按窗口内 ${coarseMin} 分钟粗采样的最小间距排序，再细筛查）。Starlink 不在此筛查内。这不是精确碰撞预警。`
      : `Compared the ${report.compared} closest of ${poolLength} non-Starlink objects, ranked by their smallest sampled separation over the window (${coarseMin} min coarse samples) before the detailed screen. Starlink is not included in this screen.`,
    zh
      ? `计算耗时 ${formatNumber(elapsedMs, 0)} ms（${viaWorker ? 'Worker' : '主线程回退'}）。`
      : `Computed in ${formatNumber(elapsedMs, 0)} ms (${viaWorker ? 'worker' : 'main-thread fallback'}).`,
  ];
  if (report.events.length > 12) {
    head.push(
      zh
        ? `共 ${report.events.length} 条接近记录，下面只显示最近的 12 条。`
        : `${report.events.length} approaches found; showing the 12 closest.`,
    );
  }
  const title = zh ? '点击选中该目标并跳到最近点时刻' : 'Select this object and jump to closest approach';
  const rows = report.events.slice(0, 12).map((event) => ({
    bId: event.bId,
    tMs: event.tMs,
    title,
    text: `${event.bName} · ${event.bId} · miss ${formatNumber(event.missKm, 2)} km at ${formatUtc(event.tMs)} · epochs ${formatUtc(event.aEpochMs)} (${formatNumber(event.aAgeHours, 1)} h) and ${formatUtc(event.bEpochMs)} (${formatNumber(event.bAgeHours, 1)} h) · sample ${event.stepSec}s`,
  }));
  return {
    header: head.join('\n'),
    emptyText: zh ? '这个阈值内没有接近。' : 'No approach inside this threshold.',
    rows,
  };
}
