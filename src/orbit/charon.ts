// Circular fit in geometric ICRF km about Pluto Barycenter (9). See SOLAR_ATLAS.md.
// First axis points toward Charon at the epoch, second a quarter turn later.
const epoch = Date.UTC(2026, 0);
const x = [.51839365, .36808168, -.77187039];
const y = [-.52104962, -.57975733, -.62640940];
export const plutoOrbitKm = 2131.51;
export const charonOrbitKm = 17464.25;

export function plutoCharon(utc: number) {
  if (!(utc >= epoch && utc < Date.UTC(2027, 0))) return;
  const turns = (utc - epoch) / (6.387222 * 86400000) % 1;
  const a = turns * 2 * Math.PI;
  const axis = x.map((v, i) => v * Math.cos(a) + y[i] * Math.sin(a));
  const pluto = axis.map(v => -plutoOrbitKm * v);
  const charon = axis.map(v => charonOrbitKm * v);
  const separation = Math.hypot(...charon.map((v, i) => v - pluto[i]));
  return { pluto, charon, separation, angle: turns * 360 };
}
