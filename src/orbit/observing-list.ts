import type { Pass } from '../types';
import type { TonightPass } from './tonight';

export const OBSERVING_LIST_KEY = 'orbit-watch-observing-list-v1';
export const MAX_SAVED_OBSERVATIONS = 40;
const MINUTE = 60_000;
const MAX_TIME = 8.64e15;

export interface SavedPlace { lat: number; lon: number; heightKm: number; tz: string; label: string }
export type ObservationOutcome = 'seen' | 'missed' | null;
export interface SavedObservation {
  id: string;
  noradId: number;
  name: string;
  place: SavedPlace;
  epochMs: number;
  peakMs: number;
  riseMs: number | null;
  setMs: number | null;
  azimuthDeg: number;
  elevationDeg: number;
  savedMs: number;
  outcome: ObservationOutcome;
}

function finite(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}
function time(v: unknown): v is number { return finite(v, 0, MAX_TIME); }
function safeText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}
function makeId(noradId: number, place: SavedPlace, peakMs: number) {
  return `${noradId}:${place.lat.toFixed(4)}:${place.lon.toFixed(4)}:${Math.floor(peakMs)}`;
}

export function newObservation(row: TonightPass, place: SavedPlace, now: number): SavedObservation {
  return {
    id:makeId(row.noradId,place,row.pass.culminationMs), noradId:row.noradId, name:row.name,
    place:{lat:place.lat,lon:place.lon,heightKm:place.heightKm,tz:place.tz,label:place.label},
    epochMs:row.epochMs, peakMs:row.pass.culminationMs, riseMs:row.pass.riseMs, setMs:row.pass.setMs,
    azimuthDeg:row.pass.azimuthDeg, elevationDeg:row.pass.maxElevationDeg, savedMs:now, outcome:null,
  };
}

export function parseObservingList(text: string | null): SavedObservation[] {
  if (!text) return [];
  try {
    const data = JSON.parse(text) as { items?: unknown[]; version?: number };
    if (data?.version !== 1 || !Array.isArray(data.items)) return [];
    const found = new Map<string, SavedObservation>();
    for (const value of data.items.slice(0, MAX_SAVED_OBSERVATIONS)) {
      if (!value || typeof value !== 'object') continue;
      const v = value as Partial<SavedObservation>;
      const p = v.place;
      if (!finite(v.noradId, 1, 999999999) || !Number.isInteger(v.noradId) || !time(v.savedMs)
        || !time(v.epochMs) || !time(v.peakMs) || !finite(v.azimuthDeg,0,360) || !finite(v.elevationDeg,0,90)
        || !p || !finite(p.lat,-90,90) || !finite(p.lon,-180,180) || !finite(p.heightKm,-1,10)) continue;
      const name = safeText(v.name,120), label = safeText(p.label,160), tz = safeText(p.tz,80);
      if (!name || !label || !tz) continue;
      try { new Intl.DateTimeFormat('en', {timeZone:tz}); } catch { continue; }
      const place = {lat:p.lat,lon:p.lon,heightKm:p.heightKm,label,tz};
      const id = makeId(v.noradId,place,v.peakMs);
      found.set(id,{
        id, noradId:v.noradId, name, place, epochMs:v.epochMs, peakMs:v.peakMs, savedMs:v.savedMs,
        riseMs:time(v.riseMs) && v.riseMs <= v.peakMs ? v.riseMs : null,
        setMs:time(v.setMs) && v.setMs >= v.peakMs ? v.setMs : null,
        azimuthDeg:v.azimuthDeg, elevationDeg:v.elevationDeg,
        outcome:v.outcome==='seen'||v.outcome==='missed'? v.outcome : null,
      });
    }
    return [...found.values()];
  } catch { return []; }
}

export function nearSaved(items: readonly SavedObservation[], row: Pick<SavedObservation, 'noradId'|'peakMs'|'place'>) {
  return items.find((x) => x.noradId === row.noradId && x.place.tz === row.place.tz
    && Math.abs(x.place.lat-row.place.lat) < .00015 && Math.abs(x.place.lon-row.place.lon) < .00015
    && Math.abs(x.peakMs-row.peakMs) <= 6 * MINUTE);
}

export function isUpcoming(item: SavedObservation, now: number) {
  return (item.setMs ?? item.peakMs) > now;
}

// A conservative search, not a replacement for a new full-night prediction.
// Restrict the check to the saved event, never jump to the following orbit.
export function savedCheckWindow(item: SavedObservation) {
  const limit = 16 * MINUTE;
  return { startMs: Math.max(0,item.peakMs-limit), endMs:item.peakMs+limit };
}

export function matchRefreshedPass(item: SavedObservation, passes: readonly Pass[], nowMs: number): Pass | null {
  const { startMs, endMs } = savedCheckWindow(item);
  return passes.filter((pass) =>
    pass.culminationMs >= startMs && pass.culminationMs < endMs
    && (pass.setMs ?? pass.culminationMs) > nowMs
    && pass.riseMs !== null && pass.setMs !== null && pass.riseExact && pass.setExact
    && (item.riseMs == null || pass.setMs >= item.riseMs - 8 * MINUTE)
    && (item.setMs == null || pass.riseMs <= item.setMs + 8 * MINUTE),
  ).sort((a,b) => Math.abs(a.culminationMs-item.peakMs)-Math.abs(b.culminationMs-item.peakMs))[0] ?? null;
}
