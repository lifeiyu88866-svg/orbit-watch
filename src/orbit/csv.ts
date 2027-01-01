import type { ObservationPlan } from './plan';

type PlanRow = ObservationPlan['rows'][number];

const cell = (value: string | number | boolean | null): string => {
  if (value == null) return '';
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

const iso = (ms: number | null): string => (ms == null ? '' : new Date(ms).toISOString());

/** Observation plan rows as CSV (UTC ISO times). Visibility stays an estimate. */
export function planToCsv(rows: PlanRow[]): string {
  const header = [
    'name', 'norad_id', 'origin', 'epoch_utc', 'rise_utc', 'culmination_utc', 'set_utc',
    'duration_sec', 'max_elevation_deg', 'sunlit', 'observer_sun_elevation_deg', 'visible_likely_estimate',
  ];
  const lines = rows.map((row) => [
    cell(row.name), row.noradId, cell(row.origin), iso(row.epochMs), iso(row.riseMs),
    iso(row.culminationMs), iso(row.setMs),
    row.durationSec == null ? '' : Math.round(row.durationSec),
    row.maxElevationDeg.toFixed(2), row.sunlit, row.observerSunElDeg.toFixed(2), row.visibleLikely,
  ].join(','));
  return [header.join(','), ...lines].join('\n') + '\n';
}

import type { ApproachEvent } from './screening';

/** Screening events as CSV. Screening only, not a collision warning. */
export function screeningToCsv(events: ApproachEvent[]): string {
  const header = [
    'primary_id', 'primary_name', 'object_id', 'object_name', 'closest_approach_utc',
    'miss_km', 'sample_step_sec', 'refined', 'primary_epoch_utc', 'object_epoch_utc',
    'primary_age_hours', 'object_age_hours',
  ];
  const lines = events.map((event) => [
    event.aId, cell(event.aName), event.bId, cell(event.bName), iso(event.tMs),
    event.missKm.toFixed(3), event.stepSec, event.refined, iso(event.aEpochMs), iso(event.bEpochMs),
    event.aAgeHours.toFixed(2), event.bAgeHours.toFixed(2),
  ].join(','));
  return [header.join(','), ...lines].join('\n') + '\n';
}

import type { OrbitSnapshot } from './compare';

/** Pinned-orbit comparison rows as CSV (epoch UTC ISO). */
export function compareToCsv(rows: OrbitSnapshot[]): string {
  const header = [
    'name', 'norad_id', 'origin', 'epoch_utc', 'inclination_deg', 'period_min',
    'apogee_km', 'perigee_km', 'eccentricity', 'altitude_km', 'latitude_deg', 'longitude_deg',
  ];
  const lines = rows.map((row) => [
    cell(row.name), row.id, cell(row.origin), iso(row.epochMs),
    row.inclinationDeg.toFixed(3), row.periodMin.toFixed(3),
    row.apoKm.toFixed(1), row.periKm.toFixed(1), row.eccentricity.toFixed(6),
    row.altKm == null ? '' : row.altKm.toFixed(1),
    row.latDeg == null ? '' : row.latDeg.toFixed(3),
    row.lonDeg == null ? '' : row.lonDeg.toFixed(3),
  ].join(','));
  return [header.join(','), ...lines].join('\n') + '\n';
}

import { classifyRegime } from '../data/catalog';
import type { SatEntry } from '../types';

/** Filtered catalog entries as CSV (epoch UTC ISO). */
export function catalogToCsv(entries: SatEntry[]): string {
  const header = [
    'name', 'norad_id', 'object_id', 'group', 'origin', 'epoch_utc',
    'inclination_deg', 'mean_motion_rev_day', 'eccentricity', 'regime',
  ];
  const lines = entries.map((entry) => {
    const mm = Number(entry.omm.MEAN_MOTION);
    const ecc = Number(entry.omm.ECCENTRICITY);
    return [
      cell(entry.name), entry.noradId, cell(entry.objectId), cell(entry.group),
      cell(entry.origin), iso(entry.epochMs),
      Number(entry.omm.INCLINATION).toFixed(3), mm.toFixed(5), ecc.toFixed(6),
      classifyRegime(mm, ecc),
    ].join(',');
  });
  return [header.join(','), ...lines].join('\n') + '\n';
}

export function formatExportFilename(
  kind: string,
  ext: 'txt' | 'csv',
  selectedId?: number | null,
  simMs?: number | null,
): string {
  const idPart = selectedId != null ? `-${selectedId}` : '';
  const stampPart = simMs != null ? `-${new Date(simMs).toISOString().slice(0, 19).replace(/[:T]/g, '-')}` : '';
  return `orbit-watch-${kind}${idPart}${stampPart}.${ext}`;
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
