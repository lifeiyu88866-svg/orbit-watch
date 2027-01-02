import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawDistribution } from '../src/ui/distribution';

function makeMockCanvas(width: number, height: number, hasCtx = true) {
  const fillRects: Array<{ color: string; x: number; y: number; w: number; h: number }> = [];
  const fillTexts: Array<{ text: string; x: number; y: number }> = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    font: '',
    setTransform: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn((x: number, y: number, w: number, h: number) => {
      fillRects.push({ color: ctx.fillStyle, x, y, w, h });
    }),
    fillText: vi.fn((text: string, x: number, y: number) => {
      fillTexts.push({ text, x, y });
    }),
  };
  const canvas = {
    clientWidth: width,
    clientHeight: height,
    width: 0,
    height: 0,
    getContext: vi.fn(() => (hasCtx ? ctx : null)),
  } as unknown as HTMLCanvasElement;
  return { canvas, ctx, fillRects, fillTexts };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('drawDistribution', () => {
  it('returns early when dimensions are too small or 2d context is unavailable', () => {
    vi.stubGlobal('window', { devicePixelRatio: 2 });
    const tiny = makeMockCanvas(8, 120);
    drawDistribution(tiny.canvas, [], 'Title');
    expect(tiny.canvas.width).toBe(0);

    const noCtx = makeMockCanvas(360, 180, false);
    drawDistribution(noCtx.canvas, [], 'Title');
    expect(noCtx.ctx.fillRect).not.toHaveBeenCalled();
  });

  it('caps pixel ratio at 1.75, draws ISS last at 4x4 above 2x2 markers, and renders title', () => {
    vi.stubGlobal('window', { devicePixelRatio: 3 });
    const mock = makeMockCanvas(360, 180);
    drawDistribution(
      mock.canvas,
      [
        { lat: 0, lon: 0, kind: 'iss' },
        { lat: 10, lon: 20, kind: 'sat' },
        { lat: -20, lon: -30, kind: 'starlink' },
        { lat: 40, lon: 116, kind: 'station' },
      ],
      'Distribution',
    );

    expect(mock.canvas.width).toBe(Math.floor(360 * 1.75));
    expect(mock.canvas.height).toBe(Math.floor(180 * 1.75));
    expect(mock.ctx.setTransform).toHaveBeenCalledWith(1.75, 0, 0, 1.75, 0, 0);

    // Background + 3 non-ISS + 1 ISS drawn last
    const markerRects = mock.fillRects.slice(1);
    expect(markerRects).toHaveLength(4);
    expect(markerRects.slice(0, 3).every((r) => r.w === 2 && r.h === 2)).toBe(true);
    expect(markerRects[3]).toMatchObject({ color: '#ffc14a', w: 4, h: 4 });
    expect(mock.fillTexts).toEqual([{ text: 'Distribution', x: 12, y: 16 }]);
  });
});
