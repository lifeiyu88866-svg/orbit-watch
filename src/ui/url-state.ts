import { SOLAR_BODIES, type SolarBody, type SolarId } from '../orbit/solar-system';

export interface UrlState {
  satId: number | null;
  timeMs: number | null;
  solarBody?: SolarBody;
}

export function formatSolarHash(id: SolarId, timeMs: number): string | null {
  // Cover the satellite era through 2100, including historical simulations.
  if (!(timeMs >= Date.UTC(1957, 0, 1) && timeMs < Date.UTC(2101, 0, 1))) return null;
  return `#solar=${id}&utc=${new Date(timeMs).toISOString()}`;
}

export function parseUrlState(hash: string): UrlState {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  if (params.has('solar')) {
    const solarBody = SOLAR_BODIES.find(body => body.id === params.get('solar'));
    const timeMs = Date.parse(params.get('utc') ?? '');
    // Require an exact round trip to reject normalized dates, duplicates and mixed links.
    return solarBody && hash === formatSolarHash(solarBody.id, timeMs)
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
