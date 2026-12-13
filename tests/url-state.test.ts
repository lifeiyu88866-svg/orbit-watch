import { describe, expect, it } from 'vitest';
import { formatUrlState, parseUrlState } from '../src/ui/url-state';

describe('url state', () => {
  it('round-trips satellite and time', () => {
    expect(parseUrlState(formatUrlState(25994, 1_765_000_000_000))).toEqual({
      satId: 25994,
      timeMs: 1_765_000_000_000,
    });
  });

  it('ignores missing or invalid values', () => {
    expect(parseUrlState('')).toEqual({ satId: null, timeMs: null });
    expect(parseUrlState('#sat=abc&t=-5')).toEqual({ satId: null, timeMs: null });
    expect(parseUrlState('#sat=25544')).toEqual({ satId: 25544, timeMs: null });
  });
});
