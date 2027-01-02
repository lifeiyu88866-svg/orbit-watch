import type { Lang } from '../i18n';
import { imageTileUrl, mercatorPixel, metresPerPixel, pixelLatLon, runTileQueue, tileImage, viewportTiles, TILE_SIZE, type ParentTile } from '../scene/imagery-tiles';
import { AERIAL, aerialPlan, looksLikeAerialPhoto, regionalAerialAt, type AerialId, type AerialRequest } from '../scene/open-aerial';
import { createLazyLoader, createRetryGate } from './lazy-modules';

interface Spot { lat: number; lon: number; label: string }
type ImageryHooks = { language: () => Lang; start: () => Spot | null; onLocaleState?: () => void };
const SAMPLE = { lat: 1.2868, lon: 103.8545, label: 'Singapore / 新加坡' };
const MIN_ZOOM = 13;
const EXAMPLES: Record<string, Spot> = {
  singapore: SAMPLE,
  amsterdam: { lat: 52.3728, lon: 4.8936, label: 'Amsterdam / 阿姆斯特丹' },
  zurich: { lat: 47.3712, lon: 8.5423, label: 'Zürich / 苏黎世' },
  madrid: { lat: 40.4169, lon: -3.7035, label: 'Madrid / 马德里' },
};

type ExtraSurfaceLang = Exclude<Lang, 'en' | 'zh'>;

const SURFACE_TABLES: Partial<Record<string, string>> = {
  en: 'Street imagery|Earth · street imagery|Close|Zoom in|Zoom out|Reset view|Roads and places|Drag or use arrow keys to pan; zoom with + / −.|Static 2D imagery; quality varies by location.|Imagery location|Observing site|Singapore|Amsterdam · open aerial|Zürich · open aerial|Madrid · open aerial|Loading imagery at the centre…|No imagery available here. Try zooming out or panning.|{n} tile uses coarser imagery|{n} tiles use coarser imagery|Loading…|Some imagery is still unavailable|{v} cm/px|{v} m/px|map scale ≈ {metric}',
  zh: '街道影像|地球 · 街道影像|关闭|放大|缩小|回到起点|道路和地名|拖动地图或用方向键移动；+ / − 缩放。|非实时平面影像，清晰度因地点而异。|影像地点|观测地点|新加坡|阿姆斯特丹 · 开放航拍|苏黎世 · 开放航拍|马德里 · 开放航拍|正在加载中心影像…|影像暂不可用。可以缩小一级、换位置后再试。|{n} 块使用较低清晰度的底图|{n} 块使用较低清晰度的底图|加载中…|部分影像仍不可用|{v} 厘米/像素|{v} 米/像素|地图标尺约 {metric}',
};

const IN_FLIGHT = new Map<string, Promise<boolean>>();
const RETRY_GATES = new Map<string, ReturnType<typeof createRetryGate>>();

const DEFAULT_LOADERS: Record<ExtraSurfaceLang, () => Promise<{ default: string }>> = {
  ja: createLazyLoader(() => import('./surface-imagery-locales/ja')),
  ko: createLazyLoader(() => import('./surface-imagery-locales/ko')),
  ru: createLazyLoader(() => import('./surface-imagery-locales/ru')),
  es: createLazyLoader(() => import('./surface-imagery-locales/es')),
  pt: createLazyLoader(() => import('./surface-imagery-locales/pt')),
  fr: createLazyLoader(() => import('./surface-imagery-locales/fr')),
};

function getGate(lang: string) {
  let gate = RETRY_GATES.get(lang);
  if (!gate) {
    gate = createRetryGate();
    RETRY_GATES.set(lang, gate);
  }
  return gate;
}

export function isSurfaceLanguageLoaded(lang: string): boolean {
  return Object.prototype.hasOwnProperty.call(SURFACE_TABLES, lang);
}

export function surfaceLanguageFailed(lang: string): boolean {
  return RETRY_GATES.get(lang)?.failed ?? false;
}

/**
 * Lazily load a non-core surface-imagery locale pack (ja/ko/ru/es/pt/fr).
 * Built-in en/zh resolve immediately with zero network requests.
 */
export function ensureSurfaceLanguage(
  lang: string,
  options?: { retry?: boolean; loader?: () => Promise<{ default: string }> },
): Promise<boolean> {
  if (isSurfaceLanguageLoaded(lang)) return Promise.resolve(true);
  const pending = IN_FLIGHT.get(lang);
  if (pending) return pending;
  const hasBuiltinLoader = Object.prototype.hasOwnProperty.call(DEFAULT_LOADERS, lang);
  const loader = options?.loader ?? (hasBuiltinLoader ? DEFAULT_LOADERS[lang as ExtraSurfaceLang] : undefined);
  if (!loader) return Promise.resolve(false);
  const gate = getGate(lang);
  if (gate.skip(options?.retry)) return Promise.resolve(false);
  const promise = loader()
    .then((mod) => {
      SURFACE_TABLES[lang] = mod.default;
      gate.ok();
      return true;
    })
    .catch(() => {
      gate.fail();
      return false;
    })
    .finally(() => {
      IN_FLIGHT.delete(lang);
    });
  IN_FLIGHT.set(lang, promise);
  return promise;
}

export function surfaceImageryLabels(lang: string) {
  const raw = Object.prototype.hasOwnProperty.call(SURFACE_TABLES, lang) ? SURFACE_TABLES[lang] : undefined;
  const p = (raw ?? SURFACE_TABLES.en!).split('|');
  return {
    button: p[0], title: p[1], close: p[2], zoomIn: p[3], zoomOut: p[4],
    reset: p[5], labelText: p[6], help: p[7], credit: p[8], examplesAria: p[9],
    optSite: p[10], optSg: p[11], optAms: p[12], optZur: p[13], optMad: p[14],
    loadingCenter: p[15], noImagery: p[16], coarserOne: p[17], coarserMany: p[18],
    loading: p[19], partial: p[20], cmPx: p[21], mPx: p[22], scaleFmt: p[23],
  };
}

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
  const copy = () => surfaceImageryLabels(hooks.language());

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

  let localeToken = 0;

  function applyCopy() {
    const s = copy();
    button.textContent = s.button;
    get('title').textContent = s.title;
    close.setAttribute('aria-label', s.close);
    zoomIn.setAttribute('aria-label', s.zoomIn);
    zoomOut.setAttribute('aria-label', s.zoomOut);
    get('reset').textContent = s.reset;
    get('label-text').textContent = s.labelText;
    get('help').textContent = s.help;
    if (dialog.open && lastProviders.size) paintCredit(lastProviders);
    else credit.textContent = s.credit;
    examples.setAttribute('aria-label', s.examplesAria);
    examples.options[0].textContent = s.optSite;
    examples.options[1].textContent = s.optSg;
    examples.options[2].textContent = s.optAms;
    examples.options[3].textContent = s.optZur;
    examples.options[4].textContent = s.optMad;
    if (dialog.open) {
      readout();
      paintStatus();
    }
  }

  function syncLocale(retry = false) {
    const target = hooks.language();
    const token = ++localeToken;
    if (isSurfaceLanguageLoaded(target)) return;
    if (!retry && surfaceLanguageFailed(target)) return;
    void ensureSurfaceLanguage(target, { retry }).then((loaded) => {
      if (token !== localeToken || hooks.language() !== target) return;
      if (loaded) applyCopy();
      hooks.onLocaleState?.();
    });
  }

  function localize(retry = false) {
    applyCopy();
    syncLocale(retry);
  }

  function paintStatus() {
    if (!statusState) return;
    const s = copy();
    const { loading, loaded, total, coarser } = statusState;
    if (!loaded) {
      status.textContent = loading ? s.loadingCenter : s.noImagery;
      return;
    }
    const note = coarser ? (coarser === 1 ? s.coarserOne : s.coarserMany).replace('{n}', String(coarser)) : '';
    const progress = loading ? s.loading : loaded < total ? s.partial : '';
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
    credit.append(copy().credit);
  }

  function readout() {
    const s = copy();
    const { lat, lon } = pixelLatLon(centre.x, centre.y, zoom);
    const m = metresPerPixel(lat, zoom);
    const metric = m < .1
      ? s.cmPx.replace('{v}', (m * 100).toFixed(1))
      : s.mPx.replace('{v}', m.toFixed(1));
    const siteLabel = spot === EXAMPLES.singapore ? s.optSg
      : spot === EXAMPLES.amsterdam ? s.optAms
      : spot === EXAMPLES.zurich ? s.optZur
      : spot === EXAMPLES.madrid ? s.optMad
      : spot.label;
    scale.textContent = `${siteLabel} · ${lat.toFixed(4)}°, ${lon.toFixed(4)}° · z${zoom} · ${s.scaleFmt.replace('{metric}', metric)}`;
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
    if (document.activeElement === button) button.scrollIntoView({ block: 'nearest' });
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
  return { localize, isOpen: () => dialog.open, localeFailed: () => surfaceLanguageFailed(hooks.language()) };
}
