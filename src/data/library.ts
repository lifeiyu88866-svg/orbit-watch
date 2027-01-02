import { finiteLatLon } from '../orbit/geo';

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
  errorCode?: SatcatErrorCode | null;
  httpStatus?: number | null;
  record: SatcatRecord | null;
}

export type SatcatErrorCode = 'http' | 'no_match' | 'request';

type SatcatLocale = {
  live: string;
  unavailable: string;
  http: (status: number) => string;
  noMatch: string;
  requestFailed: string;
  ommNote: string;
};

const SATCAT_LOCALES: Record<string, SatcatLocale> = {
  en: {
    live: 'CelesTrak SATCAT · live',
    unavailable: 'CelesTrak SATCAT unavailable.',
    http: (s) => `SATCAT HTTP ${s}.`,
    noMatch: 'SATCAT returned no matching record.',
    requestFailed: 'SATCAT request failed.',
    ommNote: 'OMM fields above are from the element set.',
  },
  zh: {
    live: 'CelesTrak SATCAT · 实时',
    unavailable: 'CelesTrak SATCAT 不可用。',
    http: (s) => `SATCAT HTTP ${s}。`,
    noMatch: 'SATCAT 未返回匹配记录。',
    requestFailed: 'SATCAT 请求失败。',
    ommNote: '上方 OMM 字段来自当前根数。',
  },
  ja: {
    live: 'CelesTrak SATCAT · ライブ',
    unavailable: 'CelesTrak SATCAT を利用できません。',
    http: (s) => `SATCAT HTTP ${s}。`,
    noMatch: 'SATCAT に一致する記録がありません。',
    requestFailed: 'SATCAT リクエストに失敗しました。',
    ommNote: '上の OMM 項目は軌道要素から取得しています。',
  },
  ko: {
    live: 'CelesTrak SATCAT · 실시간',
    unavailable: 'CelesTrak SATCAT을 사용할 수 없습니다.',
    http: (s) => `SATCAT HTTP ${s}.`,
    noMatch: 'SATCAT에서 일치하는 기록을 반환하지 않았습니다.',
    requestFailed: 'SATCAT 요청에 실패했습니다.',
    ommNote: '위 OMM 필드는 궤도요소에서 가져왔습니다.',
  },
  ru: {
    live: 'CelesTrak SATCAT · онлайн',
    unavailable: 'CelesTrak SATCAT недоступен.',
    http: (s) => `SATCAT HTTP ${s}.`,
    noMatch: 'SATCAT не вернул подходящей записи.',
    requestFailed: 'Ошибка запроса SATCAT.',
    ommNote: 'Поля OMM выше взяты из набора элементов.',
  },
  es: {
    live: 'CelesTrak SATCAT · en vivo',
    unavailable: 'CelesTrak SATCAT no disponible.',
    http: (s) => `SATCAT HTTP ${s}.`,
    noMatch: 'SATCAT no devolvió ningún registro coincidente.',
    requestFailed: 'Falló la solicitud a SATCAT.',
    ommNote: 'Los campos OMM anteriores provienen del conjunto de elementos.',
  },
  pt: {
    live: 'CelesTrak SATCAT · ao vivo',
    unavailable: 'CelesTrak SATCAT indisponível.',
    http: (s) => `SATCAT HTTP ${s}.`,
    noMatch: 'O SATCAT não retornou nenhum registro correspondente.',
    requestFailed: 'Falha na solicitação ao SATCAT.',
    ommNote: 'Os campos OMM acima são do conjunto de elementos.',
  },
  fr: {
    live: 'CelesTrak SATCAT · en direct',
    unavailable: 'CelesTrak SATCAT indisponible.',
    http: (s) => `SATCAT HTTP ${s}.`,
    noMatch: 'SATCAT n’a renvoyé aucun enregistrement correspondant.',
    requestFailed: 'Échec de la requête SATCAT.',
    ommNote: 'Les champs OMM ci-dessus proviennent du jeu d’éléments.',
  },
};

export function formatSatcatStatus(
  lang: string,
  state: 'idle' | 'live' | 'unavailable',
  error?: { code?: SatcatErrorCode | null; httpStatus?: number | null; detail?: string | null },
): string {
  if (state === 'idle') return 'SATCAT…';
  const loc = SATCAT_LOCALES[lang] ?? SATCAT_LOCALES.en;
  if (state === 'live') return loc.live;
  let reason = '';
  if (error?.code === 'http' && typeof error.httpStatus === 'number' && Number.isFinite(error.httpStatus)) {
    reason = loc.http(error.httpStatus);
  } else if (error?.code === 'no_match') {
    reason = loc.noMatch;
  } else if (error?.code === 'request') {
    reason = loc.requestFailed;
  } else if (error?.detail?.trim()) {
    reason = error.detail.trim();
  }
  return [loc.unavailable, reason, loc.ommNote].filter(Boolean).join(lang === 'zh' || lang === 'ja' ? '' : ' ');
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
    if (!response.ok) {
      return {
        state: 'unavailable',
        error: `SATCAT HTTP ${response.status}`,
        errorCode: 'http',
        httpStatus: response.status,
        record: null,
      };
    }
    const data: unknown = await response.json();
    const row = Array.isArray(data) ? data[0] : data;
    const record = satcatFromJson(row);
    if (!record || record.noradId !== noradId) {
      return {
        state: 'unavailable',
        error: 'SATCAT returned no matching record.',
        errorCode: 'no_match',
        httpStatus: null,
        record: null,
      };
    }
    return { state: 'live', error: null, errorCode: null, httpStatus: null, record };
  } catch (error) {
    return {
      state: 'unavailable',
      error: error instanceof Error ? error.message : 'SATCAT request failed',
      errorCode: 'request',
      httpStatus: null,
      record: null,
    };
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

export interface OsmPlace {
  label: string;
  lat: number;
  lon: number;
  osmId: number;
}

export async function searchNominatim(query: string): Promise<OsmPlace[]> {
  const path = `/search?format=jsonv2&limit=5&addressdetails=1&q=${encodeURIComponent(query)}`;
  const urls = [`/api/nominatim${path}`, `https://nominatim.openstreetmap.org${path}`];
  let lastError = 'Nominatim request failed';
  for (const url of urls) {
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12000),
      });
      const contentType = response.headers.get('content-type') ?? '';
      if (!response.ok || !contentType.includes('json')) {
        lastError = `Nominatim HTTP ${response.status}`;
        continue;
      }
      const data: unknown = await response.json();
      if (!Array.isArray(data)) continue;
      const places: OsmPlace[] = [];
      for (const row of data) {
        if (!row || typeof row !== 'object') continue;
        const record = row as { display_name?: unknown; lat?: unknown; lon?: unknown; osm_id?: unknown };
        const coords = finiteLatLon(record.lat, record.lon);
        if (typeof record.display_name !== 'string' || !coords) continue;
        places.push({
          label: record.display_name,
          lat: coords[0],
          lon: coords[1],
          osmId: Number(record.osm_id) || 0,
        });
      }
      return places;
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError;
    }
  }
  throw new Error(lastError);
}
