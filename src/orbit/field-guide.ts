export const REHEARSAL_RATE = 60;

export interface FieldInterval { startMs: number; endMs: number }
export type FieldPhase = 'waiting' | 'tracking' | 'ended' | 'rehearsal';

/** Negative means left, positive means right. A half turn has no preferred side. */
export function shortestTurn(headingDeg: number, targetDeg: number): number {
  return ((targetDeg - headingDeg + 180) % 360 + 360) % 360 - 180;
}

export function fieldMoment(interval: FieldInterval, nowMs: number, previewMs: number | null) {
  const { startMs, endMs } = interval;
  const at = (ms: number) => Math.max(startMs, Math.min(endMs, ms));
  if (previewMs != null) return { phase: 'rehearsal' as const, at: at(previewMs), remainingMs: 0 };
  if (nowMs < startMs) return { phase: 'waiting' as const, at: startMs, remainingMs: startMs - nowMs };
  if (nowMs >= endMs) return { phase: 'ended' as const, at: endMs, remainingMs: 0 };
  return { phase: 'tracking' as const, at: nowMs, remainingMs: endMs - nowMs };
}

export function displayRemaining(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const parts = s >= 3600 ? [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60] : [Math.floor(s / 60), s % 60];
  return parts.map((part) => String(part).padStart(2, '0')).join(':');
}
