import type { Lang } from '../i18n';
import { imageTileUrl, mercatorPixel, metresPerPixel, parentTile, pixelLatLon, runTileQueue, tileImage, viewportTiles, TILE_SIZE, type ParentTile } from '../scene/imagery-tiles';

interface Spot { lat: number; lon: number; label: string }
type ImageryHooks = { language: () => Lang; start: () => Spot | null };
const SAMPLE = { lat: 1.2868, lon: 103.8545, label: 'Singapore / 新加坡' };
const MIN_ZOOM = 13, MAX_ZOOM = 19;

export function mountSurfaceImagery(hooks: ImageryHooks) {
  const get = <T extends HTMLElement>(id: string) => document.getElementById(`surface-${id}`) as T;
  const button = get<HTMLButtonElement>('open');
  const dialog = get<HTMLDialogElement>('dialog');
  const viewport = get('viewport');
  const status = get('status');
  const scale = get('scale');
  const zoomIn = get<HTMLButtonElement>('closer');
  const zoomOut = get<HTMLButtonElement>('wider');
  const close = get<HTMLButtonElement>('close');
  const labels = get<HTMLInputElement>('labels');
  let spot = SAMPLE;
  let zoom = 16;
  let centre = mercatorPixel(spot.lat, spot.lon, zoom);
  let generation = 0;
  let activeLayer: HTMLDivElement | null = null;
  let scheduled = 0;
  let pointer: { id: number; x: number; y: number } | null = null;
  const t = (zh: string, en: string) => hooks.language() === 'zh' ? zh : en;

  const tileCache = new Map<string, Promise<HTMLImageElement | null>>();
  function cachedImage(url: string) {
    let pending = tileCache.get(url);
    if (!pending) {
      pending = tileImage(url).then((image) => {
        if (!image) tileCache.delete(url);
        return image;
      });
      tileCache.set(url, pending);
      if (tileCache.size > 112) {
        const oldest = tileCache.keys().next().value;
        if (oldest) tileCache.delete(oldest);
      }
    }
    return pending;
  }

  function localize() {
    button.textContent = t('街道影像', 'Street imagery');
    get('title').textContent = t('地球 · 街道影像', 'Earth · street imagery');
    close.setAttribute('aria-label', t('关闭', 'Close'));
    zoomIn.setAttribute('aria-label', t('放大', 'Zoom in'));
    zoomOut.setAttribute('aria-label', t('缩小', 'Zoom out'));
    get('reset').textContent = t('回到起点', 'Reset view');
    get('label-text').textContent = t('道路和地名', 'Roads and places');
    get('help').textContent = t('拖动地图或用方向键移动；+ / − 缩放。', 'Drag or use arrow keys to pan; zoom with + / −.');
    get('credit').textContent = t('Esri World Imagery · 非实时平面影像，清晰度因地点而异。', 'Esri World Imagery · static 2D imagery; quality varies by location.');
  }

  function readout() {
    const { lat, lon } = pixelLatLon(centre.x, centre.y, zoom);
    const m = metresPerPixel(lat, zoom);
    scale.textContent = t(
      `${spot.label} · ${lat.toFixed(4)}°, ${lon.toFixed(4)}° · z${zoom} · 地图标尺约 ${m.toFixed(1)} 米/像素`,
      `${spot.label} · ${lat.toFixed(4)}°, ${lon.toFixed(4)}° · z${zoom} · map scale ≈ ${m.toFixed(1)} m/px`,
    );
    zoomOut.disabled = zoom <= MIN_ZOOM;
    zoomIn.disabled = zoom >= MAX_ZOOM;
  }

  function layout() {
    if (!dialog.open) return;
    const width = viewport.clientWidth, height = viewport.clientHeight;
    if (!width || !height) return;
    readout();
    const token = ++generation;
    const target = zoom;
    const tiles = viewportTiles(centre.x, centre.y, width, height, target);
    const layer = document.createElement('div');
    layer.className = 'surface-world';
    let loaded = 0;
    let coarser = 0;
    const imaged = new Set<(typeof tiles)[number]>();
    const draw = (source: HTMLImageElement, left: number, top: number, overlay = false, crop?: ParentTile) => {
      const image = source.cloneNode() as HTMLImageElement;
      image.alt = '';
      if (!crop) {
        image.style.left = `${left}px`;
        image.style.top = `${top}px`;
        if (overlay) image.className = 'surface-reference';
        layer.append(image);
        return;
      }
      const frame = document.createElement('div');
      frame.className = 'surface-fallback-tile';
      frame.style.left = `${left}px`;
      frame.style.top = `${top}px`;
      image.style.width = image.style.height = `${TILE_SIZE * crop.scale}px`;
      image.style.left = `${-TILE_SIZE * crop.column}px`;
      image.style.top = `${-TILE_SIZE * crop.row}px`;
      frame.append(image);
      layer.append(frame);
    };
    const current = () => token === generation && dialog.open;
    status.textContent = t('正在加载中心影像…', 'Loading imagery at the centre…');

    void runTileQueue(tiles, 5, current, async (tile) => {
      let base = await cachedImage(imageTileUrl('imagery', target, tile.x, tile.y));
      let crop: ParentTile | undefined;
      for (let level = 1; !base && current() && level <= 2 && target - level >= MIN_ZOOM; level += 1) {
        const parent = parentTile(tile.x, tile.y, target, level);
        base = await cachedImage(imageTileUrl('imagery', parent.z, parent.x, parent.y));
        if (base) crop = parent;
      }
      if (!base || !current()) return;
      draw(base, tile.left, tile.top, false, crop);
      if (crop) coarser += 1;
      imaged.add(tile);
      if (!loaded++) {
        activeLayer?.replaceWith(layer);
        if (!layer.isConnected) viewport.prepend(layer);
        activeLayer = layer;
        status.textContent = '';
      }
    }).then(async () => {
      if (!current()) return;
      if (!loaded) {
        activeLayer?.remove();
        activeLayer = null;
      }
      status.textContent = !loaded
        ? t('影像暂不可用。可以缩小一级、换位置后再试。', 'No imagery available here. Try zooming out or panning.')
        : [coarser ? t(`${coarser} 块使用较低清晰度的底图`, `${coarser} tiles use coarser imagery`) : '',
          loaded < tiles.length ? t('部分影像仍不可用', 'Some imagery is still unavailable') : ''].filter(Boolean).join(' · ');
      if (!labels.checked) return;
      await runTileQueue(tiles.filter((tile) => imaged.has(tile)), 4, current, async (tile) => {
        for (const kind of ['road', 'place'] as const) {
          if (!current()) return;
          const overlay = await cachedImage(imageTileUrl(kind, target, tile.x, tile.y));
          if (overlay && current()) draw(overlay, tile.left, tile.top, true);
        }
      });
    });
  }

  function schedule() {
    if (scheduled) return;
    scheduled = window.setTimeout(() => { scheduled = 0; layout(); }, 95);
  }

  function changeZoom(next: number) {
    const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, next));
    if (z === zoom) return;
    const offset = 2 ** (z - zoom);
    centre = { x: centre.x * offset, y: centre.y * offset };
    zoom = z;
    layout();
  }

  function readPosition(x: number, y: number) {
    const extent = TILE_SIZE * 2 ** zoom;
    centre = { x: ((x % extent) + extent) % extent, y: Math.min(extent - 1, Math.max(0, y)) };
    schedule();
  }

  function reset(start: Spot) {
    spot = start;
    zoom = 16;
    centre = mercatorPixel(spot.lat, spot.lon, zoom);
    layout();
  }

  button.addEventListener('click', () => {
    localize();
    dialog.showModal();
    reset(hooks.start() ?? SAMPLE);
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    generation += 1;
    activeLayer?.remove();
    activeLayer = null;
    status.textContent = '';
    pointer = null;
    clearTimeout(scheduled);
    scheduled = 0;
    button.focus();
  });
  zoomIn.addEventListener('click', () => changeZoom(zoom + 1));
  zoomOut.addEventListener('click', () => changeZoom(zoom - 1));
  get('reset').addEventListener('click', () => reset(spot));
  labels.addEventListener('change', layout);
  viewport.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    viewport.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener('pointermove', (event) => {
    if (pointer?.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    readPosition(centre.x - dx, centre.y - dy);
  });
  viewport.addEventListener('lostpointercapture', () => { pointer = null; });
  viewport.addEventListener('keydown', (event) => {
    const delta: Record<string, [number, number]> = { ArrowUp: [0, -120], ArrowDown: [0, 120], ArrowLeft: [-120, 0], ArrowRight: [120, 0] };
    const move = delta[event.key];
    if (move) {
      event.preventDefault();
      readPosition(centre.x + move[0], centre.y + move[1]);
    }
  });
  new ResizeObserver(schedule).observe(viewport);
  localize();
  return { localize, isOpen: () => dialog.open };
}
