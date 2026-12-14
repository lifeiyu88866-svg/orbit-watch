import type { Lang } from '../i18n';

export const SUN_OPTIONS = [
  { id: 'model', zh: '三维模型', en: '3D model' },
  { id: 'hmi', zh: '光球与黑子', en: 'Photosphere & spots',
    file: 'sdo-hmi-1600.webp', instrument: 'SDO / HMI + AIA 1600 Å', timestamp: '',
    zhNote: 'HMI 连续谱显示太阳黑子；1600 Å 紫外叠图标出活跃区的亮化。此图不是纯可见光。',
    enNote: 'HMI continuum shows sunspots. A 1600 Å overlay shows ultraviolet brightenings. This is not pure visible light.',
    source: 'https://svs.gsfc.nasa.gov/14588/' },
  { id: '304', zh: '外层 304 Å', en: 'Atmosphere 304 Å',
    file: 'sdo-aia-304.webp', instrument: 'SDO / AIA 304 Å', timestamp: '06:59:29 TAI',
    zhNote: '极紫外假彩色。可看见太阳边缘的等离子体结构，以及右下方活跃区的耀斑。',
    enNote: 'False-color extreme ultraviolet. Shows plasma structures at the limb and the flare in the lower-right active region.',
    source: 'https://svs.gsfc.nasa.gov/5286/' },
  { id: '171', zh: '日冕 171 Å', en: 'Corona 171 Å',
    file: 'sdo-aia-171.webp', instrument: 'SDO / AIA 171 Å', timestamp: '06:59:33 TAI',
    zhNote: '极紫外假彩色。发亮的弧线是日冕中的等离子体环，不是光球表面的纹理。',
    enNote: 'False-color extreme ultraviolet. Bright arcs are plasma loops in the corona, not photosphere texture.',
    source: 'https://svs.gsfc.nasa.gov/5286/' },
] as const;

export function mountSolarObservation(viewport: HTMLElement, tabs: HTMLElement, onChange: () => void) {
  const stage = viewport.querySelector<HTMLElement>('#solar-observation')!;
  const status = stage.querySelector<HTMLElement>('#solar-observation-status')!;
  const photo = stage.querySelector<HTMLElement>('#solar-observation-image')!;
  let lang: Lang = 'en';
  let visible = false;
  let index = 0;
  let token = 0;
  let loadState: 'idle' | 'loading' | 'ready' | 'error' = 'idle';
  let scale = 1;
  let x = 0, y = 0;
  const pointers = new Map<number, { x: number; y: number }>();
  const t = (zh: string, en: string) => lang === 'zh' ? zh : en;
  const frame = () => {
    const item = SUN_OPTIONS[index];
    return item.id === 'model' ? null : item;
  };
  const buttons = SUN_OPTIONS.map((item, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ghost';
    button.dataset.sunMode = item.id;
    button.addEventListener('click', () => {
      if (visible && index !== i) {
        index = i;
        loadFrame();
        paint();
        onChange();
      }
    });
    tabs.append(button);
    return button;
  });

  function paint() {
    const item = frame();
    tabs.hidden = !visible;
    tabs.setAttribute('aria-label', t('太阳观察方式', 'Solar viewing modes'));
    stage.hidden = !item || !visible;
    viewport.dataset.sunView = stage.hidden ? 'model' : 'archive';
    stage.dataset.state = loadState;
    status.hidden = !item || loadState === 'ready';
    status.textContent = loadState === 'error' ? t('这张档案图未加载。可以切回三维模型。', 'This archive image could not load. Switch back to the 3D model.')
      : t('正在加载观测影像…', 'Loading the observation…');
    if (photo.firstElementChild instanceof HTMLImageElement) {
      photo.firstElementChild.alt = item ? t(item.zhNote, item.enNote) : '';
    }
    for (const [i, button] of buttons.entries()) {
      button.textContent = t(SUN_OPTIONS[i].zh, SUN_OPTIONS[i].en);
      button.setAttribute('aria-pressed', String(i === index));
    }
  }

  function updateTransform() {
    const size = Math.min(stage.clientWidth, stage.clientHeight);
    const boundX = Math.max(0, (size * scale - stage.clientWidth) / 2);
    const boundY = Math.max(0, (size * scale - stage.clientHeight) / 2);
    x = Math.max(-boundX, Math.min(boundX, x));
    y = Math.max(-boundY, Math.min(boundY, y));
    photo.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
  }

  function reset() { scale = 1; x = 0; y = 0; pointers.clear(); updateTransform(); }

  function loadFrame() {
    const item = frame(), current = ++token;
    photo.replaceChildren();
    reset();
    if (!item) { loadState = 'idle'; return; }
    loadState = 'loading';
    const img = new Image();
    img.decoding = 'async';
    img.draggable = false;
    img.onload = () => {
      if (current !== token) return;
      loadState = 'ready';
      photo.replaceChildren(img);
      updateTransform();
      paint();
    };
    img.onerror = () => {
      if (current !== token) return;
      loadState = 'error';
      paint();
    };
    img.src = `/textures/solar/${item.file}`;
  }

  function zoom(factor: number) {
    scale = Math.max(1, Math.min(4, scale * factor));
    updateTransform();
  }

  stage.addEventListener('wheel', (event) => {
    if (loadState !== 'ready') return;
    event.preventDefault();
    zoom(Math.exp(-event.deltaY * .0025));
  }, { passive: false });
  stage.addEventListener('pointerdown', (event) => {
    if (loadState !== 'ready' || event.button !== 0) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove', (event) => {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    const next = { x: event.clientX, y: event.clientY };
    const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
    pointers.set(event.pointerId, next);
    if (other) {
      const oldGap = Math.hypot(before.x - other.x, before.y - other.y);
      if (oldGap > 1) zoom(Math.hypot(next.x - other.x, next.y - other.y) / oldGap);
    } else {
      x += next.x - before.x;
      y += next.y - before.y;
      updateTransform();
    }
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    stage.addEventListener(name, (event) => pointers.delete(event.pointerId));
  }
  new ResizeObserver(updateTransform).observe(stage);

  return {
    frame,
    isArchive: () => visible && frame() !== null,
    reset,
    zoom,
    sync(active: boolean, language: Lang) {
      lang = language;
      visible = active;
      if (!active && index > 0) { index = 0; loadFrame(); }
      paint();
    },
  };
}
