const SYNODIC_DAYS = 29.53058867;
const KNOWN_NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14);

export interface MoonPhase {
  ageDays: number;
  illumination: number;
  elongationDeg: number;
}

/** Low-precision lunar phase from the synodic month (not an ephemeris). */
export function moonPhase(date: Date): MoonPhase {
  const age = (((date.getTime() - KNOWN_NEW_MOON_MS) / 86400000) % SYNODIC_DAYS + SYNODIC_DAYS) % SYNODIC_DAYS;
  const phaseAngle = (age / SYNODIC_DAYS) * Math.PI * 2;
  return {
    ageDays: age,
    illumination: (1 - Math.cos(phaseAngle)) / 2,
    elongationDeg: (age / SYNODIC_DAYS) * 360,
  };
}
