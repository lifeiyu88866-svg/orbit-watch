const feeds = {
  quakes: { url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson', mb: 2, rows: 5000 },
  flights: { url: 'https://opensky-network.org/api/states/all', mb: 8, rows: 40000 },
  aurora: { url: 'https://services.swpc.noaa.gov/json/ovation_aurora_latest.json', mb: 3, rows: 66000 },
};
export type Feed = keyof typeof feeds;
export type FeedPoint = [lon: number, lat: number, value: number];

const minute = 60000;
function epoch(ms: number, latest: number) {
  // Reject mismatched units, fabricated future snapshots and invalid dates.
  return Number.isSafeInteger(ms) && ms >= Date.UTC(2000, 0) && ms <= latest ? ms : undefined;
}

function utc(value: unknown, latest: number) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(value)) return;
  const ms = epoch(Date.parse(value), latest);
  if (ms && new Date(ms).toISOString().slice(0, 19) === value.slice(0, 19)) return ms;
}

export function parseFeed(key: Feed, text: string, now: number) {
  const data = JSON.parse(text);
  const quake = key === 'quakes', flight = key === 'flights';
  // OpenSky explicitly returns null for no observations. A missing key is invalid.
  if (flight && data?.states === null) data.states = [];
  const rows = quake ? data?.features : flight ? data?.states : data?.coordinates;
  if (!Array.isArray(rows) || rows.length > feeds[key].rows ||
      (quake && data.metadata?.status != null && data.metadata.status !== 200)) throw Error('Invalid feed');

  const points: FeedPoint[] = [];
  for (const row of rows) {
    const a = quake ? row?.geometry?.coordinates : row;
    if (!Array.isArray(a)) throw Error('Invalid row');
    const [x, y] = flight ? [a[5], a[6]] : a;
    if (flight) {
      if (typeof a[8] !== 'boolean') throw Error('Invalid state');
      if (a[8] || x === null || y === null) continue;
    }
    const value = quake ? row.properties?.mag ?? 4.5 : flight ? a[7] ?? 0 : a[2];
    if (![x, y, value].every(Number.isFinite) || Math.abs(y) > 90 ||
        (key === 'aurora' ? x < 0 || x > 360 : Math.abs(x) > 180)) throw Error('Invalid point');
    if (key === 'aurora' && value < 12) continue;
    points.push([x > 180 ? x - 360 : x, y, value]);
  }

  // USGS feed generation (ms), OpenSky state snapshot (s), SWPC input and valid times.
  const latest = now + 5 * minute;
  const time = quake ? epoch(data.metadata?.generated, latest)
    : flight ? epoch(typeof data.time === 'number' ? data.time * 1000 : NaN, latest)
    : utc(data['Observation Time'], latest);
  const valid = key === 'aurora' ? utc(data['Forecast Time'], latest + 90 * minute) : undefined;
  // App age warnings. Never substitute the download time or the simulation clock.
  const staleAt = Math.min(time ? time + (flight ? 2 : quake ? 20 : 30) * minute : Infinity,
    valid ? valid + 10 * minute : Infinity);
  return { points, time, valid, staleAt };
}

export async function loadFeed(key: Feed, signal: AbortSignal) {
  const { url, mb } = feeds[key];
  const response = await fetch(url, { signal, credentials: 'omit', redirect: 'error' });
  if (!response.ok) throw Error('HTTP ' + response.status);
  if (!response.body) throw Error('Missing body');
  // Bound decoded bytes even when Content-Length is compressed or missing.
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0, text = '';
  for (;;) {
    const { done, value } = await reader.read();
    signal.throwIfAborted();
    if (done) return parseFeed(key, text + decoder.decode(), Date.now());
    size += value.byteLength;
    if (size > mb * 1024 * 1024) throw Error('Feed too large');
    text += decoder.decode(value, { stream: true });
  }
}
