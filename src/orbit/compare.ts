export interface OrbitSnapshot {
  id: number;
  name: string;
  inclinationDeg: number;
  periodMin: number;
  apoKm: number;
  periKm: number;
  eccentricity: number;
  altKm: number | null;
  latDeg: number | null;
  lonDeg: number | null;
  epochMs: number;
  origin: string;
}

export interface OrbitPair {
  aId: number;
  bId: number;
  dInclinationDeg: number;
  dPeriodMin: number;
  dAltKm: number | null;
}

/** Differences between orbits that were already propagated. No element is filled in. */
export function compareOrbits(rows: OrbitSnapshot[]): { rows: OrbitSnapshot[]; pairs: OrbitPair[] } {
  const pairs: OrbitPair[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    for (let j = i + 1; j < rows.length; j += 1) {
      const a = rows[i];
      const b = rows[j];
      pairs.push({
        aId: a.id,
        bId: b.id,
        dInclinationDeg: a.inclinationDeg - b.inclinationDeg,
        dPeriodMin: a.periodMin - b.periodMin,
        dAltKm: a.altKm != null && b.altKm != null ? a.altKm - b.altKm : null,
      });
    }
  }
  return { rows, pairs };
}
