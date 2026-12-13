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
      observerLabel: 'Beijing, China',
      passes: [pass({}), pass({ riseMs: null })],
      nowMs: Date.parse('2026-12-13T00:00:00Z'),
    });
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain('DTSTART:20261214T100000Z');
    expect(ics).toContain('DTEND:20261214T101000Z');
    expect(ics).toContain('Beijing\\, China');
    expect(ics).toContain('likely visible (estimate)');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
});
