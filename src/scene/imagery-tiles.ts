/** Web Mercator address and view math shared by the close-up UI and the globe. */
export const TILE_SIZE = 256;
export const MAX_MERCATOR_LAT = 85.05112878;
export type ImageryLayer = 'imagery' | 'road' | 'place';
const ARC_GIS = 'https://server.arcgisonline.com/ArcGIS/rest/services';

export function imageTileUrl(layer: ImageryLayer, z: number, x: number, y: number): string {
  const service = layer === 'imagery' ? 'World_Imagery'
    : layer === 'road' ? 'Reference/World_Transportation' : 'Reference/World_Boundaries_and_Places';
  return `${ARC_GIS}/${service}/MapServer/tile/${z}/${y}/${x}${layer === 'imagery' ? '?blankTile=false' : ''}`;
}

export interface ParentTile {
  z: number;
  x: number;
  y: number;
  scale: number;
  column: number;
  row: number;
}

/** Crop the geographic quadrant from a coarser tile without shifting its location. */
export function parentTile(x: number, y: number, z: number, levels: number): ParentTile {
  const scale = 2 ** levels;
  return {
    z: z - levels,
    x: Math.floor(x / scale),
    y: Math.floor(y / scale),
    scale,
    column: x % scale,
    row: y % scale,
  };
}

export function wrapTileX(x: number, z: number): number {
  const n = 2 ** z;
  return ((x % n) + n) % n;
}

export function mercatorPixel(lat: number, lon: number, z: number): { x: number; y: number } {
  const extent = TILE_SIZE * 2 ** z;
  const rad = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat)) * Math.PI / 180;
  return { x: (lon + 180) / 360 * extent, y: (1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2 * extent };
}

export function pixelLatLon(x: number, y: number, z: number): { lat: number; lon: number } {
  const extent = TILE_SIZE * 2 ** z;
  const clampedY = Math.max(0, Math.min(extent, y));
  return {
    lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * clampedY / extent))) * 180 / Math.PI,
    lon: ((x / extent % 1 + 1) % 1) * 360 - 180,
  };
}

/** Nominal map scale; this is not the resolution of the source photography. */
export function metresPerPixel(lat: number, z: number): number {
  return 40_075_016 * Math.cos(lat * Math.PI / 180) / (TILE_SIZE * 2 ** z);
}

export function viewportTiles(centerX: number, centerY: number, width: number, height: number, z: number) {
  const x0 = centerX - width / 2;
  const y0 = centerY - height / 2;
  const minX = Math.floor(x0 / TILE_SIZE);
  const minY = Math.max(0, Math.floor(y0 / TILE_SIZE));
  const maxX = Math.ceil((x0 + width) / TILE_SIZE) - 1;
  const maxY = Math.min(2 ** z - 1, Math.ceil((y0 + height) / TILE_SIZE) - 1);
  const tiles: { x: number; y: number; left: number; top: number; distance: number }[] = [];
  for (let y = minY; y <= maxY; y += 1) {
    for (let ux = minX; ux <= maxX; ux += 1) {
      const left = ux * TILE_SIZE - x0;
      const top = y * TILE_SIZE - y0;
      const distance = (left + TILE_SIZE / 2 - width / 2) ** 2 + (top + TILE_SIZE / 2 - height / 2) ** 2;
      tiles.push({ x: wrapTileX(ux, z), y, left, top, distance });
    }
  }
  return tiles.sort((a, b) => a.distance - b.distance);
}

export async function runTileQueue<T>(jobs: T[], count: number, current: () => boolean, load: (job: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(jobs.length, Math.max(1, count)) }, async () => {
    while (current() && next < jobs.length) {
      const job = jobs[next++];
      await load(job);
    }
  }));
}

export function tileImage(url: string, crossOrigin = false): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    if (crossOrigin) image.crossOrigin = 'anonymous';
    const finish = (value: HTMLImageElement | null) => {
      clearTimeout(timer);
      image.onload = image.onerror = null;
      resolve(value);
    };
    const timer = window.setTimeout(() => {
      finish(null);
      image.removeAttribute('src');
    }, 9_000);
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    image.src = url;
  });
}
