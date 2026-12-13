import { describe, expect, it } from 'vitest';
import { sanitizeWatchlist, toggleWatchlist } from '../src/ui/watchlist';

describe('watchlist', () => {
  it('toggles ids without mutating the input', () => {
    const list = [25544];
    expect(toggleWatchlist(list, 25994)).toEqual([25544, 25994]);
    expect(toggleWatchlist(list, 25544)).toEqual([]);
    expect(list).toEqual([25544]);
  });
  it('sanitizes persisted values', () => {
    expect(sanitizeWatchlist([25544, 25544, -1, 1.5, 'x', 25994])).toEqual([25544, 25994]);
    expect(sanitizeWatchlist(null)).toEqual([]);
  });
});
