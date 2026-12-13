import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { satcatFromJson } from '../src/data/library';
import { stationsFromRows } from '../src/data/stations';
import { sampleHistory } from '../src/orbit/history';
import { asNumber, periodMinutes } from '../src/orbit/metrics';
import { nextPassCountdown } from '../src/orbit/passes';
import { satrecFromOmm } from '../src/orbit/propagate';
import { shellColor } from '../src/orbit/shells';
import type { Pass } from '../src/types';
import { loadBundledEntries } from './helpers';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

describe('ORBIT WATCH 2.0', () => {
  it('colors Starlink shells from inclination and leaves odd orbits neutral', () => {
    expect(shellColor(53.16)[0]).toBeGreaterThan(0.9);
    expect(shellColor(43)[2]).toBeGreaterThan(0.9);
    expect(shellColor(10)).toEqual([0.82, 0.88, 1]);
  });

  it('samples a past ISS track from SGP4 without leaving LEO', () => {
    const iss = loadBundledEntries().find((entry) => entry.noradId === 25544);
    if (!iss) throw new Error('missing ISS');
    const end = new Date(iss.epochMs);
    const track = sampleHistory(satrecFromOmm(iss.omm), end, 90);
    expect(track.length).toBeGreaterThan(40);
    expect(track.every((point) => point.altKm > 300 && point.altKm < 500)).toBe(true);
    expect(Math.abs(track[0].lat - track[track.length - 1].lat)).toBeGreaterThan(1);
    expect(periodMinutes(asNumber(iss.omm.MEAN_MOTION))).toBeGreaterThan(90);
  });

  it('counts down to rise, then to set, and invents neither', () => {
    const pass: Pass = {
      kind: 'pass',
      riseMs: 1_000_000,
      riseExact: true,
      culminationMs: 1_300_000,
      setMs: 1_600_000,
      setExact: true,
      durationSec: 600,
      maxElevationDeg: 40,
      azimuthDeg: 10,
      minGroundKm: 400,
      inProgress: false,
      sunlit: true,
      observerSunElDeg: -12,
      visibleLikely: true,
    };
    expect(nextPassCountdown([pass], 900_000)).toEqual({ phase: 'upcoming', targetMs: 1_000_000, maxElevationDeg: 40 });
    expect(nextPassCountdown([pass], 1_200_000).phase).toBe('in-view');
    expect(nextPassCountdown([pass], 1_200_000).targetMs).toBe(1_600_000);
    expect(nextPassCountdown([pass], 2_000_000).phase).toBe('none');
    const open: Pass = { ...pass, riseMs: null, setMs: null, riseExact: false, setExact: false, kind: 'continuous', durationSec: null };
    expect(nextPassCountdown([open], 1_200_000)).toMatchObject({ phase: 'in-view', targetMs: null });
  });

  it('keeps only finite SatNOGS coordinates and a known station', () => {
    const doc = JSON.parse(readFileSync(resolve(root, 'public/data/stations.json'), 'utf8')) as { stations: unknown[] };
    const stations = stationsFromRows(doc.stations);
    expect(stations.length).toBeGreaterThan(1000);
    const athens = stations.find((station) => station.id === 1);
    expect(athens?.name).toContain('Hackerspace');
    expect(athens?.lat).toBeCloseTo(38.01697, 4);
    expect(athens?.lon).toBeCloseTo(23.7314, 4);
    expect(stationsFromRows([[1, 'Bad', 120, 0, 0, 'Online'], [2, 'OK', 10, 20, null, 'Offline']])).toEqual([
      { id: 2, name: 'OK', lat: 10, lon: 20, altM: null, status: 'Offline' },
    ]);
  });

  it('reads SATCAT fields and treats blanks as unknown', () => {
    const record = satcatFromJson({
      OBJECT_NAME: 'ISS (ZARYA)',
      OBJECT_ID: '1998-067A',
      NORAD_CAT_ID: 25544,
      OBJECT_TYPE: 'PAY',
      OPS_STATUS_CODE: '+',
      OWNER: 'ISS',
      LAUNCH_DATE: '1998-11-20',
      LAUNCH_SITE: 'TYMSC',
      DECAY_DATE: '',
      PERIOD: 92.91,
      INCLINATION: 51.63,
      APOGEE: 422,
      PERIGEE: 412,
      RCS: 399.0524,
      ORBIT_CENTER: 'EA',
      ORBIT_TYPE: 'ORB',
    });
    expect(record?.launchDate).toBe('1998-11-20');
    expect(record?.decayDate).toBeNull();
    expect(record?.owner).toBe('ISS');
    const sites = JSON.parse(readFileSync(resolve(root, 'public/data/launch-sites.json'), 'utf8')) as {
      sites: { code: string; description: string }[];
    };
    const tyuratam = sites.sites.find((site) => site.code === 'TYMSC');
    expect(tyuratam?.description).toContain('Baikonur');
  });
});
