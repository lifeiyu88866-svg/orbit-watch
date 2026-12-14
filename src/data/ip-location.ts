export interface IpLocation {
  ip: string;
  city: string;
  region: string;
  country: string;
  lat: number;
  lon: number;
}

/** Parse an ipwho.is response; null when unusable. */
export function parseIpWho(doc: unknown): IpLocation | null {
  const d = doc as Record<string, unknown> | null;
  if (!d || d.success !== true || typeof d.ip !== 'string') return null;
  const lat = Number(d.latitude);
  const lon = Number(d.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return {
    ip: d.ip,
    city: String(d.city ?? ''),
    region: String(d.region ?? ''),
    country: String(d.country ?? ''),
    lat,
    lon,
  };
}

/** Parse an ipapi.co response; null when unusable. */
export function parseIpApi(doc: unknown): IpLocation | null {
  const d = doc as Record<string, unknown> | null;
  if (!d || d.error || typeof d.ip !== 'string') return null;
  const lat = Number(d.latitude);
  const lon = Number(d.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return {
    ip: d.ip,
    city: String(d.city ?? ''),
    region: String(d.region ?? ''),
    country: String(d.country_name ?? ''),
    lat,
    lon,
  };
}

/** Current public IP and its approximate location (proxy/VPN exit point). */
export async function fetchIpLocation(
  fetcher: typeof fetch = fetch,
): Promise<IpLocation | null> {
  try {
    const res = await fetcher('https://ipwho.is/');
    if (res.ok) {
      const parsed = parseIpWho(await res.json());
      if (parsed) return parsed;
    }
  } catch {
    // fall through to the second provider
  }
  try {
    const res = await fetcher('https://ipapi.co/json/');
    if (res.ok) return parseIpApi(await res.json());
  } catch {
    // both providers unreachable
  }
  return null;
}
