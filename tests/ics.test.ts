import { describe, expect, it } from 'vitest';
import { passesToIcs } from '../src/orbit/ics';
import type { Pass } from '../src/types';

function pass(overrides: Partial<Pass>): Pass {
  return {
    kind: 'pass',
    riseMs: Date.parse('2026-12-14T10:00:00Z'),
    riseExact: true,
    culminationMs: Date.parse('2026-12-14T10:05:00Z'),
    setMs: Date.parse('2026-12-14T10:10:00Z'),
    setExact: true,
    durationSec: 600,
    maxElevationDeg: 62.34,
    azimuthDeg: 123.4,
    minGroundKm: 300,
    inProgress: false,
    sunlit: true,
    observerSunElDeg: -12,
    visibleLikely: true,
    ...overrides,
  };
}

describe('passesToIcs', () => {
  it('builds events with UTC stamps and escapes text', () => {
    const ics = passesToIcs({
      satelliteName: 'ISS (ZARYA)',
      noradId: 25544,
      site: { kind: 'city', lat: 39.9075, lon: 116.39723, heightKm: 0.049, label: 'Beijing, China' },
      passes: [pass({}), pass({ riseMs: null })],
      nowMs: Date.parse('2026-12-13T00:00:00Z'),
    });
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain('DTSTART:20261214T100000Z');
    expect(ics).toContain('DTEND:20261214T101000Z');
    expect(ics).toContain('Beijing\\, China');
    expect(ics.replaceAll('\r\n ', '')).toContain('likely visible (estimate)');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
});

const site = { kind: 'city' as const, lat: 1.28967, lon: 103.85007, heightKm: 0.023, label: 'Singapore · SG' };
const riseMs = Date.parse('2026-12-26T10:00Z');
const event = pass({ riseMs, culminationMs: riseMs + 240000, setMs: riseMs + 480000, durationSec: 480 });
const args = { site, satelliteName: 'ISS', noradId: 25544, passes: [event], nowMs: riseMs - 7200000 };
const ids = (overrides: Partial<typeof args>) =>
  Array.from(passesToIcs({ ...args, ...overrides }).matchAll(/^UID:(.+)$/gm), m => m[1]);

it('identifies the exported UTC interval and site across exports, filters and translations', () => {
  const [uid] = ids({});
  expect(uid).toBe('3f0525115107787b6cfae057831231b3@orbit-watch');
  const other = pass({});
  const [first] = ids({ passes: [other] });
  expect(first).not.toBe(uid);
  expect(ids({ passes: [other, event] })).toEqual([first, uid]);
  expect(ids({ passes: [event, other] })).toEqual([uid, first]);
  expect(ids({ satelliteName: '国际空间站', site: { ...site, label: '新加坡' }, nowMs: riseMs })).toEqual([uid]);
  expect(ids({ site: { ...site, lon: 103.85008 } })).not.toEqual([uid]);
  expect(ids({ site: { ...site, heightKm: 0.2 } })).not.toEqual([uid]);
  expect(ids({ noradId: 20580 })).not.toEqual([uid]);
  expect(ids({ passes: [{ ...event, setMs: riseMs + 481000 }] })).not.toEqual([uid]);
});

it('emits a repeated interval once and omits incomplete or non-positive intervals at calendar precision', () => {
  expect(ids({ passes: [event, { ...event, riseMs: riseMs + 500 }, pass({ setMs: null }),
    pass({ riseMs: NaN }), pass({ riseMs, setMs: riseMs - 1000 }), pass({ riseMs, setMs: riseMs + 500 })] })).toEqual(ids({}));
});

it('folds escaped UTF-8 text on code point boundaries and counts the continuation space', () => {
  const name = 'x'.repeat(66) + '🌏' + 'é'.repeat(35) + '星';
  const label = '中文'.repeat(40);
  const text = passesToIcs({ ...args, satelliteName: name, site: { ...site, label: label + ',;\\\r\n一\r二\n三' } });
  const lines = text.split('\r\n');
  expect(lines.every(line => Buffer.byteLength(line) <= 75)).toBe(true);
  expect(lines).toContain('SUMMARY:' + 'x'.repeat(66));
  expect(lines).toContain(' 🌏' + 'é'.repeat(35));
  const logical = text.replaceAll('\r\n ', '').split('\r\n');
  expect(logical).toContain('SUMMARY:' + name + ' pass over ' + label + '\\,\\;\\\\\\n一\\n二\\n三');
  expect(logical).toContain('DESCRIPTION:Max elevation 62.3 deg at azimuth 123 deg. Visibility: likely visible (estimate). Estimate only\\; weather excluded.');
});

it('exports a name only for catalog cities, without changing site identity or the snapshot', () => {
  for (const kind of ['coords', 'osm', undefined] as const) {
    const custom = Object.freeze({ ...site, kind }); // Same spelling and coordinates as a public city.
    for (const lang of ['zh', 'en'] as const) {
      const ics = passesToIcs({ ...args, site: custom, lang }).replaceAll('\r\n ', '');
      expect(ics).not.toContain('Singapore');
      expect(ics).toContain(lang === 'zh' ? '自定义观测地点' : 'Custom observing site');
      expect(ics).toContain('UID:' + ids({})[0] + '\r\n');
    }
  }
  const custom = Object.freeze({ ...site, kind: 'coords' as const });
  const enLabel = 'Custom observing site';
  for (const lang of ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const) {
    const ics = passesToIcs({ ...args, site: custom, lang }).replaceAll('\r\n ', '');
    const summary = ics.match(/^SUMMARY:ISS pass over (.+)$/m)?.[1] ?? '';
    expect(summary.length).toBeGreaterThan(0);
    expect(summary).not.toContain('Singapore');
    expect(summary).not.toMatch(/  /);
    if (lang === 'en') expect(summary).toBe(enLabel);
    else expect(summary).not.toBe(enLabel);
    if (lang !== 'zh' && lang !== 'ja') expect(summary).not.toMatch(/\p{Script=Han}/u);
  }
});
