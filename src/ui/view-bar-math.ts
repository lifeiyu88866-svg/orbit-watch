export interface ViewBarItemRect {
  offsetLeft: number;
  offsetWidth: number;
}

export const VIEW_BAR_EDGE_PX = 48;

export function itemEnd(item: ViewBarItemRect): number {
  return item.offsetLeft + item.offsetWidth;
}

export interface ViewBarClipResult {
  hidePrev: boolean;
  hideNext: boolean;
  from: number;
  to: number;
  firstVisibleIndex: number;
}

export function computeViewBarClip(
  scrollLeft: number,
  clientWidth: number,
  scrollWidth: number,
  items: readonly ViewBarItemRect[],
  edge = VIEW_BAR_EDGE_PX,
): ViewBarClipResult {
  const x = Math.round(scrollLeft);
  const left = x <= 0 ? 0 : edge;
  const right = x + clientWidth >= scrollWidth ? 0 : edge;
  let firstVisibleIndex = -1;
  let lastVisibleIndex = -1;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const okLeft = !left || item.offsetLeft >= x + left;
    const okRight = !right || itemEnd(item) <= x + clientWidth - right;
    if (okLeft && okRight) {
      if (firstVisibleIndex === -1) firstVisibleIndex = i;
      lastVisibleIndex = i;
    }
  }
  const from = firstVisibleIndex !== -1 && left ? items[firstVisibleIndex].offsetLeft - x : left;
  const to = lastVisibleIndex !== -1 && right ? clientWidth + x - itemEnd(items[lastVisibleIndex]) : right;
  return {
    hidePrev: !left,
    hideNext: !right,
    from,
    to,
    firstVisibleIndex,
  };
}

export function computeRevealScrollLeft(
  scrollLeft: number,
  clientWidth: number,
  item: ViewBarItemRect,
  edge = VIEW_BAR_EDGE_PX,
): number {
  const left = item.offsetLeft - edge;
  const right = itemEnd(item) + edge - clientWidth;
  if (left < scrollLeft) return left;
  if (right > scrollLeft) return right;
  return scrollLeft;
}

export function findPageTarget(
  scrollLeft: number,
  clientWidth: number,
  items: readonly ViewBarItemRect[],
  forward: boolean,
  edge = VIEW_BAR_EDGE_PX,
): { index: number; scrollLeft: number } | null {
  const x = Math.round(scrollLeft);
  if (forward) {
    const index = items.findIndex((item) => itemEnd(item) > x + clientWidth - edge);
    if (index === -1) return null;
    return { index, scrollLeft: items[index].offsetLeft - edge };
  }
  for (let i = items.length - 1; i >= 0; i -= 1) {
    if (items[i].offsetLeft < x + edge) {
      return { index: i, scrollLeft: itemEnd(items[i]) + edge - clientWidth };
    }
  }
  return null;
}
