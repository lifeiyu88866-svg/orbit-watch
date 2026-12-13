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
