const MU_KM3_S2 = 398600.4418;
const EARTH_KM = 6378.137;

export function asNumber(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return n;
}

export function periodMinutes(meanMotionRevPerDay: number): number {
  return 1440 / meanMotionRevPerDay;
}

export function meanElements(meanMotionRevPerDay: number, eccentricity: number): {
  semiMajorKm: number;
  apoKm: number;
  periKm: number;
} {
  const n = (meanMotionRevPerDay * 2 * Math.PI) / 86400;
  const semiMajorKm = Math.cbrt(MU_KM3_S2 / (n * n));
  return {
    semiMajorKm,
    apoKm: semiMajorKm * (1 + eccentricity) - EARTH_KM,
    periKm: semiMajorKm * (1 - eccentricity) - EARTH_KM,
  };
}

export function parseEpochMs(epoch: string): number {
  const trimmed = epoch.trim();
  const withZone = /[zZ]$|[+-]\d\d:?\d\d$/.test(trimmed) ? trimmed : `${trimmed}Z`;
  return Date.parse(withZone);
}

/** Rough decay-risk band from mean perigee altitude. Not a reentry prediction. */
export function decayRisk(periKm: number): 'high' | 'elevated' | 'low' {
  if (periKm < 250) return 'high';
  if (periKm < 400) return 'elevated';
  return 'low';
}
