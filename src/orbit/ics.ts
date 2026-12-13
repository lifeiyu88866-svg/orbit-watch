import type { Pass } from '../types';

function stamp(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function escapeText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/** iCalendar for forecast passes; only passes with both rise and set become events. */
export function passesToIcs(args: {
  satelliteName: string;
  noradId: number;
  observerLabel: string;
  passes: Pass[];
  nowMs: number;
}): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ORBIT WATCH//passes//EN',
    'CALSCALE:GREGORIAN',
  ];
  args.passes.forEach((pass, index) => {
    if (pass.riseMs == null || pass.setMs == null) return;
    const visibility = pass.visibleLikely
      ? 'likely visible (estimate)'
      : pass.sunlit
        ? 'observer in daylight/twilight'
        : 'in Earth shadow';
    lines.push(
      'BEGIN:VEVENT',
      `UID:orbit-watch-${args.noradId}-${pass.riseMs}-${index}@orbit-watch`,
      `DTSTAMP:${stamp(args.nowMs)}`,
      `DTSTART:${stamp(pass.riseMs)}`,
      `DTEND:${stamp(pass.setMs)}`,
      `SUMMARY:${escapeText(`${args.satelliteName} pass over ${args.observerLabel}`)}`,
      `DESCRIPTION:${escapeText(
        `Max elevation ${pass.maxElevationDeg.toFixed(1)} deg at azimuth ${pass.azimuthDeg.toFixed(0)} deg. Visibility: ${visibility}. Estimate only; weather excluded.`,
      )}`,
      'END:VEVENT',
    );
  });
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}
