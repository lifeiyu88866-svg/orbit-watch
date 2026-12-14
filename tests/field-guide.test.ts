import { describe, expect, it } from 'vitest';
import { displayRemaining, fieldMoment, shortestTurn } from '../src/orbit/field-guide';

describe('phone field guide', () => {
  const interval = { startMs: 10000, endMs: 20000 };
  it('separates awaiting the pass, tracking it, and a completed pass', () => {
    expect(fieldMoment(interval, 8000, null)).toEqual({ phase: 'waiting', at: 10000, remainingMs: 2000 });
    expect(fieldMoment(interval, 14000, null)).toEqual({ phase: 'tracking', at: 14000, remainingMs: 6000 });
    expect(fieldMoment(interval, 20000, null)).toEqual({ phase: 'ended', at: 20000, remainingMs: 0 });
  });
  it('clamps the independent rehearsal clock to a known pass', () => {
    expect(fieldMoment(interval, 8000, 15000)).toEqual({ phase: 'rehearsal', at: 15000, remainingMs: 0 });
    expect(fieldMoment(interval, 8000, 28000).at).toBe(20000);
    expect(fieldMoment(interval, 8000, 100).at).toBe(10000);
  });
  it('uses the shorter turn on both sides of true north', () => {
    expect(shortestTurn(350, 10)).toBe(20);
    expect(shortestTurn(10, 350)).toBe(-20);
    expect(shortestTurn(270, 90)).toBe(-180);
    expect(shortestTurn(360, 0)).toBe(0);
  });
  it('shows hours only when needed and does not round down the countdown', () => {
    expect(displayRemaining(60001)).toBe('01:01');
    expect(displayRemaining(3601000)).toBe('01:00:01');
    expect(displayRemaining(-10)).toBe('00:00');
  });
});
