import { describe, expect, it } from 'vitest';
import { imageTileUrl, mercatorPixel, metresPerPixel, parentTile, pixelLatLon, runTileQueue, viewportTiles, wrapTileX } from '../src/scene/imagery-tiles';

describe('Earth close-up tiles', () => {
  it('round-trips the observing location and clamps the poles', () => {
    const point = mercatorPixel(1.2868, 103.8545, 18);
    const place = pixelLatLon(point.x, point.y, 18);
    expect(place.lat).toBeCloseTo(1.2868, 6);
    expect(place.lon).toBeCloseTo(103.8545, 6);
    expect(mercatorPixel(90, 0, 18).y).toBeCloseTo(0, 1);
    expect(metresPerPixel(0, 18)).toBeCloseTo(.597, 3);
  });

  it('wraps at the date line without requesting impossible polar tiles', () => {
    expect(wrapTileX(-1, 13)).toBe(8191);
    expect(wrapTileX(8192, 13)).toBe(0);
    const tiles = viewportTiles(0, 0, 500, 290, 13);
    expect(tiles.some((tile) => tile.x === 8191)).toBe(true);
    expect(tiles.some((tile) => tile.x === 0)).toBe(true);
    expect(tiles.every((tile) => tile.y >= 0)).toBe(true);
    expect(tiles.map((tile) => tile.distance)).toEqual(tiles.map((tile) => tile.distance).sort((a, b) => a - b));
    expect(imageTileUrl('road', 18, 4, 19)).toContain('/Reference/World_Transportation/MapServer/tile/18/19/4');
  });

  it('crops a coarser tile at the matching address', () => {
    expect(parentTile(413393, 260269, 19, 1)).toEqual({
      z: 18, x: 206696, y: 130134, scale: 2, column: 1, row: 1,
    });
    expect(parentTile(413393, 260269, 19, 2)).toEqual({
      z: 17, x: 103348, y: 65067, scale: 4, column: 1, row: 1,
    });
  });

  it('keeps parallel requests bounded and abandons superseded jobs', async () => {
    let n = 0, peak = 0, current = true, started = 0;
    await runTileQueue([1, 2, 3, 4, 5, 6, 7], 3, () => current, async () => {
      started += 1;
      peak = Math.max(peak, ++n);
      await Promise.resolve();
      current = false;
      n -= 1;
    });
    expect(peak).toBe(3);
    expect(started).toBe(3);
  });
});
