import { afterEach, expect, it, vi } from 'vitest';
import { fetchSatcat, formatOmmFields, formatSatcatFields, formatSatcatStatus, satcatFromJson } from '../src/data/library';

afterEach(() => vi.unstubAllGlobals());

it('keeps missing and nonnumeric SATCAT measurements unknown', () => {
  const unknown = { periodMin: null, inclinationDeg: null, apogeeKm: null, perigeeKm: null, rcsM2: null };
  expect(satcatFromJson({ NORAD_CAT_ID: 42 })).toMatchObject(unknown);
  for (const value of [null, '', ' \t ', false, true, [], [0], {}, NaN, Infinity, '1e999', '0x10', '12 km']) {
    expect(satcatFromJson({ NORAD_CAT_ID: 42, PERIOD: value, INCLINATION: value,
      APOGEE: value, PERIGEE: value, RCS: value }), JSON.stringify(value)).toMatchObject(unknown);
  }
});

it('reads finite numbers and decimal strings including explicit zeros', () => {
  expect(satcatFromJson({ NORAD_CAT_ID: ' 00042 ', OWNER: ' DEMO ', PERIOD: ' 60.5 ', INCLINATION: 12.5,
    APOGEE: '0', PERIGEE: 0, RCS: '2.5e-2' })).toMatchObject({
    noradId: 42, owner: 'DEMO', periodMin: 60.5, inclinationDeg: 12.5, apogeeKm: 0, perigeeKm: 0, rcsM2: 0.025,
  });
});

it('requires a positive safe integer ID or its digit string', () => {
  for (const id of [undefined, null, 0, -1, 1.5, 2 ** 53, '', ' ', '0', '1.5', '1e2', '0x2a', true, [42], {}]) {
    expect(satcatFromJson({ NORAD_CAT_ID: id }), JSON.stringify(id)).toBeNull();
  }
});

it('only displays metadata for the requested ID', async () => {
  const row = { NORAD_CAT_ID: '42', OWNER: 'DEMO', RCS: 0 };
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  for (const data of [row, [row]]) {
    request.mockResolvedValueOnce(Response.json(data));
    expect(await fetchSatcat(42)).toMatchObject({ state: 'live', record: { noradId: 42, owner: 'DEMO', rcsM2: 0 } });
    request.mockResolvedValueOnce(Response.json(data));
    expect(await fetchSatcat(43)).toMatchObject({ state: 'unavailable', record: null });
  }
});

it('formats SATCAT detail rows with launch-site lookup and unknown fallback', () => {
  const record = satcatFromJson({
    NORAD_CAT_ID: 25544,
    OBJECT_TYPE: 'PAY',
    OPS_STATUS_CODE: '+',
    OWNER: 'ISS',
    LAUNCH_DATE: '1998-11-20',
    LAUNCH_SITE: 'TTMTR',
    PERIOD: 92.91,
    APOGEE: 420.4,
    PERIGEE: 416.2,
    RCS: 391.23456,
    ORBIT_CENTER: 'EA',
    ORBIT_TYPE: 'ORB',
  });
  const sites = new Map([['TTMTR', 'Baikonur Cosmodrome']]);
  const fmt = (value: number, digits: number) => value.toFixed(digits);
  const rows = Object.fromEntries(formatSatcatFields(record, sites, '—', fmt));
  expect(rows.LAUNCH_SITE).toBe('TTMTR · Baikonur Cosmodrome');
  expect(rows.DECAY_DATE).toBe('—');
  expect(rows.SATCAT_PERIOD).toBe('92.91 min');
  expect(rows.APOGEE).toBe('420 km');
  expect(rows.RCS).toBe('391.2346 m²');

  const empty = Object.fromEntries(formatSatcatFields(null, sites, '?', fmt));
  expect(empty.OBJECT_TYPE).toBe('?');
  expect(empty.LAUNCH_SITE).toBe('?');
});

it('formats OMM detail rows with numeric precision and unknown fallbacks', () => {
  const rows = Object.fromEntries(formatOmmFields(
    {
      name: 'ISS (ZARYA)',
      noradId: 25544,
      objectId: '1998-067A',
      group: 'stations',
      epochMs: 0,
      omm: {
        INCLINATION: '51.6416',
        ECCENTRICITY: 0.00051234,
        MEAN_MOTION: 15.5,
        RA_OF_ASC_NODE: 120.5,
        BSTAR: '',
      },
    },
    '—',
    (ms) => `UTC:${ms}`,
    (value, digits) => value.toFixed(digits),
    (value) => {
      const n = Number(value);
      return value == null || value === '' || !Number.isFinite(n) ? null : n;
    },
  ));
  expect(rows.OBJECT_NAME).toBe('ISS (ZARYA)');
  expect(rows.NORAD_CAT_ID).toBe('25544');
  expect(rows.EPOCH).toBe('UTC:0');
  expect(rows.INCLINATION).toBe('51.6416°');
  expect(rows.ECCENTRICITY).toBe('0.0005123');
  expect(rows.MEAN_MOTION).toBe('15.50000000 rev/day');
  expect(rows.BSTAR).toBe('—');
  expect(rows.ELEMENT_SET_NO).toBe('—');
});

it('returns structured error codes and localizes SATCAT status across all 8 locales with en fallback', async () => {
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  request.mockResolvedValueOnce(new Response('oops', { status: 503 }));
  expect(await fetchSatcat(25544)).toMatchObject({ state: 'unavailable', errorCode: 'http', httpStatus: 503, record: null });
  request.mockResolvedValueOnce(Response.json([]));
  expect(await fetchSatcat(25544)).toMatchObject({ state: 'unavailable', errorCode: 'no_match', httpStatus: null, record: null });
  request.mockRejectedValueOnce(new Error('network down'));
  expect(await fetchSatcat(25544)).toMatchObject({ state: 'unavailable', errorCode: 'request', httpStatus: null, record: null });

  const enLive = formatSatcatStatus('en', 'live');
  const enHttp = formatSatcatStatus('en', 'unavailable', { code: 'http', httpStatus: 503 });
  const enNoMatch = formatSatcatStatus('en', 'unavailable', { code: 'no_match' });
  const enReq = formatSatcatStatus('en', 'unavailable', { code: 'request' });
  expect(formatSatcatStatus('xx', 'live')).toBe(enLive);
  expect(formatSatcatStatus('xx', 'unavailable', { code: 'http', httpStatus: 503 })).toBe(enHttp);
  expect(formatSatcatStatus('en', 'idle')).toBe('SATCAT…');

  for (const lang of ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const) {
    const live = formatSatcatStatus(lang, 'live');
    const http = formatSatcatStatus(lang, 'unavailable', { code: 'http', httpStatus: 503 });
    const noMatch = formatSatcatStatus(lang, 'unavailable', { code: 'no_match' });
    const req = formatSatcatStatus(lang, 'unavailable', { code: 'request' });
    for (const s of [live, http, noMatch, req]) {
      expect(s.trim().length).toBeGreaterThan(0);
      expect(s).not.toMatch(/  /);
      expect(s).not.toMatch(/。 /);
      if (lang !== 'zh' && lang !== 'ja') expect(s).not.toMatch(/\p{Script=Han}/u);
    }
    expect(http).toContain('503');
    if (lang !== 'en') {
      expect(live).not.toBe(enLive);
      expect(http).not.toBe(enHttp);
      expect(noMatch).not.toBe(enNoMatch);
      expect(req).not.toBe(enReq);
    }
  }
});
