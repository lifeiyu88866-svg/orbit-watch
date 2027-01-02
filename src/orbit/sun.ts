import { jday, sunPos } from './sgp4';

export function solarDeclinationDeg(date: Date): number {
  return (sunPos(jday(date)).decl * 180) / Math.PI;
}
