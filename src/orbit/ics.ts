import type { Lang } from '../i18n';
import type { Pass } from '../types';

const CUSTOM_SITE_LABELS: Record<Lang, string> = {
  en: 'Custom observing site',
  zh: '自定义观测地点',
  ja: 'カスタム観測地点',
  ko: '사용자 지정 관측 위치',
  ru: 'Пользовательская точка наблюдения',
  es: 'Lugar de observación personalizado',
  pt: 'Local de observação personalizado',
  fr: 'Site d’observation personnalisé',
};

function stamp(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function escapeText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n?|\n/g, '\\n');
}

export interface CalendarSite {
  lat: number;
  lon: number;
  heightKm: number;
  label: string;
  kind?: 'city' | 'coords' | 'osm';
}

// Identify the exported interval at the actual prediction site, independent of display names.
// FNV-1a 128 keeps coordinates out of the UID, but does not anonymize the event.
function eventUid(noradId: number, start: string, end: string, site: CalendarSite): string {
  const key = JSON.stringify([noradId, start, end, site.lat, site.lon, site.heightKm]);
  let hash = 0x6c62272e07bb014262b821756295c58dn;
  for (const byte of new TextEncoder().encode(key)) {
    hash = BigInt.asUintN(128, (hash ^ BigInt(byte)) * 0x1000000000000000000013bn);
  }
  return hash.toString(16).padStart(32, '0') + '@orbit-watch';
}

// RFC 5545 §3.1: split only between code points. The continuation space costs one octet.
function fold(line: string): string {
  let out = '';
  let used = 0;
  for (const char of line) {
    const cp = char.codePointAt(0)!;
    const size = cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
    if (used + size > 75) {
      out += '\r\n ';
      used = 1;
    }
    out += char;
    used += size;
  }
  return out;
}

/** iCalendar for forecast passes; only passes with both rise and set become events. */
export function passesToIcs(args: {
  satelliteName: string;
  noradId: number;
  site: CalendarSite;
  lang?: Lang;
  passes: Pass[];
  nowMs: number;
}): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ORBIT WATCH//passes//EN',
    'CALSCALE:GREGORIAN',
  ];
  // Only a catalog city has a public label. Unknown sources stay private too.
  const label = args.site.kind === 'city' ? args.site.label
    : (CUSTOM_SITE_LABELS[args.lang ?? 'en'] ?? CUSTOM_SITE_LABELS.en);
  const seen = new Set<string>();
  for (const pass of args.passes) {
    if (pass.riseMs == null || pass.setMs == null || !Number.isFinite(pass.riseMs) || !Number.isFinite(pass.setMs)) continue;
    const start = stamp(pass.riseMs);
    const end = stamp(pass.setMs);
    if (end <= start) continue;
    const uid = eventUid(args.noradId, start, end, args.site);
    if (seen.has(uid)) continue;
    seen.add(uid);
    const visibility = pass.visibleLikely
      ? 'likely visible (estimate)'
      : pass.sunlit
        ? 'observer in daylight/twilight'
        : 'in Earth shadow';
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${stamp(args.nowMs)}`,
      `DTSTART:${start}`,
      `DTEND:${end}`,
      `SUMMARY:${escapeText(`${args.satelliteName} pass over ${label}`)}`,
      `DESCRIPTION:${escapeText(
        `Max elevation ${pass.maxElevationDeg.toFixed(1)} deg at azimuth ${pass.azimuthDeg.toFixed(0)} deg. Visibility: ${visibility}. Estimate only; weather excluded.`,
      )}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
