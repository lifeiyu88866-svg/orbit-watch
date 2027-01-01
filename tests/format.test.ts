import { describe, expect, it } from 'vitest';
import { formatClockLine, nextPassInMs, reminderDelayMs } from '../src/ui/format';

describe('next pass countdown', () => {
  it('counts to rise, then culmination while up, then next pass', () => {
    const passes = [
      { riseMs: 1000, culminationMs: 2000, setMs: 3000 },
      { riseMs: 10000, culminationMs: 11000, setMs: 12000 },
    ];
    expect(nextPassInMs(passes, 0)).toBe(1000);
    expect(nextPassInMs(passes, 1500)).toBe(500);
    expect(nextPassInMs(passes, 2500)).toBe(7500);
    expect(nextPassInMs(passes, 13000)).toBeNull();
    expect(nextPassInMs([], 0)).toBeNull();
  });
});

describe('pass reminder delay', () => {
  it('fires five minutes before the next future rise', () => {
    const passes = [{ riseMs: 1000 }, { riseMs: 3_600_000 }];
    expect(reminderDelayMs(passes, 2000)).toBe(3_600_000 - 300_000 - 2000);
    expect(reminderDelayMs(passes, 3_400_000)).toBe(0);
    expect(reminderDelayMs(passes, 3_700_000)).toBeNull();
    expect(reminderDelayMs([{ riseMs: null }], 0)).toBeNull();
  });
});

describe('formatClockLine', () => {
  it('zero-pads local and UTC clock fields consistently', () => {
    const sample = new Date(Date.UTC(2026, 0, 2, 3, 4, 5));
    const line = formatClockLine(sample, 'Jan 2');
    expect(line).toMatch(/^Jan 2 \d{2}:\d{2}:\d{2} · UTC 03:04:05$/);
  });
});
