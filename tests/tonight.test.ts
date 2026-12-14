import { describe, expect, it } from 'vitest';
import type { Pass } from '../src/types';
import { compassIndex, matchTonightTargets, tonightRows, tonightWindow, type TonightPass } from '../src/orbit/tonight';

const iso = (value: string) => Date.parse(value);

describe('tonight’s local observing window', () => {
  it('uses the observing city’s civil time, not the browser zone', () => {
    expect(tonightWindow(iso('2026-12-14T07:30:00Z'), 'Asia/Singapore')).toEqual({
      startMs: iso('2026-12-14T10:00:00Z'),
      endMs: iso('2026-12-14T22:00:00Z'),
    });
  });

  it('keeps the current night after local midnight and excludes elapsed time', () => {
    const now = iso('2026-12-14T19:10:00Z');
    expect(tonightWindow(now, 'Asia/Singapore')).toEqual({
      startMs: now,
      endMs: iso('2026-12-14T22:00:00Z'),
    });
  });

  it('accounts for daylight saving between the two local boundaries', () => {
    const window = tonightWindow(iso('2026-03-07T20:30:00Z'), 'America/New_York');
    expect(window).toEqual({
      startMs: iso('2026-03-07T23:00:00Z'),
      endMs: iso('2026-03-08T10:00:00Z'),
    });
  });

  it('handles fractional-hour offsets and the date rollover', () => {
    const window = tonightWindow(iso('2026-12-31T09:00:00Z'), 'Asia/Kathmandu');
    expect(window.endMs - window.startMs).toBe(12 * 3_600_000);
    expect(window.startMs).toBe(iso('2026-12-31T12:15:00Z'));
    expect(window.endMs).toBe(iso('2027-01-01T00:15:00Z'));
  });

  it('begins a new window at exactly 06:00 local', () => {
    expect(tonightWindow(iso('2026-12-14T22:00:00Z'), 'Asia/Singapore')).toEqual({
      startMs: iso('2026-12-15T10:00:00Z'),
      endMs: iso('2026-12-15T22:00:00Z'),
    });
  });
});

const row = (culminationMs: number, visibleLikely: boolean, noradId: number): TonightPass => ({
  noradId, name: 'Example', epochMs: 0, origin: 'bundled',
  pass: { culminationMs, visibleLikely } as Pass,
});

describe('tonight’s forecast display', () => {
  it('filters by peak time, optionally filters visibility, and sorts without changing inputs', () => {
    const rows = [row(17, true, 1), row(20, true, 2), row(13, false, 3), row(9, true, 4), row(10, true, 5)];
    const period = { startMs: 10, endMs: 20 };
    expect(tonightRows(rows, period, true).map((v) => v.noradId)).toEqual([5, 1]);
    expect(tonightRows(rows, period, false).map((v) => v.noradId)).toEqual([5, 3, 1]);
    expect(rows[0].noradId).toBe(1);
  });

  it('wraps directions near north rather than producing a ninth point', () => {
    expect([-1, 0, 45, 180, 315, 359, 360].map(compassIndex)).toEqual([0, 0, 1, 4, 7, 0, 0]);
  });

  it('keeps a pass still above the elevation threshold even after its peak', () => {
    const active = row(9, true, 2);
    active.pass = { ...active.pass, kind: 'pass', riseMs: 5, setMs: 13 };
    const done = row(8, true, 3);
    done.pass = { ...done.pass, kind: 'pass', riseMs: 4, setMs: 9 };
    expect(tonightRows([active, done], { startMs: 10, endMs: 20 }, false)).toEqual([active]);
  });

  it('finds localized aliases and exact NORAD IDs without fuzzy numeric matches', () => {
    const catalog = [
      { name: 'ISS DEB', noradId: 255440 }, { name: 'ISS (ZARYA)', noradId: 25544 },
      { name: 'CSS (TIANHE)', noradId: 48274 }, { name: 'HST', noradId: 20580 },
    ];
    expect(matchTonightTargets(catalog, 'ISS').map(x => x.noradId)).toEqual([25544, 255440]);
    expect(matchTonightTargets(catalog, 'NORAD #２５５４４').map(x => x.noradId)).toEqual([25544]);
    expect(matchTonightTargets(catalog, '中国空间站').map(x => x.noradId)).toEqual([48274]);
    expect(matchTonightTargets(catalog, '哈勃').map(x => x.noradId)).toEqual([20580]);
    expect(matchTonightTargets(catalog, '2554')).toEqual([]);
  });
});
