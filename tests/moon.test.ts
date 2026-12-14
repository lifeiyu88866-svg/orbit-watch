import { describe, expect, it } from 'vitest';
import { moonPhase } from '../src/orbit/moon';

describe('moonPhase', () => {
  it('is dark at a known new moon and bright half a cycle later', () => {
    const newMoon = moonPhase(new Date(Date.UTC(2000, 0, 6, 18, 14)));
    expect(newMoon.illumination).toBeLessThan(0.01);
    const full = moonPhase(new Date(Date.UTC(2000, 0, 21, 4, 40)));
    expect(full.illumination).toBeGreaterThan(0.99);
  });
  it('age stays inside one synodic month', () => {
    const phase = moonPhase(new Date(Date.UTC(2026, 11, 13, 15, 31)));
    expect(phase.ageDays).toBeGreaterThanOrEqual(0);
    expect(phase.ageDays).toBeLessThan(29.54);
    expect(phase.illumination).toBeGreaterThanOrEqual(0);
    expect(phase.illumination).toBeLessThanOrEqual(1);
  });
});
