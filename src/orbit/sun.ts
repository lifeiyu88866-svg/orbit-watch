import { eciToEcf, gstime, jday, sunPos } from './sgp4';

export function solarDeclinationDeg(date: Date): number {
  return (sunPos(jday(date)).decl * 180) / Math.PI;
}

/** Unit sun direction in the same scene frame as the globe. */
export function sunDirectionScene(date: Date): { x: number; y: number; z: number } {
  const { rsun } = sunPos(jday(date));
  const ecf = eciToEcf(rsun, gstime(date));
  const x = ecf.x;
  const y = ecf.z;
  const z = -ecf.y;
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len };
}
