import { describe, expect, it } from 'vitest';
import { formatHistoryHover, pickHistoryPoint, renderHistoryChart } from '../src/ui/charts';
import type { TleSet } from '../src/orbit/legacy';

const sampleSets: TleSet[] = [
  { noradId: 25544, epochMs: Date.parse('2020-01-01T00:00:00Z'), inclinationDeg: 51.64, meanMotion: 15.49, eccentricity: 0.0005, line1: '', line2: '' },
  { noradId: 25544, epochMs: Date.parse('2022-01-01T00:00:00Z'), inclinationDeg: 51.65, meanMotion: 15.50, eccentricity: 0.0005, line1: '', line2: '' },
  { noradId: 25544, epochMs: Date.parse('2024-01-01T00:00:00Z'), inclinationDeg: 51.63, meanMotion: 15.51, eccentricity: 0.0005, line1: '', line2: '' },
];

describe('history chart helpers', () => {
  it('picks the nearest epoch across the plotted canvas range and guards empty inputs', () => {
    expect(pickHistoryPoint([], 100, 0, 640, 640)).toBeNull();
    expect(pickHistoryPoint(sampleSets, 100, 0, 0, 640)).toBeNull();
    expect(pickHistoryPoint(sampleSets, 0, 0, 640, 640)?.epochMs).toBe(sampleSets[0].epochMs);
    expect(pickHistoryPoint(sampleSets, 320, 0, 640, 640)?.epochMs).toBe(sampleSets[1].epochMs);
    expect(pickHistoryPoint(sampleSets, 640, 0, 640, 640)?.epochMs).toBe(sampleSets[2].epochMs);
  });

  it('formats bilingual hover text cleanly', () => {
    const zh = formatHistoryHover('BASE', sampleSets[1], 'zh');
    expect(zh).toContain('BASE\n');
    expect(zh).toContain('倾角 51.6500°');
    expect(zh).toContain('平均运动 15.50000 rev/day');
    const en = formatHistoryHover('BASE', sampleSets[1], 'en');
    expect(en).toContain('inclination 51.6500°');
    expect(en).toContain('mean motion 15.50000 rev/day');
  });

  it('hides canvas and clears legend when given fewer than two points or no summary', () => {
    const canvas = { hidden: false, width: 640, height: 200, getContext: () => ({}) } as unknown as HTMLCanvasElement;
    const legend = { textContent: 'stale' } as unknown as HTMLElement;
    expect(renderHistoryChart(canvas, legend, [sampleSets[0]], null, 'en')).toBe('');
    expect(canvas.hidden).toBe(true);
    expect(legend.textContent).toBe('');
  });
});
