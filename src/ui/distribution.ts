export interface DistroPoint {
  lat: number;
  lon: number;
  kind: 'iss' | 'sat' | 'starlink' | 'station';
}

const KIND_COLOR: Record<DistroPoint['kind'], string> = {
  iss: '#ffc14a',
  sat: '#7eebff',
  starlink: '#ff5cbe',
  station: '#c6ff6a',
};

/** Equirectangular map of already-propagated positions. */
export function drawDistribution(
  canvas: HTMLCanvasElement,
  points: DistroPoint[],
  title: string,
): void {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width < 10 || height < 10) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 1.75);
  canvas.width = Math.floor(width * ratio);
  canvas.height = Math.floor(height * ratio);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = '#071018';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(110, 220, 255, 0.18)';
  ctx.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 30) {
    const x = ((lon + 180) / 360) * width;
    ctx.beginPath();
    ctx.moveTo(x, 18);
    ctx.lineTo(x, height - 28);
    ctx.stroke();
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * (height - 46) + 18;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  const plot = (point: DistroPoint) => {
    const x = ((point.lon + 180) / 360) * width;
    const y = ((90 - point.lat) / 180) * (height - 46) + 18;
    ctx.fillStyle = KIND_COLOR[point.kind];
    ctx.fillRect(x, y, point.kind === 'iss' ? 4 : 2, point.kind === 'iss' ? 4 : 2);
  };
  for (const point of points) {
    if (point.kind !== 'iss') plot(point);
  }
  for (const point of points) {
    if (point.kind === 'iss') plot(point);
  }
  ctx.fillStyle = '#d7f6ff';
  ctx.font = '13px Segoe UI, Microsoft YaHei, sans-serif';
  ctx.fillText(title, 12, 16);
}
