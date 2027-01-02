import type { Lang } from '../i18n';
import { finiteLatLon, finiteNum } from '../orbit/geo';

export interface GroundStation {
  id: number;
  name: string;
  lat: number;
  lon: number;
  altM: number | null;
  status: string;
}

export interface StationLoad {
  stations: GroundStation[];
  origin: 'live' | 'bundled' | 'unavailable';
  retrieved: string | null;
  source: string;
  url: string;
  error: string | null;
}

interface StationFile {
  source?: string;
  url?: string;
  retrieved?: string;
  stations?: unknown[];
}

const SOURCE = 'SatNOGS Network';
const URL = 'https://network.satnogs.org/api/stations/?format=json';
export const STATION_FETCH_TIMEOUT_MS = 12_000;

export interface StationDetail {
  name: string;
  id: number;
  lat: number;
  lon: number;
  status: string;
  online: boolean;
  source: string;
  url: string;
  retrieved: string | null;
}

export function describeStation(
  station: GroundStation,
  meta: { source: string; url: string; retrieved: string | null },
): StationDetail {
  return {
    name: station.name || 'Unknown',
    id: station.id,
    lat: station.lat,
    lon: station.lon,
    status: station.status || 'Unknown',
    online: station.status === 'Online',
    source: meta.source,
    url: meta.url,
    retrieved: meta.retrieved,
  };
}

const STATION_LABELS: Record<Lang, readonly [name: string, id: string, lat: string, lon: string, status: string]> = {
  en: ['Name', 'ID', 'Latitude', 'Longitude', 'Status'],
  zh: ['名称', 'ID', '纬度', '经度', '状态'],
  ja: ['名前', 'ID', '緯度', '経度', '状態'],
  ko: ['이름', 'ID', '위도', '경도', '상태'],
  ru: ['Название', 'ID', 'Широта', 'Долгота', 'Статус'],
  es: ['Nombre', 'ID', 'Latitud', 'Longitud', 'Estado'],
  pt: ['Nome', 'ID', 'Latitude', 'Longitude', 'Estado'],
  fr: ['Nom', 'ID', 'Latitude', 'Longitude', 'Statut'],
};

export function formatStationDetailFields(
  detail: StationDetail,
  formatUtc: (ms: number) => string,
  lang: Lang = 'en',
): {
  title: string;
  fields: ReadonlyArray<readonly [string, string]>;
  sourceLine: string;
} {
  const [name, id, lat, lon, status] = STATION_LABELS[lang] ?? STATION_LABELS.en;
  return {
    title: detail.name,
    fields: [
      [name, detail.name],
      [id, String(detail.id)],
      [lat, detail.lat.toFixed(5)],
      [lon, detail.lon.toFixed(5)],
      [status, detail.status],
    ],
    sourceLine: `${detail.source} · ${detail.retrieved ? formatUtc(Date.parse(detail.retrieved)) : '—'} · ${detail.url}`,
  };
}

export function formatStationRowLabel(station: Pick<GroundStation, 'name' | 'id' | 'status'>): string {
  return `${station.name || 'Unknown'} · ${station.id} · ${station.status || 'Unknown'}`;
}

export function stationsFromRows(rows: unknown[]): GroundStation[] {
  const stations: GroundStation[] = [];
  for (const row of rows) {
    let id: unknown, name: unknown, lat: unknown, lon: unknown, alt: unknown, status: unknown;
    if (Array.isArray(row)) [id, name, lat, lon, alt, status] = row;
    else if (row && typeof row === 'object') {
      const r = row as { id?: unknown; name?: unknown; lat?: unknown; lng?: unknown; altitude?: unknown; status?: unknown };
      id = r.id; name = r.name; lat = r.lat; lon = r.lng; alt = r.altitude; status = r.status;
    } else continue;
    const idN = finiteNum(id);
    const coords = finiteLatLon(lat, lon);
    if (idN === null || !coords) continue;
    stations.push({
      id: idN,
      name: typeof name === 'string' ? name : '',
      lat: coords[0],
      lon: coords[1],
      altM: typeof alt === 'number' && Number.isFinite(alt) ? alt : null,
      status: typeof status === 'string' ? status : '',
    });
  }
  return stations;
}

async function readBundled(): Promise<StationLoad> {
  const response = await fetch('/data/stations.json');
  if (!response.ok) {
    return { stations: [], origin: 'unavailable', retrieved: null, source: SOURCE, url: URL, error: `Bundled stations HTTP ${response.status}` };
  }
  const doc = (await response.json()) as StationFile;
  return {
    stations: stationsFromRows(Array.isArray(doc.stations) ? doc.stations : []),
    origin: 'bundled',
    retrieved: doc.retrieved ?? null,
    source: doc.source ?? SOURCE,
    url: doc.url ?? URL,
    error: null,
  };
}

export async function loadStations(timeoutMs = STATION_FETCH_TIMEOUT_MS): Promise<StationLoad> {
  try {
    const response = await fetch('/api/satnogs/api/stations/?format=json', { signal: AbortSignal.timeout(timeoutMs) });
    const contentType = response.headers.get('content-type') ?? '';
    if (response.ok && contentType.includes('json')) {
      const data: unknown = await response.json();
      if (Array.isArray(data)) {
        const stations = stationsFromRows(data);
        if (stations.length) {
          return {
            stations,
            origin: 'live',
            retrieved: new Date().toISOString(),
            source: SOURCE,
            url: URL,
            error: null,
          };
        }
      }
    }
    const bundled = await readBundled();
    bundled.error = `Live SatNOGS fetch failed (HTTP ${response.status}).`;
    return bundled;
  } catch (error) {
    const bundled = await readBundled().catch(() => null);
    const message = error instanceof Error ? error.message : 'SatNOGS request failed';
    if (bundled && bundled.stations.length) {
      bundled.error = `Live SatNOGS fetch failed: ${message}.`;
      return bundled;
    }
    return { stations: [], origin: 'unavailable', retrieved: null, source: SOURCE, url: URL, error: message };
  }
}
