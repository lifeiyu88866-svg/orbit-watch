import { wrapLon } from './geo';

export interface DensityCell {
  lat0: number;
  lon0: number;
  latCenter: number;
  lonCenter: number;
  count: number;
}

/** Count already-propagated positions into equal lat/lon bins. Empty bins are omitted. */
export function binDensity(
  points: { lat: number; lon: number }[],
  latStep = 10,
  lonStep = 10,
): DensityCell[] {
  const latSize = latStep > 0 ? latStep : 10;
  const lonSize = lonStep > 0 ? lonStep : 10;
  const cells = new Map<string, DensityCell>();
  for (const point of points) {
    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lon)) continue;
    const lat = Math.max(-90, Math.min(90, point.lat));
    const lon = wrapLon(point.lon);
    let lat0 = Math.floor(lat / latSize) * latSize;
    if (lat0 >= 90) lat0 = 90 - latSize;
    if (lat0 < -90) lat0 = -90;
    let lon0 = Math.floor((lon + 180) / lonSize) * lonSize - 180;
    if (lon0 >= 180) lon0 = 180 - lonSize;
    const key = `${lat0}:${lon0}`;
    const cell = cells.get(key) ?? {
      lat0,
      lon0,
      latCenter: Math.max(-90, Math.min(90, lat0 + latSize / 2)),
      lonCenter: lon0 + lonSize / 2,
      count: 0,
    };
    cell.count += 1;
    cells.set(key, cell);
  }
  return [...cells.values()].sort((a, b) => b.count - a.count || a.lat0 - b.lat0 || a.lon0 - b.lon0);
}
