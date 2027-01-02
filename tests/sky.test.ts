import { describe, expect, it } from 'vitest';
import { sampleSkyPath, sampleSkyTrack, skyPointXY, skySegments } from '../src/orbit/sky';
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

describe('Tonight sky route', () => {
  it('draws a real pass with samples inside the requested time range', () => {
    const iss = loadBundledEntries().find((entry) => entry.noradId === 25544)!;
    const satrec = satrecFromOmm(iss.omm);
    const observer = { latDeg: 39.9, lonDeg: 116.4, heightKm: 0 };
    const start = new Date('2026-12-13T10:00:00Z');
    const forecast = predictPasses({ satrec, observer, start, windowHours: 12, mode: 'sky',
      minElevationDeg: 10, radiusKm: 0, periodMin: 92.9 });
    const pass = forecast.passes.find(p => p.riseMs !== null && p.setMs !== null && p.visibleLikely)!;
    expect(pass).toBeTruthy();
    const window = { startMs: start.getTime(), endMs: start.getTime() + 12 * 3600000 };
    const track = sampleSkyTrack(satrec, observer, pass, window)!;
    expect(track).toBeTruthy();
    expect(track.start.tMs).toBeLessThan(track.peak.tMs);
    expect(track.peak.tMs).toBeLessThan(track.end.tMs);
    expect(track.peak.elDeg).toBeCloseTo(pass.maxElevationDeg, 0);
    expect(track.samples.some(point => point?.favorable)).toBe(true);
    expect(track.startsAtThreshold && track.endsAtThreshold).toBe(true);
    const later = sampleSkyTrack(satrec, observer, pass, { ...window, startMs: pass.culminationMs })!;
    expect(later.start.tMs).toBeGreaterThanOrEqual(Math.floor(pass.culminationMs));
    expect(later.startsAtThreshold).toBe(false);
  });
  it('leaves propagation gaps open and never calls a mixed segment favorable', () => {
    const p = (tMs: number, favorable: boolean) => ({ tMs, favorable, azDeg: 1, elDeg: 50 });
    const spans = skySegments([p(0,true),p(1,true),null,p(3,true),p(4,false)]);
    expect(spans.map(x=>[x.from.tMs,x.to.tMs,x.favorable])).toEqual([[0,1,true],[3,4,false]]);
  });
});
