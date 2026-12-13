import {
  degreesLat,
  degreesLong,
  ecfToLookAngles,
  eciToEcf,
  eciToGeodetic,
  gstime,
  propagate,
  type SatRec,
} from './sgp4';
import type { LookSample, Pass, PassMode } from '../types';
import { haversineKm } from './geo';
import { assessVisibility } from './visibility';
import { isVec } from './propagate';

export interface ObserverSite {
  latDeg: number;
  lonDeg: number;
  heightKm: number;
}

export interface PassForecast {
  ok: boolean;
  reason: 'ok' | 'propagation-failed';
  passes: Pass[];
  sampled: number;
  stepSec: number;
  referenceMs: number;
  windowHours: number;
  mode: PassMode;
}

const EMPTY: PassForecast = {
  ok: false,
  reason: 'propagation-failed',
  passes: [],
  sampled: 0,
  stepSec: 0,
  referenceMs: 0,
  windowHours: 0,
  mode: 'sky',
};

export function lookAt(satrec: SatRec, date: Date, observer: ObserverSite): LookSample | null {
  const pv = propagate(satrec, date);
  if (!pv || !isVec(pv.position) || satrec.error) return null;
  const gmst = gstime(date);
  const ecf = eciToEcf(pv.position, gmst);
  const look = ecfToLookAngles(
    {
      longitude: (observer.lonDeg * Math.PI) / 180,
      latitude: (observer.latDeg * Math.PI) / 180,
      height: observer.heightKm,
    },
    ecf,
  );
  const visibility = assessVisibility(pv.position, observer, date);
  const geo = eciToGeodetic(pv.position, gmst);
  const lat = degreesLat(geo.latitude);
  const lon = degreesLong(geo.longitude);
  return {
    tMs: date.getTime(),
    elDeg: (look.elevation * 180) / Math.PI,
    azDeg: (((look.azimuth * 180) / Math.PI) % 360 + 360) % 360,
    groundKm: haversineKm(observer.latDeg, observer.lonDeg, lat, lon),
    rangeKm: look.rangeSat,
    sunlit: visibility.sunlit,
    observerSunElDeg: visibility.observerSunElDeg,
  };
}

function stepSeconds(periodMin: number): number {
  if (periodMin >= 800) return 60;
  if (periodMin >= 225) return 30;
  return 15;
}

function bisect(
  tOutside: number,
  tInside: number,
  sampleAt: (tMs: number) => LookSample | null,
  inside: (sample: LookSample) => boolean,
): number {
  let outside = tOutside;
  let within = tInside;
  for (let i = 0; i < 22; i += 1) {
    const mid = (outside + within) / 2;
    const sample = sampleAt(mid);
    if (sample && inside(sample)) within = mid;
    else outside = mid;
  }
  return (outside + within) / 2;
}

function maximize(t0: number, t1: number, scoreAt: (tMs: number) => number): number {
  if (t1 - t0 < 500) return (t0 + t1) / 2;
  const phi = (Math.sqrt(5) - 1) / 2;
  let a = t0;
  let b = t1;
  let c = b - phi * (b - a);
  let d = a + phi * (b - a);
  let fc = scoreAt(c);
  let fd = scoreAt(d);
  for (let i = 0; i < 24; i += 1) {
    if (fc > fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - phi * (b - a);
      fc = scoreAt(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + phi * (b - a);
      fd = scoreAt(d);
    }
  }
  return fc > fd ? c : d;
}

export function extractPasses(
  samples: LookSample[],
  opts: {
    startMs: number;
    endMs: number;
    stepMs: number;
    inside: (sample: LookSample) => boolean;
    score: (sample: LookSample) => number;
  },
  sampleAt: (tMs: number) => LookSample | null,
): Pass[] {
  const passes: Pass[] = [];
  if (samples.length === 0) return passes;
  let active = false;
  let segStart = samples[0].tMs;
  let riseExact = false;

  const emit = (startInside: number, endInside: number, riseIsExact: boolean, setIsExact: boolean) => {
    if (endInside <= opts.startMs || startInside >= opts.endMs) return;
    const span = Math.max(endInside - startInside, 0);
    let bestT = startInside;
    let bestScore = -Infinity;
    if (span > 800) {
      bestT = maximize(startInside, endInside, (t) => {
        const sample = sampleAt(t);
        return sample ? opts.score(sample) : -Infinity;
      });
      const refined = sampleAt(bestT);
      bestScore = refined ? opts.score(refined) : -Infinity;
    }
    let culmMs = bestT;
    let maxEl = -90;
    let az = 0;
    let minGround = Infinity;
    let discreteScore = -Infinity;
    let discreteT = startInside;
    for (const sample of samples) {
      if (sample.tMs < startInside - 1 || sample.tMs > endInside + 1) continue;
      const value = opts.score(sample);
      if (value > discreteScore) {
        discreteScore = value;
        discreteT = sample.tMs;
      }
      if (sample.elDeg > maxEl) {
        maxEl = sample.elDeg;
        az = sample.azDeg;
      }
      if (sample.groundKm < minGround) minGround = sample.groundKm;
    }
    if (discreteScore > bestScore + 0.05) culmMs = discreteT;
    const refined = sampleAt(culmMs);
    if (refined) {
      if (refined.elDeg > maxEl) {
        maxEl = refined.elDeg;
        az = refined.azDeg;
      }
      if (refined.groundKm < minGround) minGround = refined.groundKm;
    }
    const kind: Pass['kind'] =
      !riseIsExact && !setIsExact ? 'continuous' : !riseIsExact || !setIsExact ? 'clipped' : 'pass';
    const durationSec = riseIsExact && setIsExact ? (endInside - startInside) / 1000 : null;
    passes.push({
      kind,
      riseMs: riseIsExact ? startInside : null,
      riseExact: riseIsExact,
      culminationMs: culmMs,
      setMs: setIsExact ? endInside : null,
      setExact: setIsExact,
      durationSec,
      maxElevationDeg: maxEl,
      azimuthDeg: az,
      minGroundKm: Number.isFinite(minGround) ? minGround : 0,
      inProgress: riseIsExact && startInside < opts.startMs && endInside > opts.startMs,
      sunlit: refined?.sunlit ?? true,
      observerSunElDeg: refined?.observerSunElDeg ?? 0,
      visibleLikely: (refined?.sunlit ?? false) && (refined?.observerSunElDeg ?? 0) < -6,
    });
  };

  for (let i = 0; i < samples.length; i += 1) {
    const sample = samples[i];
    const nowInside = opts.inside(sample);
    if (nowInside && !active) {
      active = true;
      if (i === 0) {
        segStart = sample.tMs;
        riseExact = false;
      } else {
        segStart = bisect(samples[i - 1].tMs, sample.tMs, sampleAt, opts.inside);
        riseExact = true;
      }
    } else if (!nowInside && active) {
      const segEnd = bisect(sample.tMs, samples[i - 1].tMs, sampleAt, opts.inside);
      emit(segStart, segEnd, riseExact, true);
      active = false;
    }
  }
  if (active) {
    const last = samples[samples.length - 1];
    emit(segStart, last.tMs, riseExact, false);
  }
  return passes;
}

export function predictPasses(args: {
  satrec: SatRec;
  observer: ObserverSite;
  start: Date;
  windowHours: number;
  mode: PassMode;
  minElevationDeg: number;
  radiusKm: number;
  periodMin: number;
}): PassForecast {
  const stepSec = stepSeconds(args.periodMin);
  const stepMs = stepSec * 1000;
  const startMs = args.start.getTime();
  const endMs = startMs + args.windowHours * 3600 * 1000;
  const leadMs = args.periodMin >= 800 ? 0 : 25 * 60 * 1000;
  const samples: LookSample[] = [];
  let nulls = 0;
  let total = 0;
  for (let t = startMs - leadMs; t <= endMs; t += stepMs) {
    total += 1;
    const sample = lookAt(args.satrec, new Date(t), args.observer);
    if (!sample) {
      nulls += 1;
      continue;
    }
    samples.push(sample);
  }
  const base = {
    sampled: samples.length,
    stepSec,
    referenceMs: startMs,
    windowHours: args.windowHours,
    mode: args.mode,
  };
  if (total === 0 || nulls / total > 0.4 || samples.length < 2) {
    return { ...EMPTY, ...base, ok: false, reason: 'propagation-failed' };
  }
  const inside =
    args.mode === 'sky'
      ? (sample: LookSample) => sample.elDeg >= args.minElevationDeg
      : (sample: LookSample) => sample.groundKm <= args.radiusKm;
  const score =
    args.mode === 'sky'
      ? (sample: LookSample) => sample.elDeg
      : (sample: LookSample) => -sample.groundKm;
  const sampleAt = (tMs: number) => lookAt(args.satrec, new Date(tMs), args.observer);
  const passes = extractPasses(samples, { startMs, endMs, stepMs, inside, score }, sampleAt);
  return { ok: true, reason: 'ok', passes, ...base };
}

export interface PassCountdown {
  phase: 'upcoming' | 'in-view' | 'none';
  targetMs: number | null;
  maxElevationDeg: number | null;
}

/** Next rise, or the set time when a pass is already in progress. No time is invented. */
export function nextPassCountdown(passes: Pass[], nowMs: number): PassCountdown {
  const upcoming = passes.filter((pass) => {
    const end = pass.setMs ?? (pass.kind === 'continuous' ? Number.POSITIVE_INFINITY : pass.culminationMs);
    return end > nowMs;
  });
  if (!upcoming.length) return { phase: 'none', targetMs: null, maxElevationDeg: null };
  const pass = upcoming[0];
  if (pass.riseMs != null && pass.riseMs > nowMs) {
    return { phase: 'upcoming', targetMs: pass.riseMs, maxElevationDeg: pass.maxElevationDeg };
  }
  if (pass.setMs != null && pass.setMs > nowMs) {
    return { phase: 'in-view', targetMs: pass.setMs, maxElevationDeg: pass.maxElevationDeg };
  }
  return { phase: 'in-view', targetMs: null, maxElevationDeg: pass.maxElevationDeg };
}
