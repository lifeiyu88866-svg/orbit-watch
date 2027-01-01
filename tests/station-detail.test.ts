import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { describeStation, formatStationDetailFields, formatStationRowLabel, stationsFromRows } from '../src/data/stations';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

describe('ground station details', () => {
  it('matches the SatNOGS snapshot for station 1, including fields the panel shows', () => {
    const doc = JSON.parse(readFileSync(resolve(root, 'public/data/stations.json'), 'utf8')) as {
      source: string;
      url: string;
      retrieved: string;
      stations: unknown[];
    };
    const stations = stationsFromRows(doc.stations);
    const station = stations.find((item) => item.id === 1);
    expect(station).toBeTruthy();
    const detail = describeStation(station!, { source: doc.source, url: doc.url, retrieved: doc.retrieved });
    expect(detail.name).toBe('Hackerspace.gr 1');
    expect(detail.id).toBe(1);
    expect(detail.lat).toBeCloseTo(38.01697, 5);
    expect(detail.lon).toBeCloseTo(23.7314, 5);
    expect(detail.status).toBe(station!.status);
    expect(detail.online).toBe(station!.status === 'Online');
    expect(detail.source).toBe('SatNOGS Network');
    expect(detail.url).toContain('network.satnogs.org');
    expect(detail.retrieved).toBe(doc.retrieved);

    const formatted = formatStationDetailFields(detail, (ms) => new Date(ms).toISOString());
    expect(formatted.title).toBe('Hackerspace.gr 1');
    expect(formatted.fields).toEqual([
      ['Name', 'Hackerspace.gr 1'],
      ['ID', '1'],
      ['Latitude', detail.lat.toFixed(5)],
      ['Longitude', detail.lon.toFixed(5)],
      ['Status', station!.status],
    ]);
    expect(formatStationDetailFields(detail, (ms) => new Date(ms).toISOString(), true).fields).toEqual([
      ['名称', 'Hackerspace.gr 1'],
      ['ID', '1'],
      ['纬度', detail.lat.toFixed(5)],
      ['经度', detail.lon.toFixed(5)],
      ['状态', station!.status],
    ]);
    expect(formatted.sourceLine).toContain('SatNOGS Network');
    expect(formatted.sourceLine).toContain(detail.url);
    expect(formatStationDetailFields({ ...detail, retrieved: null }, () => 'NEVER').sourceLine).toContain(' · — · ');
    expect(formatStationRowLabel(station!)).toBe(`Hackerspace.gr 1 · 1 · ${station!.status}`);
    expect(formatStationRowLabel({ name: '', id: 9, status: '' })).toBe('Unknown · 9 · Unknown');
  });
});
