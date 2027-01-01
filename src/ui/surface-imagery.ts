import type { Lang } from '../i18n';
import { imageTileUrl, mercatorPixel, metresPerPixel, pixelLatLon, runTileQueue, tileImage, viewportTiles, TILE_SIZE, type ParentTile } from '../scene/imagery-tiles';
import { AERIAL, aerialPlan, looksLikeAerialPhoto, regionalAerialAt, type AerialId, type AerialRequest } from '../scene/open-aerial';

interface Spot { lat: number; lon: number; label: string }
type ImageryHooks = { language: () => Lang; start: () => Spot | null };
const SAMPLE = { lat: 1.2868, lon: 103.8545, label: 'Singapore / 新加坡' };
const MIN_ZOOM = 13;
const EXAMPLES: Record<string, Spot> = {
  singapore: SAMPLE,
  amsterdam: { lat: 52.3728, lon: 4.8936, label: 'Amsterdam / 阿姆斯特丹' },
  zurich: { lat: 47.3712, lon: 8.5423, label: 'Zürich / 苏黎世' },
  madrid: { lat: 40.4169, lon: -3.7035, label: 'Madrid / 马德里' },
};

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
  const examples = get<HTMLSelectElement>('examples');
  const credit = get('credit');
  let spot = SAMPLE;
  let startSpot = SAMPLE;
  let zoom = 16;
  let centre = mercatorPixel(spot.lat, spot.lon, zoom);
  let generation = 0;
  let lastProviders = new Set<AerialId>();
  let statusState: { loading: boolean; loaded: number; total: number; coarser: number } | null = null;
  const layer = document.createElement('div');
  layer.className = 'surface-world';
  viewport.prepend(layer);
  let scheduled = 0;
  let pointer: { id: number; x: number; y: number } | null = null;
  const t = (zh: string, en: string) => hooks.language() === 'zh' ? zh : en;

  const tileCache = new Map<string, HTMLImageElement | Promise<HTMLImageElement | null>>();
  function cachedImage(url: string, open = false) {
    let pending = tileCache.get(url);
    if (!pending) {
      pending = tileImage(url, open).then((image) => {
        if (open && image && !looksLikeAerialPhoto(image)) return null;
        // Expose ready images synchronously, without reviving evicted entries.
        if (tileCache.get(url) === pending) {
          if (image) tileCache.set(url, image);
          else tileCache.delete(url);
        }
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
    if (dialog.open && lastProviders.size) paintCredit(lastProviders);
    else credit.textContent = t('非实时平面影像，清晰度因地点而异。', 'Static 2D imagery; quality varies by location.');
    examples.setAttribute('aria-label', t('影像地点', 'Imagery location'));
    examples.options[0].textContent = t('观测地点', 'Observing site');
    examples.options[1].textContent = t('新加坡', 'Singapore');
    examples.options[2].textContent = t('阿姆斯特丹 · 开放航拍', 'Amsterdam · open aerial');
    examples.options[3].textContent = t('苏黎世 · 开放航拍', 'Zürich · open aerial');
    examples.options[4].textContent = t('马德里 · 开放航拍', 'Madrid · open aerial');
    if (dialog.open) {
      readout();
      paintStatus();
    }
  }

  function paintStatus() {
    if (!statusState) return;
    const { loading, loaded, total, coarser } = statusState;
    if (!loaded) {
      status.textContent = loading ? t('正在加载中心影像…', 'Loading imagery at the centre…')
        : t('影像暂不可用。可以缩小一级、换位置后再试。', 'No imagery available here. Try zooming out or panning.');
      return;
    }
    const note = coarser ? t(`${coarser} 块使用较低清晰度的底图`,
      `${coarser} ${coarser === 1 ? 'tile uses' : 'tiles use'} coarser imagery`) : '';
    const progress = loading ? t('加载中…', 'Loading…')
      : loaded < total ? t('部分影像仍不可用', 'Some imagery is still unavailable') : '';
    const message = [note, progress].filter(Boolean).join(' · ');
    if (status.textContent !== message) status.textContent = message;
  }

  function localMaxZoom() {
    const { lat, lon } = pixelLatLon(centre.x, centre.y, zoom);
    return AERIAL[regionalAerialAt(lat, lon) ?? 'esri'].maxZoom;
  }

  function paintCredit(used: Set<AerialId>) {
    credit.replaceChildren();
    for (const provider of used) {
      const info = AERIAL[provider];
      const link = document.createElement('a');
      link.href = info.licenceUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = info.label;
      credit.append(link, document.createTextNode(' · '));
    }
    credit.append(t('非实时平面影像，清晰度因地点而异。', 'Static 2D imagery; quality varies by location.'));
  }

  function readout() {
    const { lat, lon } = pixelLatLon(centre.x, centre.y, zoom);
    const m = metresPerPixel(lat, zoom);
    const metric = m < .1
      ? t(`${(m * 100).toFixed(1)} 厘米/像素`, `${(m * 100).toFixed(1)} cm/px`)
      : t(`${m.toFixed(1)} 米/像素`, `${m.toFixed(1)} m/px`);
    scale.textContent = t(
      `${spot.label} · ${lat.toFixed(4)}°, ${lon.toFixed(4)}° · z${zoom} · 地图标尺约 ${metric}`,
      `${spot.label} · ${lat.toFixed(4)}°, ${lon.toFixed(4)}° · z${zoom} · map scale ≈ ${metric}`,
    );
    zoomOut.disabled = zoom <= MIN_ZOOM;
    zoomIn.disabled = zoom >= localMaxZoom();
  }

  function layout() {
    if (!dialog.open) return;
    const width = viewport.clientWidth, height = viewport.clientHeight;
    if (!width || !height) return;
    readout();
    const token = ++generation;
    const target = zoom;
    const tiles = viewportTiles(centre.x, centre.y, width, height, target)
      .map(tile => ({ ...tile, plan: aerialPlan(target, tile.x, tile.y) }));
    type Tile = (typeof tiles)[number];
    layer.replaceChildren();
    let used = new Set<AerialId>();
    const imaged = new Map<Tile, { node: HTMLElement; source: AerialRequest }>();
    const draw = (image: HTMLImageElement, left: number, top: number, overlay = false, crop?: ParentTile, provider?: AerialId) => {
      // Cloning an img can fetch its URL again. Move full tiles and copy only
      // the needed pixels when several visible cells share a loaded parent.
      let node: HTMLImageElement | HTMLCanvasElement = image;
      if (crop) {
        const canvas = document.createElement('canvas');
        canvas.className = 'surface-fallback-tile';
        const size = TILE_SIZE / crop.scale;
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(image, -crop.column * size, -crop.row * size, TILE_SIZE, TILE_SIZE);
        node = canvas;
      } else {
        image.alt = '';
        if (overlay) image.className = 'surface-reference';
      }
      if (provider) node.dataset.imagerySource = provider;
      node.style.left = `${left}px`;
      node.style.top = `${top}px`;
      layer.append(node);
      return node;
    };
    const current = () => token === generation && dialog.open;
    const show = (tile: Tile, source: AerialRequest, image: HTMLImageElement) => {
      const node = draw(image, tile.left, tile.top, false, source.crop, source.provider);
      if (!node) return;
      imaged.get(tile)?.node.remove();
      imaged.set(tile, { node, source });
    };
    const report = (loading: boolean) => {
      const providers = new Set<AerialId>();
      let coarser = 0;
      for (const { source } of imaged.values()) {
        providers.add(source.provider);
        if (source.crop) coarser++;
      }
      if (!used.size || used.size !== providers.size || [...providers].some(id => !used.has(id))) {
        used = providers;
        lastProviders = new Set(providers);
        paintCredit(used);
      }
      statusState = { loading, loaded: imaged.size, total: tiles.length, coarser };
      paintStatus();
    };

    // Use the same provider order and geographic crops for previews and final tiles.
    for (const tile of tiles) {
      for (const candidate of tile.plan) {
        const image = tileCache.get(candidate.url);
        if (image instanceof HTMLImageElement) {
          show(tile, candidate, image);
          break;
        }
      }
    }
    report(true);

    void runTileQueue(tiles, 5, current, async (tile) => {
      for (const candidate of tile.plan) {
        if (imaged.get(tile)?.source === candidate) return;
        const base = await cachedImage(candidate.url, AERIAL[candidate.provider].open);
        if (!current()) return;
        if (base) {
          show(tile, candidate, base);
          report(true);
          return;
        }
      }
    }).then(async () => {
      if (!current()) return;
      report(false);
      if (!labels.checked) return;
      await runTileQueue(tiles.filter((tile) => imaged.has(tile)), 4, current, async (tile) => {
        for (const kind of ['road', 'place'] as const) {
          if (!current()) return;
          const overlay = await cachedImage(imageTileUrl(kind, target, tile.x, tile.y));
          if (overlay && current()) {
            draw(overlay, tile.left, tile.top, true);
            if (!used.has('esri')) {
              used.add('esri');
              lastProviders.add('esri');
              paintCredit(used);
            }
          }
        }
      });
    });
  }

  function schedule() {
    if (scheduled) return;
    scheduled = window.setTimeout(() => { scheduled = 0; layout(); }, 95);
  }

  function changeZoom(next: number) {
    const z = Math.max(MIN_ZOOM, Math.min(localMaxZoom(), next));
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
    const open = regionalAerialAt(spot.lat, spot.lon);
    zoom = open ? AERIAL[open].maxZoom - 1 : 16;
    centre = mercatorPixel(spot.lat, spot.lon, zoom);
    layout();
  }

  button.addEventListener('click', () => {
    if (dialog.open) return;
    localize();
    button.focus({ preventScroll: true });
    dialog.showModal();
    observer.observe(viewport);
    startSpot = hooks.start() ?? SAMPLE;
    examples.value = '';
    reset(startSpot);
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    generation += 1;
    observer.disconnect();
    layer.replaceChildren();
    lastProviders = new Set();
    statusState = null;
    status.textContent = '';
    pointer = null;
    clearTimeout(scheduled);
    scheduled = 0;
    const active = document.activeElement;
    if (active === document.body || dialog.contains(active)) button.focus();
  });
  zoomIn.addEventListener('click', () => changeZoom(zoom + 1));
  zoomOut.addEventListener('click', () => changeZoom(zoom - 1));
  get('reset').addEventListener('click', () => reset(spot));
  labels.addEventListener('change', layout);
  examples.addEventListener('change', () => reset(EXAMPLES[examples.value] ?? startSpot));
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
      return;
    }
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      changeZoom(zoom + 1);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      changeZoom(zoom - 1);
    }
  });
  const observer = new ResizeObserver(schedule);
  localize();
  return { localize, isOpen: () => dialog.open };
}
