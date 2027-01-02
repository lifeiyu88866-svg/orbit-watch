import { describe, expect, it } from 'vitest';
import {
  computeRevealScrollLeft,
  computeViewBarClip,
  findPageTarget,
  type ViewBarItemRect,
} from '../src/ui/view-bar-math';

const items: ViewBarItemRect[] = [
  { offsetLeft: 0, offsetWidth: 80 },
  { offsetLeft: 88, offsetWidth: 90 },
  { offsetLeft: 186, offsetWidth: 110 },
  { offsetLeft: 304, offsetWidth: 96 },
];

describe('view-bar-math', () => {
  it('computes clip insets and arrow visibility at start, middle, and end', () => {
    const start = computeViewBarClip(0, 240, 400, items);
    expect(start.hidePrev).toBe(true);
    expect(start.hideNext).toBe(false);
    expect(start.firstVisibleIndex).toBe(0);
    expect(start.from).toBe(0);
    expect(start.to).toBe(240 - 178);

    const mid = computeViewBarClip(40, 240, 400, items);
    expect(mid.hidePrev).toBe(false);
    expect(mid.hideNext).toBe(false);
    expect(mid.firstVisibleIndex).toBe(1);
    expect(mid.from).toBe(48);

    const end = computeViewBarClip(160, 240, 400, items);
    expect(end.hidePrev).toBe(false);
    expect(end.hideNext).toBe(true);
    expect(end.to).toBe(0);
  });

  it('keeps scrollLeft unchanged when item is already within the safe inset', () => {
    expect(computeRevealScrollLeft(40, 260, items[1])).toBe(40);
    expect(computeRevealScrollLeft(200, 260, items[0])).toBe(-48);
    expect(computeRevealScrollLeft(0, 220, items[3])).toBe(400 + 48 - 220);
  });

  it('selects forward and backward page targets', () => {
    expect(findPageTarget(0, 240, items, true)).toEqual({ index: 2, scrollLeft: 186 - 48 });
    expect(findPageTarget(180, 240, items, false)).toEqual({ index: 2, scrollLeft: 296 + 48 - 240 });
    expect(findPageTarget(0, 500, items, true)).toBeNull();
    expect(findPageTarget(0, 240, [], false)).toBeNull();
  });
});
