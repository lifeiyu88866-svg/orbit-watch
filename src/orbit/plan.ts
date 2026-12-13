import type { Pass } from '../types';

export interface PlanItem {
  noradId: number;
  name: string;
  origin: string;
  epochMs: number;
  ageHours: number | null;
  passes: Pass[];
}

export interface ObservationPlan {
  observerLabel: string | null;
  nowMs: number;
  windowHours: number;
  minElevationDeg: number;
  mode: string;
  rows: {
    noradId: number;
    name: string;
    origin: string;
    epochMs: number;
    ageHours: number | null;
    riseMs: number | null;
    culminationMs: number;
    setMs: number | null;
    durationSec: number | null;
    maxElevationDeg: number;
    sunlit: boolean;
    observerSunElDeg: number;
    visibleLikely: boolean;
  }[];
  assumptions: string[];
}

/** Turn already-computed passes into a plan. It does not create pass times. */
export function observationPlan(args: {
  observerLabel: string | null;
  nowMs: number;
  windowHours: number;
  minElevationDeg: number;
  mode: string;
  items: PlanItem[];
  lang?: 'en' | 'zh';
}): ObservationPlan {
  const assumptions = args.lang === 'zh'
    ? [
        '时间是由 SGP4 和所列根数算出的几何过境。',
        '可见性是估算：卫星被阳光照亮（圆柱地影模型）且观测点处于民用晨昏蒙影或更暗时标为可能可见。天气和云层不在计算内，不保证能看见。',
        `观测点：${args.observerLabel ?? '无'}。模式 ${args.mode}。窗口 ${args.windowHours} 小时。最低仰角 ${args.minElevationDeg}°。`,
        '每行保留根数来源、历元和年龄。根数缺失的卫星不列入。',
      ]
    : [
        'Times are the geometric passes already computed from SGP4 and the listed element set.',
        'Visibility is an estimate: sunlit satellite (cylindrical Earth shadow) while the observer is in civil twilight or darker. Weather and clouds are not included, so this is not a guarantee of visibility.',
        `Observer: ${args.observerLabel ?? 'none'}. Mode ${args.mode}. Window ${args.windowHours} h. Minimum elevation ${args.minElevationDeg}°.`,
        'Each row keeps the element origin, epoch, and age. If the elements are missing, that satellite is omitted.',
      ];
  if (!args.observerLabel) {
    return { ...args, rows: [], assumptions };
  }
  const rows = args.items.flatMap((item) =>
    item.passes
      .filter((pass) => (pass.setMs ?? pass.culminationMs) >= args.nowMs)
      .map((pass) => ({
        noradId: item.noradId,
        name: item.name,
        origin: item.origin,
        epochMs: item.epochMs,
        ageHours: item.ageHours,
        riseMs: pass.riseMs,
        culminationMs: pass.culminationMs,
        setMs: pass.setMs,
        durationSec: pass.durationSec,
        maxElevationDeg: pass.maxElevationDeg,
        sunlit: pass.sunlit,
        observerSunElDeg: pass.observerSunElDeg,
        visibleLikely: pass.visibleLikely,
      })),
  );
  rows.sort((a, b) => (a.riseMs ?? a.culminationMs) - (b.riseMs ?? b.culminationMs));
  return {
    observerLabel: args.observerLabel,
    nowMs: args.nowMs,
    windowHours: args.windowHours,
    minElevationDeg: args.minElevationDeg,
    mode: args.mode,
    rows,
    assumptions,
  };
}
