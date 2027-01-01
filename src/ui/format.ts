import type { Lang } from '../i18n';

export function formatNumber(value: number, digits: number): string {
  if (!Number.isFinite(value)) return '—';
  return value.toFixed(digits);
}

export function formatDuration(seconds: number, lang: Lang): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (lang === 'zh') {
    if (hours > 0) return `${hours}小时${minutes}分${secs}秒`;
    if (minutes > 0) return `${minutes}分${secs}秒`;
    return `${secs}秒`;
  }
  if (hours > 0) return `${hours}h ${minutes}m ${secs}s`;
  if (minutes > 0) return `${minutes}m ${secs}s`;
  return `${secs}s`;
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

export function formatOffset(deltaMs: number, lang: Lang): string {
  const sign = deltaMs >= 0 ? '+' : '−';
  const abs = Math.abs(deltaMs);
  const totalSec = Math.round(abs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const p = (value: number) => String(value).padStart(2, '0');
  const clock = `${sign}${p(hours)}:${p(minutes)}:${p(seconds)}`;
  return lang === 'zh' ? `模拟 ${clock}` : `SIM ${clock}`;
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
