import { describe, expect, it } from 'vitest';
import { sampleSkyPath, skyPointXY } from '../src/orbit/sky';
import { predictPasses } from '../src/orbit/passes';
import { satrecFromOmm } from '../src/orbit/propagate';
import { loadBundledEntries } from './helpers';

describe('sky chart geometry', () => {
  it('maps cardinal azimuths and zenith', () => {
    expect(skyPointXY(0, 0, 100, 100, 80)).toEqual({ x: 100, y: 20 });
    const east = skyPointXY(90, 0, 100, 100, 80);
    expect(east.x).toBeCloseTo(180);
    expect(east.y).toBeCloseTo(100);
    expect(skyPointXY(200, 90, 100, 100, 80)).toEqual({ x: 100, y: 100 });
    const south45 = skyPointXY(180, 45, 100, 100, 80);
    expect(south45.x).toBeCloseTo(100);
    expect(south45.y).toBeCloseTo(140);
  });

  it('samples a real ISS pass over Beijing', () => {
    const iss = loadBundledEntries().find((entry) => entry.noradId === 25544);
    expect(iss).toBeTruthy();
    const satrec = satrecFromOmm(iss!.omm);
    const observer = { latDeg: 39.9, lonDeg: 116.4, heightKm: 0 };
    const forecast = predictPasses({
      satrec,
      observer,
      start: new Date(iss!.epochMs),
      windowHours: 48,
      mode: 'sky',
      minElevationDeg: 10,
      radiusKm: 800,
      periodMin: 92.9,
    });
    expect(forecast.passes.length).toBeGreaterThan(0);
    const pass = forecast.passes[0];
    const path = sampleSkyPath(satrec, observer, pass.riseMs ?? pass.culminationMs, pass.setMs ?? pass.culminationMs);
    expect(path.length).toBeGreaterThan(50);
    const maxEl = Math.max(...path.map((point) => point.elDeg));
    expect(maxEl).toBeGreaterThanOrEqual(10);
    expect(Math.abs(maxEl - pass.maxElevationDeg)).toBeLessThan(3);
    for (const point of path) {
      expect(point.azDeg).toBeGreaterThanOrEqual(0);
      expect(point.azDeg).toBeLessThan(360);
    }
  });
});
