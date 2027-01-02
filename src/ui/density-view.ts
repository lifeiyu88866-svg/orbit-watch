import type { DensityCell } from '../orbit/density';

export function formatDensityUnit(latStep: number, lonStep: number, lang: string): string {
  const grid = `${latStep}°×${lonStep}°`;
  switch (lang) {
    case 'zh': return `每 ${grid} 格卫星数`;
    case 'ja': return `${grid} セルあたりの衛星数`;
    case 'ko': return `${grid} 셀당 위성 수`;
    case 'ru': return `спутников в ячейке ${grid}`;
    case 'es': return `satélites por celda de ${grid}`;
    case 'pt': return `satélites por célula de ${grid}`;
    case 'fr': return `satellites par cellule de ${grid}`;
    default: return `satellites per ${grid} cell`;
  }
}

/** Equirectangular heatmap of density bins. The title is the caller’s data status. */
export function drawDensity(
  canvas: HTMLCanvasElement,
  cells: DensityCell[],
  title: string,
  latStep = 10,
  lonStep = 10,
  lang: string = 'en',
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
  const lines = title.split('\n');
  const top = 18 + lines.length * 16;
  const bottom = height - 28;
  const max = cells.reduce((best, cell) => Math.max(best, cell.count), 0);
  for (const cell of cells) {
    const x = ((cell.lon0 + 180) / 360) * width;
    const y = ((90 - (cell.lat0 + latStep)) / 180) * (bottom - top) + top;
    const w = (lonStep / 360) * width;
    const h = (latStep / 180) * (bottom - top);
    const heat = max > 0 ? cell.count / max : 0;
    ctx.fillStyle = `rgba(${Math.round(40 + 180 * heat)}, ${Math.round(180 - 80 * heat)}, 255, ${0.18 + 0.75 * heat})`;
    ctx.fillRect(x, y, Math.max(1, w), Math.max(1, h));
  }
  ctx.fillStyle = '#d7f6ff';
  ctx.font = '13px Segoe UI, Microsoft YaHei, sans-serif';
  lines.forEach((line, index) => {
    ctx.fillText(line, 12, 16 + index * 16);
  });
  // Colour scale: same heat formula as the cells, 1 .. max satellites per cell.
  if (max > 0) {
    const barX = 12;
    const barY = height - 20;
    const barW = Math.min(260, width - 160);
    for (let i = 0; i < barW; i += 2) {
      const heat = i / barW;
      ctx.fillStyle = `rgba(${Math.round(40 + 180 * heat)}, ${Math.round(180 - 80 * heat)}, 255, ${0.18 + 0.75 * heat})`;
      ctx.fillRect(barX + i, barY, 2, 8);
    }
    ctx.fillStyle = '#d7f6ff';
    ctx.font = '11px Segoe UI, Microsoft YaHei, sans-serif';
    ctx.fillText('1', barX, barY - 3);
    const maxLabel = String(max);
    ctx.fillText(maxLabel, barX + barW - ctx.measureText(maxLabel).width, barY - 3);
    const unit = formatDensityUnit(latStep, lonStep, lang);
    ctx.fillText(unit, barX + barW + 10, barY + 8);
  }
}
