/** Shareable view state in the URL hash: #sat=<norad>&t=<epoch ms>. */
export interface UrlState {
  satId: number | null;
  timeMs: number | null;
}

export function parseUrlState(hash: string): UrlState {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const sat = Number(params.get('sat'));
  const time = Number(params.get('t'));
  return {
    satId: Number.isInteger(sat) && sat > 0 ? sat : null,
    timeMs: Number.isFinite(time) && time > 0 ? time : null,
  };
}

export function formatUrlState(satId: number, timeMs: number): string {
  return `#sat=${satId}&t=${Math.round(timeMs)}`;
}
