import { imageTileUrl, parentTile, pixelLatLon, TILE_SIZE, type ParentTile } from './imagery-tiles';

export type AerialId = 'esri' | 'nl' | 'ch' | 'es';
interface AerialSource {
  label: string;
  licenceUrl: string;
  maxZoom: number;
  open: boolean;
  tile(z: number, x: number, y: number): string;
}

function wmts(host: string, layer: string, matrix: string, level: string, x: number, y: number) {
  return `${host}?${new URLSearchParams({
    SERVICE: 'WMTS', REQUEST: 'GetTile', VERSION: '1.0.0', LAYER: layer, STYLE: 'default',
    FORMAT: 'image/jpeg', TILEMATRIXSET: matrix, TILEMATRIX: level, TILEROW: String(y), TILECOL: String(x),
  })}`;
}

export const AERIAL: Record<AerialId, AerialSource> = {
  esri: {
    label: 'Esri World Imagery',
    licenceUrl: 'https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9',
    maxZoom: 19, open: false,
    tile: (z, x, y) => imageTileUrl('imagery', z, x, y),
  },
  nl: {
    label: '© Samenwerkingsverband Beeldmateriaal / PDOK (CC BY 4.0)',
    licenceUrl: 'https://www.pdok.nl/introductie/-/article/pdok-luchtfoto-rgb-open-',
    maxZoom: 21, open: true,
    tile: (z, x, y) => wmts('https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0', 'Actueel_orthoHR',
      'EPSG:3857', `EPSG:3857:${z}`, x, y),
  },
  ch: {
    label: '© swisstopo · SWISSIMAGE',
    licenceUrl: 'https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices',
    maxZoom: 20, open: true,
    tile: (z, x, y) => `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/${z}/${x}/${y}.jpeg`,
  },
  es: {
    label: 'PNOA cedido por © Instituto Geográfico Nacional de España',
    licenceUrl: 'https://pnoa.ign.es/pnoa-imagen/visualizadores-y-servicios-web',
    maxZoom: 20, open: true,
    tile: (z, x, y) => wmts('https://www.ign.es/wmts/pnoa-ma', 'OI.OrthoimageCoverage',
      'GoogleMapsCompatible', String(z), x, y),
  },
};

type Point = readonly [lon: number, lat: number];

// Approximate request masks, not authoritative boundaries or available-image extents.
// They keep regional requests local; a failed/blank tile still falls back to Esri.
const mainland: Record<Exclude<AerialId, 'esri'>, Point[]> = {
  nl: [[3.37,51.33],[3.79,51.18],[4.32,51.25],[5.09,51.37],[5.72,50.75],[6.06,50.77],
    [6.25,51.38],[6.18,51.9],[6.73,52.05],[7.10,52.45],[7.22,53.30],[6.65,53.61],[5.38,53.57],
    [4.76,53.18],[4.55,52.78],[4.13,52.24],[3.40,51.54]],
  ch: [[5.92,46.12],[6.21,46.22],[6.00,46.41],[6.48,46.90],[6.83,47.33],[7.57,47.59],
    [8.19,47.56],[8.67,47.81],[9.03,47.70],[9.66,47.54],[9.49,47.08],[10.46,46.86],
    [10.17,46.22],[9.62,46.30],[9.24,46.50],[9.01,45.83],[8.61,46.07],[7.92,46.03],[7.00,45.86],[6.85,46.23]],
  es: [[-9.25,42.0],[-8.78,42.05],[-8.16,41.88],[-7.03,41.98],[-6.20,41.65],[-6.93,40.88],
    [-6.94,39.69],[-7.33,39.48],[-6.98,38.32],[-7.44,37.15],[-6.30,36.71],[-5.57,35.98],
    [-4.69,36.45],[-2.26,36.68],[-0.52,37.59],[0.72,38.73],[0.42,40.25],[3.25,41.88],
    [2.87,42.44],[0.46,42.68],[-1.43,43.05],[-2.70,43.42],[-7.65,43.82],[-9.45,43.02]],
};

function contains(polygon: Point[], lat: number, lon: number) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = polygon[i];
    const [x, y] = polygon[j];
    if ((b > lat) !== (y > lat) && lon < (x - a) * (lat - b) / (y - b) + a) inside = !inside;
  }
  return inside;
}

export function regionalAerialAt(lat: number, lon: number): Exclude<AerialId, 'esri'> | null {
  for (const provider of ['nl', 'ch', 'es'] as const) {
    if (contains(mainland[provider], lat, lon)) return provider;
  }
  // Conservatively include the populated parts of the Balearic and Canary groups.
  if ((lat > 38.8 && lat < 40.15 && lon > 1.15 && lon < 4.35)
    || (lat > 27.6 && lat < 29.35 && lon > -18.2 && lon < -13.35)) return 'es';
  return null;
}

export interface AerialRequest {
  provider: AerialId;
  url: string;
  crop?: ParentTile;
}

export function aerialPlan(z: number, x: number, y: number): AerialRequest[] {
  const { lat, lon } = pixelLatLon((x + .5) * TILE_SIZE, (y + .5) * TILE_SIZE, z);
  const local = z >= 16 ? regionalAerialAt(lat, lon) : null;
  const order: AerialId[] = local ? [local, 'esri'] : ['esri'];
  return order.flatMap((provider) => {
    const source = AERIAL[provider];
    const offset = Math.max(0, z - source.maxZoom);
    const attempts = source.open ? 2 : 3;
    return Array.from({ length: attempts }, (_, i) => {
      const levels = offset + i;
      if (z - levels < 13) return null;
      const crop = levels ? parentTile(x, y, z, levels) : undefined;
      return { provider, url: source.tile(crop?.z ?? z, crop?.x ?? x, crop?.y ?? y), ...(crop ? { crop } : {}) };
    }).filter((entry): entry is AerialRequest => entry !== null);
  });
}

/** Guard against uncovered provider tiles served as a solid blank JPEG. */
export function looksLikeAerialPhoto(image: HTMLImageElement): boolean {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 10;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return true;
  try {
    ctx.drawImage(image, 0, 0, 10, 10);
    const data = ctx.getImageData(0, 0, 10, 10).data;
    let min = 255, max = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 220) continue;
      min = Math.min(min, data[i], data[i + 1], data[i + 2]);
      max = Math.max(max, data[i], data[i + 1], data[i + 2]);
    }
    return max - min > 4;
  } catch {
    return true;
  }
}
