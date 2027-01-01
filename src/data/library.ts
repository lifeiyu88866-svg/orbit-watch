export interface SatcatRecord {
  objectName: string | null;
  objectId: string | null;
  noradId: number;
  objectType: string | null;
  opsStatus: string | null;
  owner: string | null;
  launchDate: string | null;
  launchSite: string | null;
  decayDate: string | null;
  periodMin: number | null;
  inclinationDeg: number | null;
  apogeeKm: number | null;
  perigeeKm: number | null;
  rcsM2: number | null;
  orbitCenter: string | null;
  orbitType: string | null;
}

export interface LaunchSite {
  code: string;
  description: string;
}

export interface LibraryStatus {
  state: 'live' | 'unavailable';
  error: string | null;
  record: SatcatRecord | null;
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

function num(value: unknown): number | null {
  if (typeof value === 'string') {
    const raw = value.trim();
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)) return null;
    value = Number(raw);
  }
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function satcatFromJson(row: unknown): SatcatRecord | null {
  if (!row || typeof row !== 'object') return null;
  const record = row as Record<string, unknown>;
  const id = record.NORAD_CAT_ID;
  if (typeof id === 'string' && !/^\d+$/.test(id.trim())) return null;
  const noradId = num(id);
  if (noradId == null || !Number.isSafeInteger(noradId) || noradId <= 0) return null;
  return {
    objectName: text(record.OBJECT_NAME),
    objectId: text(record.OBJECT_ID),
    noradId,
    objectType: text(record.OBJECT_TYPE),
    opsStatus: text(record.OPS_STATUS_CODE),
    owner: text(record.OWNER),
    launchDate: text(record.LAUNCH_DATE),
    launchSite: text(record.LAUNCH_SITE),
    decayDate: text(record.DECAY_DATE),
    periodMin: num(record.PERIOD),
    inclinationDeg: num(record.INCLINATION),
    apogeeKm: num(record.APOGEE),
    perigeeKm: num(record.PERIGEE),
    rcsM2: num(record.RCS),
    orbitCenter: text(record.ORBIT_CENTER),
    orbitType: text(record.ORBIT_TYPE),
  };
}

export async function fetchSatcat(noradId: number): Promise<LibraryStatus> {
  const url = `https://celestrak.org/satcat/records.php?CATNR=${noradId}&FORMAT=JSON`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) return { state: 'unavailable', error: `SATCAT HTTP ${response.status}`, record: null };
    const data: unknown = await response.json();
    const row = Array.isArray(data) ? data[0] : data;
    const record = satcatFromJson(row);
    if (!record || record.noradId !== noradId) {
      return { state: 'unavailable', error: 'SATCAT returned no matching record.', record: null };
    }
    return { state: 'live', error: null, record };
  } catch (error) {
    return { state: 'unavailable', error: error instanceof Error ? error.message : 'SATCAT request failed', record: null };
  }
}

export async function loadLaunchSites(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    const response = await fetch('/data/launch-sites.json');
    if (!response.ok) return map;
    const doc = (await response.json()) as { sites?: { code?: string; description?: string }[] };
    for (const site of doc.sites ?? []) {
      if (site.code && site.description) map.set(site.code, site.description);
    }
  } catch {
    /* the library still shows the raw site code */
  }
  return map;
}

export function formatSatcatFields(
  record: SatcatRecord | null,
  launchSites: ReadonlyMap<string, string>,
  unknown: string,
  formatNumber: (value: number, digits: number) => string,
): Array<[string, string]> {
  const show = (value: string | number | null | undefined) =>
    value == null || value === '' ? unknown : String(value);
  const site = record?.launchSite ? launchSites.get(record.launchSite) : undefined;
  return [
    ['OBJECT_TYPE', show(record?.objectType)],
    ['OPS_STATUS_CODE', show(record?.opsStatus)],
    ['OWNER', show(record?.owner)],
    ['LAUNCH_DATE', show(record?.launchDate)],
    ['LAUNCH_SITE', record?.launchSite ? (site ? `${record.launchSite} · ${site}` : record.launchSite) : unknown],
    ['DECAY_DATE', show(record?.decayDate)],
    ['SATCAT_PERIOD', record?.periodMin == null ? unknown : `${formatNumber(record.periodMin, 2)} min`],
    ['APOGEE', record?.apogeeKm == null ? unknown : `${formatNumber(record.apogeeKm, 0)} km`],
    ['PERIGEE', record?.perigeeKm == null ? unknown : `${formatNumber(record.perigeeKm, 0)} km`],
    ['RCS', record?.rcsM2 == null ? unknown : `${formatNumber(record.rcsM2, 4)} m²`],
    ['ORBIT_CENTER', show(record?.orbitCenter)],
    ['ORBIT_TYPE', show(record?.orbitType)],
  ];
}

export interface OmmEntryLike {
  name: string;
  noradId: number;
  objectId: string | null | undefined;
  group: string;
  epochMs: number;
  omm: Record<string, unknown>;
}

export function formatOmmFields(
  entry: OmmEntryLike,
  unknown: string,
  formatUtc: (ms: number) => string,
  formatNumber: (value: number, digits: number) => string,
  asNumber: (value: unknown) => number | null,
): Array<[string, string]> {
  const show = (value: unknown) =>
    value == null || value === '' ? unknown : String(value);
  const num = (value: unknown, digits: number) => {
    const parsed = asNumber(value);
    return parsed == null ? unknown : formatNumber(parsed, digits);
  };
  return [
    ['OBJECT_NAME', entry.name],
    ['NORAD_CAT_ID', String(entry.noradId)],
    ['OBJECT_ID', show(entry.objectId)],
    ['GROUP', entry.group],
    ['EPOCH', formatUtc(entry.epochMs)],
    ['INCLINATION', `${num(entry.omm.INCLINATION, 4)}°`],
    ['ECCENTRICITY', num(entry.omm.ECCENTRICITY, 7)],
    ['MEAN_MOTION', `${num(entry.omm.MEAN_MOTION, 8)} rev/day`],
    ['RA_OF_ASC_NODE', show(entry.omm.RA_OF_ASC_NODE)],
    ['ARG_OF_PERICENTER', show(entry.omm.ARG_OF_PERICENTER)],
    ['MEAN_ANOMALY', show(entry.omm.MEAN_ANOMALY)],
    ['BSTAR', show(entry.omm.BSTAR)],
    ['REV_AT_EPOCH', show(entry.omm.REV_AT_EPOCH)],
    ['ELEMENT_SET_NO', show(entry.omm.ELEMENT_SET_NO)],
  ];
}
