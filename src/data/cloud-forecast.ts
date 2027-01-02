export const CLOUD_SOURCE = 'https://open-meteo.com/';
const ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
export const CLOUD_MAX_AGE_MS = 30 * 60_000;
const HALF_HOUR_MS = 30 * 60_000;

export interface CloudCity { lat: number; lon: number }
export interface CloudHour { atMs: number; percent: number | null }
export interface CloudForecast { receivedMs: number; hours: CloudHour[] }

export function cloudCityKey(city: CloudCity) {
  if (!Number.isFinite(city.lat) || !Number.isFinite(city.lon) || Math.abs(city.lat) > 90 || Math.abs(city.lon) > 180) {
    throw new RangeError('Invalid forecast city coordinates');
  }
  // Only the city centre at about kilometre granularity, not precise GPS.
  return [city.lat.toFixed(2), city.lon.toFixed(2)].join(',');
}

export function cloudUrl(city: CloudCity) {
  const [latitude, longitude] = cloudCityKey(city).split(',');
  const url = new URL(ENDPOINT);
  url.search = new URLSearchParams({
    latitude, longitude, hourly: 'cloud_cover', timezone: 'GMT', timeformat: 'unixtime', forecast_days: '3',
  }).toString();
  return url;
}

export function parseCloudForecast(value: unknown, receivedMs: number): CloudForecast {
  if (!value || typeof value !== 'object' || !Number.isFinite(receivedMs)) throw new Error('Invalid cloud forecast');
  const raw = value as { hourly?: { time?: unknown; cloud_cover?: unknown }; hourly_units?: { cloud_cover?: unknown } };
  const { time, cloud_cover: cloud } = raw.hourly ?? {};
  if (raw.hourly_units?.cloud_cover !== '%' || !Array.isArray(time) || !Array.isArray(cloud)
    || time.length !== cloud.length || !time.length || time.length > 192) throw new Error('Missing hourly cloud forecast');
  let previous = -Infinity;
  const hours = time.map((second, i): CloudHour => {
    if (!Number.isSafeInteger(second) || second <= previous || Math.abs(second) > 8.64e12) throw new Error('Invalid forecast time');
    previous = second;
    const percent = cloud[i];
    return { atMs: second * 1000,
      percent: typeof percent === 'number' && Number.isFinite(percent) && percent >= 0 && percent <= 100 ? percent : null };
  });
  if (!hours.some((hour) => hour.percent !== null)) throw new Error('Cloud forecast unavailable');
  return { receivedMs, hours };
}

/** Match the nearest model hour within half an hour. Do not pad a missing forecast with an older one. */
export function cloudNear(forecast: CloudForecast, atMs: number): { atMs: number; percent: number } | null {
  if (!Number.isFinite(atMs)) return null;
  let closest: CloudHour | undefined;
  let distance = HALF_HOUR_MS + 1;
  for (const hour of forecast.hours) {
    const delta = Math.abs(hour.atMs - atMs);
    if (delta < distance) { closest = hour; distance = delta; }
  }
  if (!closest || closest.percent == null || distance > HALF_HOUR_MS) return null;
  return { atMs: closest.atMs, percent: closest.percent };
}

export async function requestCloudForecast(city: CloudCity, signal: AbortSignal): Promise<CloudForecast> {
  const response = await fetch(cloudUrl(city), {
    signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
  });
  if (!response.ok) throw new Error('Cloud forecast unavailable');
  return parseCloudForecast(await response.json(), Date.now());
}
