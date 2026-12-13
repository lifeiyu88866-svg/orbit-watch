import type { Omm } from '../types';
import type { StateVector } from './propagate';
import { EARTH_RADIUS_KM } from './geo';

export interface HistoryAttempt {
  source: string;
  url: string;
  ok: boolean;
  status: number | null;
  detail: string;
}

export interface HistoryLoad {
  elements: Omm[];
  attempts: HistoryAttempt[];
  basis: 'historical-element-sets' | 'current-element-set-only';
}

const SOURCES = [
  {
    source: 'CelesTrak GP history',
    url: (id: number) => `https://celestrak.org/NORAD/elements/gp-history.php?CATNR=${id}&FORMAT=JSON`,
  },
  {
    source: 'CelesTrak archive GP',
    url: (id: number) => `https://celestrak.org/NORAD/archives/gp.php?CATNR=${id}&FORMAT=JSON`,
  },
];

function asOmmList(data: unknown): Omm[] {
  if (!Array.isArray(data)) return [];
  return data.filter((row): row is Omm => {
    if (!row || typeof row !== 'object') return false;
    const item = row as { EPOCH?: unknown; NORAD_CAT_ID?: unknown };
    return typeof item.EPOCH === 'string' && item.NORAD_CAT_ID != null;
  });
}

/** Try the public history URLs. An HTML page or an error is not turned into elements. */
export async function requestHistoricalElements(
  noradId: number,
  fetchImpl: typeof fetch = fetch,
): Promise<HistoryLoad> {
  const attempts: HistoryAttempt[] = [];
  const elements: Omm[] = [];
  for (const source of SOURCES) {
    const url = source.url(noradId);
    try {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(20000) });
      const text = await response.text();
      const trimmed = text.trim();
      if (!response.ok || !trimmed.startsWith('[') && !trimmed.startsWith('{')) {
        attempts.push({
          source: source.source,
          url,
          ok: false,
          status: response.status,
          detail: response.ok ? 'Response was not an element list' : `HTTP ${response.status}`,
        });
        continue;
      }
      const parsed: unknown = JSON.parse(trimmed);
      const list = asOmmList(Array.isArray(parsed) ? parsed : [parsed]);
      attempts.push({
        source: source.source,
        url,
        ok: list.length > 0,
        status: response.status,
        detail: list.length ? `${list.length} element sets` : 'JSON did not contain element epochs',
      });
      if (list.length) elements.push(...list);
    } catch (error) {
      attempts.push({
        source: source.source,
        url,
        ok: false,
        status: null,
        detail: error instanceof Error ? error.message : 'request failed',
      });
    }
  }
  return {
    elements,
    attempts,
    basis: elements.length >= 2 ? 'historical-element-sets' : 'current-element-set-only',
  };
}

export function ecefKm(latDeg: number, lonDeg: number, altKm: number): { x: number; y: number; z: number } {
  const radius = EARTH_RADIUS_KM + altKm;
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const cosLat = Math.cos(lat);
  return {
    x: radius * cosLat * Math.cos(lon),
    y: radius * cosLat * Math.sin(lon),
    z: radius * Math.sin(lat),
  };
}

export function separationKm(a: StateVector, b: StateVector): number {
  const left = ecefKm(a.latDeg, a.lonDeg, a.altKm);
  const right = ecefKm(b.latDeg, b.lonDeg, b.altKm);
  return Math.hypot(left.x - right.x, left.y - right.y, left.z - right.z);
}

export interface SingleSetDelta {
  basis: 'current-element-set-only';
  dAltKm: number | null;
  dSpeedKms: number | null;
  note: string;
}

/** Difference of one element set propagated at its epoch and at the clock. Not a second published elset. */
export function singleElementDelta(atEpoch: StateVector | null, atClock: StateVector | null): SingleSetDelta {
  return {
    basis: 'current-element-set-only',
    dAltKm: atEpoch && atClock ? atClock.altKm - atEpoch.altKm : null,
    dSpeedKms: atEpoch && atClock ? atClock.speedKms - atEpoch.speedKms : null,
    note: 'Historical element sets were not loaded. This delta is the same element set propagated at its epoch and at the simulation clock. It is not a comparison of two published element sets.',
  };
}
