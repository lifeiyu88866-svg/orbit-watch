export interface IpLocation {
  ip: string;
  city: string;
  region: string;
  country: string;
  lat: number;
  lon: number;
}

function finiteCoord(raw: unknown, maxAbs: number): number | null {
  if (raw === null || raw === '' || typeof raw === 'boolean') return null;
  const n = Number(raw);
  return Number.isFinite(n) && Math.abs(n) <= maxAbs ? n : null;
}

/** Parse an ipwho.is response; null when unusable. */
export function parseIpWho(doc: unknown): IpLocation | null {
  const d = doc as Record<string, unknown> | null;
  if (!d || d.success !== true || typeof d.ip !== 'string') return null;
  const lat = finiteCoord(d.latitude, 90);
  const lon = finiteCoord(d.longitude, 180);
  if (lat === null || lon === null) return null;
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
  const lat = finiteCoord(d.latitude, 90);
  const lon = finiteCoord(d.longitude, 180);
  if (lat === null || lon === null) return null;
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
