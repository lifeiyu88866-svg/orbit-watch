import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeStation, formatStationDetailFields, formatStationRowLabel, loadStations, STATION_FETCH_TIMEOUT_MS, stationsFromRows } from '../src/data/stations';
import { LANGS } from '../src/i18n';

afterEach(() => {
  vi.restoreAllMocks();
});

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
    expect(formatStationDetailFields(detail, (ms) => new Date(ms).toISOString(), 'zh').fields).toEqual([
      ['名称', 'Hackerspace.gr 1'],
      ['ID', '1'],
      ['纬度', detail.lat.toFixed(5)],
      ['经度', detail.lon.toFixed(5)],
      ['状态', station!.status],
    ]);
    const enLabels = formatted.fields.map(([k]) => k);
    for (const lang of LANGS) {
      const labels = formatStationDetailFields(detail, (ms) => new Date(ms).toISOString(), lang).fields.map(([k]) => k);
      expect(labels, `${lang} field count`).toHaveLength(5);
      expect(labels[1], `${lang} ID label`).toBe('ID');
      for (const label of labels) {
        expect(label.trim().length, `${lang} empty`).toBeGreaterThan(0);
        expect(label, `${lang} double space`).not.toMatch(/ {2}/);
        if (lang !== 'zh' && lang !== 'ja') {
          expect(label, `${lang} Han residue`).not.toMatch(/[\u4e00-\u9fff]/);
        }
      }
      if (lang !== 'en') {
        expect(labels[0], `${lang} name localized`).not.toBe(enLabels[0]);
        expect(labels[4], `${lang} status localized`).not.toBe(enLabels[4]);
      }
    }
    expect(formatted.sourceLine).toContain('SatNOGS Network');
    expect(formatted.sourceLine).toContain(detail.url);
    expect(formatStationDetailFields({ ...detail, retrieved: null }, () => 'NEVER').sourceLine).toContain(' · — · ');
    expect(formatStationRowLabel(station!)).toBe(`Hackerspace.gr 1 · 1 · ${station!.status}`);
    expect(formatStationRowLabel({ name: '', id: 9, status: '' })).toBe('Unknown · 9 · Unknown');
  });

  it('handles long names, empty metadata, boundary coordinates, and invalid rows', () => {
    const longName = 'VeryLongGroundStationNameWithoutSpaces_'.repeat(3);
    const longUrl = `https://example.org/${'segment/'.repeat(12)}stations.json`;
    const detail = describeStation(
      { id: 42, name: '', lat: 0, lon: -122.4194, altM: null, status: '' },
      { source: 'SatNOGS', url: longUrl, retrieved: null },
    );
    expect(detail.name).toBe('Unknown');
    expect(detail.status).toBe('Unknown');
    expect(detail.online).toBe(false);

    const formatted = formatStationDetailFields({ ...detail, name: longName }, () => 'NEVER');
    expect(formatted.title).toBe(longName);
    expect(formatted.fields).toEqual([
      ['Name', longName],
      ['ID', '42'],
      ['Latitude', '0.00000'],
      ['Longitude', '-122.41940'],
      ['Status', 'Unknown'],
    ]);
    expect(formatted.sourceLine).toBe(`SatNOGS · — · ${longUrl}`);

    const parsed = stationsFromRows([
      [1, 'Valid', 90, -180, 10, 'Online'],
      [2, 'BadLat', 91, 0, 0, 'Online'],
      [3, 'BadLon', 0, 181, 0, 'Online'],
      [4, 'NaNCoord', Number.NaN, 0, 0, 'Online'],
      [null, 'NullId', 0, 0, 0, 'Online'],
      ['', 'EmptyId', 0, 0, 0, 'Online'],
      [false, 'BoolId', 0, 0, 0, 'Online'],
      [6, 'InfAlt', 10, 20, Number.POSITIVE_INFINITY, 'Online'],
      { id: 5, name: 'Obj', lat: -90, lng: 180, altitude: 'n/a', status: 'Offline' },
      { id: 7, name: 'NaNAlt', lat: 10, lng: 20, altitude: Number.NaN, status: 'Online' },
      null,
    ]);
    expect(parsed.map((s) => s.id)).toEqual([1, 6, 5, 7]);
    expect(parsed[1].altM).toBeNull();
    expect(parsed[2].altM).toBeNull();
    expect(parsed[3].altM).toBeNull();
  });

  it('bounds live SatNOGS fetch below the 15s server proxy timeout and falls back to bundled stations on abort', async () => {
    expect(STATION_FETCH_TIMEOUT_MS).toBeGreaterThan(0);
    expect(STATION_FETCH_TIMEOUT_MS).toBeLessThan(15_000);

    const seenSignals: (AbortSignal | undefined)[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('/api/satnogs/')) {
        seenSignals.push(init?.signal ?? undefined);
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(init.signal?.reason ?? new DOMException('Timed out', 'TimeoutError'));
          });
        });
      }
      if (url === '/data/stations.json') {
        return new Response(JSON.stringify({
          source: 'SatNOGS Network',
          url: 'https://network.satnogs.org/api/stations/?format=json',
          retrieved: '2026-12-01T00:00:00Z',
          stations: [[1, 'Fallback Station', 38.01697, 23.7314, 100, 'Online']],
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }));

    const loaded = await loadStations(25);
    expect(seenSignals).toHaveLength(1);
    expect(seenSignals[0]?.aborted).toBe(true);
    expect(loaded.origin).toBe('bundled');
    expect(loaded.stations).toHaveLength(1);
    expect(loaded.stations[0].name).toBe('Fallback Station');
    expect(loaded.error).toMatch(/Live SatNOGS fetch failed:/);
  });
});
