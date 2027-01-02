import type { Lang } from '../i18n';

export function formatNumber(value: number, digits: number): string {
  if (!Number.isFinite(value)) return '—';
  return value.toFixed(digits);
}

const LATIN_DURATION: readonly [string, string, string, string] = [' h', ' min', ' s', ' '];
const DURATION_UNITS: Record<Lang, readonly [string, string, string, string]> = {
  en: ['h', 'm', 's', ' '],
  zh: ['小时', '分', '秒', ''],
  ja: ['時間', '分', '秒', ''],
  ko: ['시간', '분', '초', ' '],
  ru: [' ч', ' мин', ' с', ' '],
  es: LATIN_DURATION,
  pt: LATIN_DURATION,
  fr: LATIN_DURATION,
};

export function formatDuration(seconds: number, lang: Lang): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const [hu, mu, su, sep] = DURATION_UNITS[lang] ?? DURATION_UNITS.en;
  if (hours > 0) return `${hours}${hu}${sep}${minutes}${mu}${sep}${secs}${su}`;
  if (minutes > 0) return `${minutes}${mu}${sep}${secs}${su}`;
  return `${secs}${su}`;
}

export function formatInstant(ms: number, timeZone: string | null): { utc: string; local: string | null } {
  const date = new Date(ms);
  const utc = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  if (!timeZone) return { utc: `${utc} UTC`, local: null };
  const local = new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'shortOffset',
  }).format(date);
  return { utc: `${utc} UTC`, local };
}

const SIM_PREFIX: Record<Lang, string> = {
  en: 'SIM',
  zh: '模拟',
  ja: '模擬',
  ko: '모의',
  ru: 'СИМ',
  es: 'SIM',
  pt: 'SIM',
  fr: 'SIM',
};

export function formatOffset(deltaMs: number, lang: Lang): string {
  const sign = deltaMs >= 0 ? '+' : '−';
  const abs = Math.abs(deltaMs);
  const totalSec = Math.round(abs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const p = (value: number) => String(value).padStart(2, '0');
  const clock = `${sign}${p(hours)}:${p(minutes)}:${p(seconds)}`;
  return `${SIM_PREFIX[lang]} ${clock}`;
}

/** Milliseconds until the next pass event (rise, or culmination if already up). */
export function nextPassInMs(
  passes: { riseMs: number | null; culminationMs: number; setMs: number | null }[],
  nowMs: number,
): number | null {
  for (const pass of passes) {
    if (pass.riseMs != null && pass.riseMs > nowMs) return pass.riseMs - nowMs;
    if (pass.culminationMs > nowMs && (pass.setMs == null || pass.setMs > nowMs)) {
      return pass.culminationMs - nowMs;
    }
  }
  return null;
}

/** Delay until a reminder `leadMin` before the next future rise, or null. */
export function reminderDelayMs(
  passes: { riseMs: number | null }[],
  nowMs: number,
  leadMin = 5,
): number | null {
  for (const pass of passes) {
    if (pass.riseMs == null || pass.riseMs <= nowMs) continue;
    return Math.max(0, pass.riseMs - leadMin * 60_000 - nowMs);
  }
  return null;
}

export function formatClockLine(now: Date, dateText: string): string {
  const p = (value: number) => String(value).padStart(2, '0');
  return `${dateText} ${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())} · UTC ${p(now.getUTCHours())}:${p(now.getUTCMinutes())}:${p(now.getUTCSeconds())}`;
}

export function triggerBlobDownload(blob: Blob, filename: string, revokeDelayMs = 1000): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), revokeDelayMs);
}

export function readStorage(key: string): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function readJsonStorage<T>(key: string): T | null {
  const raw = readStorage(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export interface TogglePrefSpec<K extends string> {
  id: K;
  key: string;
  apply: (on: boolean) => void;
  defaultOn?: boolean;
  restore?: boolean;
}

export function createTogglePrefs<K extends string>(specs: ReadonlyArray<TogglePrefSpec<K>>) {
  const state = {} as Record<K, boolean>;
  const byId = new Map<K, TogglePrefSpec<K>>();
  for (const spec of specs) {
    const defaultOn = spec.defaultOn ?? true;
    const stored = spec.restore === false ? null : readStorage(spec.key);
    const on = stored == null ? defaultOn : (defaultOn ? stored !== 'off' : stored === 'on');
    state[spec.id] = on;
    byId.set(spec.id, spec);
    if (on !== defaultOn) spec.apply(on);
  }
  return {
    get: (id: K): boolean => state[id],
    toggle: (id: K, persist = true): boolean => {
      const spec = byId.get(id);
      if (!spec) return false;
      const next = !state[id];
      state[id] = next;
      spec.apply(next);
      if (persist) writeStorage(spec.key, next ? 'on' : 'off');
      return next;
    },
  };
}

export function setPressed(el: Pick<Element, 'setAttribute'>, active: boolean): void {
  el.setAttribute('aria-pressed', String(active));
}

export function setExpanded(el: Pick<Element, 'setAttribute'>, expanded: boolean): void {
  el.setAttribute('aria-expanded', String(expanded));
}

export function syncToggleState(
  el: Pick<Element, 'setAttribute' | 'classList'>,
  active: boolean,
  className = 'on',
): void {
  el.classList.toggle(className, active);
  setPressed(el, active);
}

export type EscapeTarget = 'help' | 'console' | 'more' | 'station' | 'lunar' | null;

export function resolveEscapePanel(state: {
  helpOpen: boolean;
  consoleOpen: boolean;
  modalOpen?: boolean;
  moreOpen?: boolean;
  stationOpen?: boolean;
  lunarOpen?: boolean;
}): EscapeTarget {
  if (state.modalOpen) return null;
  if (state.helpOpen) return 'help';
  if (state.consoleOpen) return 'console';
  if (state.moreOpen) return 'more';
  if (state.stationOpen) return 'station';
  if (state.lunarOpen) return 'lunar';
  return null;
}

export function resolveFocusTarget<T extends { isConnected: boolean }>(
  opener: T | null | undefined,
  hiddenContainer: { contains(node: unknown): boolean },
  fallback: T,
): T {
  return opener && opener.isConnected && !hiddenContainer.contains(opener) ? opener : fallback;
}

export function runKeyAction(key: string, table: Readonly<Record<string, () => void>>): boolean {
  const fn = table[key.toLowerCase()];
  if (!fn) return false;
  fn();
  return true;
}
