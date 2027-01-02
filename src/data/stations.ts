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

export function formatStationDetailFields(
  detail: StationDetail,
  formatUtc: (ms: number) => string,
  zh = false,
): {
  title: string;
  fields: ReadonlyArray<readonly [string, string]>;
  sourceLine: string;
} {
  return {
    title: detail.name,
    fields: [
      [zh ? '名称' : 'Name', detail.name],
      ['ID', String(detail.id)],
      [zh ? '纬度' : 'Latitude', detail.lat.toFixed(5)],
      [zh ? '经度' : 'Longitude', detail.lon.toFixed(5)],
      [zh ? '状态' : 'Status', detail.status],
    ],
    sourceLine: `${detail.source} · ${detail.retrieved ? formatUtc(Date.parse(detail.retrieved)) : '—'} · ${detail.url}`,
  };
}

export function formatStationRowLabel(station: Pick<GroundStation, 'name' | 'id' | 'status'>): string {
  return `${station.name || 'Unknown'} · ${station.id} · ${station.status || 'Unknown'}`;
}

function finiteNum(raw: unknown): number | null {
  if (raw === null || raw === '' || typeof raw === 'boolean') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function stationsFromRows(rows: unknown[]): GroundStation[] {
  const stations: GroundStation[] = [];
  for (const row of rows) {
    if (Array.isArray(row)) {
      const [id, name, lat, lon, alt, status] = row;
      const idN = finiteNum(id);
      const latN = finiteNum(lat);
      const lonN = finiteNum(lon);
      if (idN === null || latN === null || lonN === null) continue;
      if (latN < -90 || latN > 90 || lonN < -180 || lonN > 180) continue;
      stations.push({
        id: idN,
        name: typeof name === 'string' ? name : '',
        lat: latN,
        lon: lonN,
        altM: typeof alt === 'number' && Number.isFinite(alt) ? alt : null,
        status: typeof status === 'string' ? status : '',
      });
      continue;
    }
    if (!row || typeof row !== 'object') continue;
    const record = row as { id?: unknown; name?: unknown; lat?: unknown; lng?: unknown; altitude?: unknown; status?: unknown };
    const idN = finiteNum(record.id);
    const latN = finiteNum(record.lat);
    const lonN = finiteNum(record.lng);
    if (idN === null || latN === null || lonN === null) continue;
    if (latN < -90 || latN > 90 || lonN < -180 || lonN > 180) continue;
    stations.push({
      id: idN,
      name: typeof record.name === 'string' ? record.name : '',
      lat: latN,
      lon: lonN,
      altM: typeof record.altitude === 'number' && Number.isFinite(record.altitude) ? record.altitude : null,
      status: typeof record.status === 'string' ? record.status : '',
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

export async function loadStations(): Promise<StationLoad> {
  try {
    const response = await fetch('/api/satnogs/api/stations/?format=json', { signal: AbortSignal.timeout(30000) });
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
