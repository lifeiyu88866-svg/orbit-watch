import type { SolarId } from '../orbit/solar-bodies';

export const SOLAR_IDS: readonly SolarId[] = [
  'sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune',
];

export interface UrlState {
  satId: number | null;
  timeMs: number | null;
  solarBody?: SolarId;
}

function inSolarRange(timeMs: number): boolean {
  // Cover the satellite era through 2100, including historical simulations.
  return timeMs >= Date.UTC(1957, 0, 1) && timeMs < Date.UTC(2101, 0, 1);
}

/** Native date and time fields supply calendar components, independent of the device zone. */
export function parseSolarUtc(date: string, time: string): number | null {
  const iso = `${date}T${time.length === 5 ? time + ':00' : time}.000Z`;
  const ms = Date.parse(iso);
  // Date.parse can roll an impossible day into the following month.
  return inSolarRange(ms) && new Date(ms).toISOString() === iso ? ms : null;
}

/** Use the browser's canonical hostname, including expanded IPv4 and compressed IPv6. */
export function isLocalViewHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return host === 'localhost' || host.endsWith('.localhost')
    || /^127(?:\.\d{1,3}){3}$/.test(host) || host === '[::1]'
    || /^\[::ffff:7f[0-9a-f]{2}:[0-9a-f]{1,4}\]$/.test(host)
    || host === '0.0.0.0' || host === '[::]';
}

export function formatSolarHash(id: SolarId, timeMs: number): string | null {
  if (!inSolarRange(timeMs)) return null;
  return `#solar=${id}&utc=${new Date(timeMs).toISOString()}`;
}

export function parseUrlState(hash: string): UrlState {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  if (params.has('solar')) {
    const raw = params.get('solar');
    const solarBody = SOLAR_IDS.find(id => id === raw);
    const timeMs = Date.parse(params.get('utc') ?? '');
    // Require an exact round trip to reject normalized dates, duplicates and mixed links.
    return solarBody && hash === formatSolarHash(solarBody, timeMs)
      ? { satId: null, timeMs, solarBody }
      : { satId: null, timeMs: null };
  }
  const sat = Number(params.get('sat'));
  const time = Number(params.get('t'));
  return {
    satId: Number.isInteger(sat) && sat > 0 ? sat : null,
    timeMs: Number.isFinite(time) && time > 0 ? time : null,
  };
}

export function formatUrlState(satId: number, timeMs: number): string {
  return `#sat=${satId}&t=${Math.round(timeMs)}`;
}
