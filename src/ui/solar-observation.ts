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
    movie: 'sdo-flare-304.mp4', replayStartTAI: 6 * 3600 + 23 * 60 + 29,
    zhNote: '极紫外假彩色。可看见太阳边缘的等离子体结构，以及右下方活跃区的耀斑。',
    enNote: 'False-color extreme ultraviolet. Shows plasma structures at the limb and the flare in the lower-right active region.',
    source: 'https://svs.gsfc.nasa.gov/5286/' },
  { id: '171', zh: '日冕 171 Å', en: 'Corona 171 Å',
    file: 'sdo-aia-171.webp', instrument: 'SDO / AIA 171 Å', timestamp: '06:59:33 TAI',
    movie: 'sdo-flare-171.mp4', replayStartTAI: 6 * 3600 + 23 * 60 + 33,
    zhNote: '极紫外假彩色。发亮的弧线是日冕中的等离子体环，不是光球表面的纹理。',
    enNote: 'False-color extreme ultraviolet. Bright arcs are plasma loops in the corona, not photosphere texture.',
    source: 'https://svs.gsfc.nasa.gov/5286/' },
] as const;

// Separate archival crops, never textures on the globes.
const OCCATOR = {
  id: 'occator', file: 'occator.webp', instrument: 'Dawn · Framing Camera · PIA21924',
  zhNote: 'Occator 坑内的 Cerealia Facula 亮斑。拼图各处清晰度不一。',
  enNote: 'Cerealia Facula, the bright deposit in Occator crater. Image resolution varies.',
  source: 'https://science.nasa.gov/photojournal/mosaic-of-cerealia-facula-in-occator-crater/',
} as const;

const FACULA = {
  ...OCCATOR, id: 'facula', file: 'facula.webp',
  zhNote: 'Cerealia Facula 亮斑，位于概览中心偏左下方。留意亮纹之间的细暗线。',
  enNote: 'Cerealia Facula, just below and left of center in the overview. Look for fine dark lines between the bright streaks.',
} as const;

const OCTAVIA = {
  id: 'octavia', file: 'octavia.webp', instrument: 'Dawn · Framing Camera · PIA15866',
  zhNote: 'Octavia 坑内的滑坡。左侧是弧形前缘，右侧是滑坡头部。',
  enNote: 'Landslide in Octavia crater. Look for the rounded toe on the left and the head on the right.',
  source: 'https://science.nasa.gov/photojournal/hamo-and-lamo-images-of-octavia-crater/',
} as const;

const USHAS = {
  id: 'ushas', file: 'ushas.webp', instrument: 'Magellan · SAR · PIA00213',
  zhNote: '乌沙斯山（Ushas Mons）东北方，一片亮色沉积物从直径约 1 公里的坑向外展宽，可能与爆炸式火山活动有关。',
  enNote: 'Northeast of Ushas Mons, a bright deposit fans out from a crater about 1 km across. It may be evidence of explosive volcanism.',
  source: 'https://science.nasa.gov/photojournal/venus-ushas-mons/',
} as const;

const HOLLOWS = {
  id: 'hollows', file: 'hollows.webp', instrument: 'MESSENGER · MDIS NAC · PIA18117',
  zhNote: '图中形状不规则的浅洼地位于 Sholem Aleichem 撞击坑的坑壁上。',
  enNote: 'Hollows are shallow, irregular depressions. Here they cluster on the wall of Sholem Aleichem crater.',
  source: 'https://science.nasa.gov/photojournal/high-resolution-hollows/',
} as const;

const HIRISE = {
  id: 'hirise', file: 'hirise.webp', instrument: 'MRO · HiRISE · PIA21758',
  zhNote: '大撞击坑壁上的小坑。彩色特写展示东侧坑缘，北朝上。',
  enNote: 'A crater on a crater wall. This north-up color detail shows the eastern rim.',
  source: 'https://science.nasa.gov/photojournal/a-crater-on-a-crater-wall/',
} as const;

const EJECTA = {
  ...HIRISE, id: 'ejecta', file: 'hirise-wide.webp',
  zhNote: '北朝上。小坑的暗色块状喷出物沿坡向西（左）流动。',
  enNote: 'North is up. Dark, blocky ejecta flowed downhill to the west (left) from the small crater.',
} as const;

export const SUN_REPLAY_FOCUS = 6;
const REPLAY_FPS = 15;
const OBSERVATION_STEP_SECONDS = 24;

export function replayTimeTAI(start: number, seconds: number): string {
  const frame = Math.max(0, Math.floor(seconds * REPLAY_FPS + .0001));
  const value = start + frame * OBSERVATION_STEP_SECONDS;
  return [Math.floor(value / 3600), Math.floor((value % 3600) / 60), value % 60]
    .map((part) => String(part).padStart(2, '0')).join(':') + ' TAI';
}

export function mountSolarObservation(viewport: HTMLElement, tabs: HTMLElement, onChange: () => void) {
  const stage = viewport.querySelector<HTMLElement>('#solar-observation')!;
  const keys = viewport.querySelector<HTMLElement>('#solar-camera-keys')!;
  stage.setAttribute('role', 'group');
  const status = stage.querySelector<HTMLElement>('#solar-observation-status')!;
  const photo = stage.querySelector<HTMLElement>('#solar-observation-image')!;
  const panel = document.querySelector<HTMLElement>('#solar-replay-panel')!;
  const replayButton = panel.querySelector<HTMLButtonElement>('#solar-replay-toggle')!;
  const focusButton = panel.querySelector<HTMLButtonElement>('#solar-replay-focus')!;
  const playControls = panel.querySelector<HTMLElement>('#solar-play-controls')!;
  const playButton = panel.querySelector<HTMLButtonElement>('#solar-play')!;
  const seek = panel.querySelector<HTMLInputElement>('#solar-seek')!;
  const timestamp = panel.querySelector<HTMLOutputElement>('#solar-replay-time')!;
  let lang: Lang = 'en';
  const occator = document.querySelector<HTMLButtonElement>('#solar-occator')!;
  const facula = document.querySelector<HTMLButtonElement>('#solar-facula')!;
  const octavia = document.querySelector<HTMLButtonElement>('#solar-octavia')!;
  const ushas = document.querySelector<HTMLButtonElement>('#solar-ushas')!;
  const hollows = document.querySelector<HTMLButtonElement>('#solar-hollows')!;
  const hirise = document.querySelector<HTMLButtonElement>('#solar-hirise')!;
  const wide = document.querySelector<HTMLButtonElement>('#solar-hirise-wide')!;
  const crops = [[occator, OCCATOR], [facula, FACULA], [octavia, OCTAVIA], [hollows, HOLLOWS],
    [ushas, USHAS], [hirise, HIRISE], [wide, EJECTA]] as const;
  let detail: typeof crops[number][1] | null = null;
  let visible = false;
  let noModel = false;
  let index = 0;
  let token = 0;
  let loadState: 'idle' | 'loading' | 'ready' | 'error' = 'idle';
  let replay = false;
  let video: HTMLVideoElement | null = null;
  let position = 0;
  let scale = 1;
  let x = 0, y = 0;
  // Keep the user's offset as a fraction of the image height, before any temporary resize clamp.
  let offsetX = 0, offsetY = 0;
  const pointers = new Map<number, { x: number; y: number }>();
  const t = (zh: string, en: string) => lang === 'zh' ? zh : en;
  const frame = () => {
    if (detail) return detail;
    const item = SUN_OPTIONS[index];
    return item.id === 'model' ? null : item;
  };
  function replaySource() {
    const item = frame();
    return item && 'movie' in item ? item : null;
  }
  const buttons = SUN_OPTIONS.map((item, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ghost';
    button.dataset.sunMode = item.id;
    button.addEventListener('click', () => {
      if (visible && index !== i) {
        index = i;
        loadFrame(true);
        paint();
        onChange();
      }
    });
    tabs.append(button);
    return button;
  });

  for (const [button, image] of crops) {
    button.addEventListener('click', () => {
      if (button === wide) detail = detail === HIRISE ? EJECTA : HIRISE;
      else if (button === facula) detail = detail === OCCATOR ? FACULA : OCCATOR;
      else detail = detail ? null : image;
      loadFrame();
      if (detail === OCCATOR) scale = 1.8; // Frame the deposit. Reset shows the entire crop.
      onChange();
      viewport.scrollIntoView({ block: 'nearest' });
    });
  }

  function paint() {
    const item = frame();
    const moving = replay && !!replaySource();
    tabs.hidden = !visible || !occator.hidden || !octavia.hidden || !hollows.hidden || !ushas.hidden || !hirise.hidden;
    const back = noModel ? t('返回详情', 'Back to details') : t('返回三维模型', 'Back to 3D');
    if (!occator.hidden) occator.textContent = detail ? back : t('Occator · 二维特写', 'Occator · 2D detail');
    facula.hidden = detail !== FACULA && detail !== OCCATOR;
    if (!facula.hidden) facula.textContent = detail === FACULA ? t('返回拼图概览', 'Back to overview') : t('亮斑原图局部', 'Bright deposit detail');
    if (!octavia.hidden) octavia.textContent = detail ? back : t('Octavia · 二维特写', 'Octavia · 2D detail');
    if (!ushas.hidden) ushas.textContent = detail ? back : t('麦哲伦号 · 二维雷达图', 'Magellan · 2D radar');
    stage.classList.toggle('ushas', detail === USHAS);
    if (!hollows.hidden) hollows.textContent = detail ? back : t('浅洼地 · 二维特写', 'Hollows · 2D detail');
    if (!hirise.hidden) hirise.textContent = detail ? back : t('HiRISE · 二维特写', 'HiRISE · 2D detail');
    wide.hidden = detail !== HIRISE && detail !== EJECTA;
    if (!wide.hidden) wide.textContent = detail === HIRISE ? t('查看全坑与喷出物', 'Show crater & ejecta') : t('查看坑缘特写', 'Show rim detail');
    tabs.setAttribute('aria-label', t('太阳观察方式', 'Solar viewing modes'));
    stage.hidden = !item || !visible;
    viewport.dataset.sunView = stage.hidden ? 'model' : 'archive';
    stage.dataset.state = loadState;
    if (visible && item && loadState === 'ready') {
      stage.tabIndex = 0;
      stage.setAttribute('aria-label', detail === OCTAVIA ? t('Octavia 滑坡档案图', 'Octavia landslide archive image')
        : detail === FACULA ? t('Cerealia Facula 亮斑原图局部', 'Cerealia Facula bright deposit detail')
        : detail === OCCATOR ? t('Occator 亮斑档案图', 'Occator bright spot archive image')
        : detail === USHAS ? t('金星乌沙斯山东北方雷达档案图', 'Venus radar archive northeast of Ushas Mons')
        : detail === HOLLOWS ? t('水星坑壁浅洼地档案图', 'Mercury crater wall hollows archive image')
        : detail === HIRISE ? t('HiRISE 火星坑缘特写', 'HiRISE Mars crater rim detail')
        : detail === EJECTA ? t('HiRISE 火星撞击坑与喷出物', 'HiRISE Mars crater and ejecta')
        : moving ? t('太阳耀斑回放', 'Solar flare replay') : t('太阳档案静图', 'Solar archive image'));
      stage.setAttribute('aria-describedby', keys.id);
      keys.textContent = t('方向键平移影像 · + / − 缩放 · Home 重置', 'Arrows move image · + / − zoom · Home resets');
    } else {
      if (document.activeElement === stage) {
        const target = !visible ? document.getElementById('solar-close') : moving ? replayButton : buttons[index];
        target?.focus();
      }
      stage.removeAttribute('tabindex');
      stage.removeAttribute('aria-label');
      stage.removeAttribute('aria-describedby');
    }
    status.hidden = !item || loadState === 'ready';
    status.textContent = loadState === 'error' ? moving
      ? t('回放未加载，仍可返回静图。', 'The replay could not load. The still image is still available.')
      : detail === FACULA
      ? t('局部影像未加载。请返回拼图概览后重试。', 'Detail unavailable. Return to the overview to try again.')
      : noModel && detail
      ? t('档案图未加载。请返回详情，再打开影像重试。', 'Image unavailable. Return to details and open the image again to retry.')
      : t('这张档案图未加载。可以切回三维模型。', 'This archive image could not load. Switch back to the 3D model.')
      : t('正在加载观测影像…', 'Loading the observation…');
    panel.hidden = !visible || !replaySource();
    replayButton.textContent = moving ? t('返回静图', 'Return to still') : t('耀斑回放', 'Flare replay');
    replayButton.setAttribute('aria-pressed', String(moving));
    focusButton.textContent = t('聚焦耀斑', 'Focus on flare');
    focusButton.disabled = loadState !== 'ready';
    playControls.hidden = !moving;
    seek.setAttribute('aria-label', t('耀斑回放时间轴', 'Flare replay timeline'));
    paintPlayback();
    if (photo.firstElementChild instanceof HTMLImageElement) {
      photo.firstElementChild.alt = item ? t(item.zhNote, item.enNote) : '';
    }
    for (const [i, button] of buttons.entries()) {
      button.textContent = t(SUN_OPTIONS[i].zh, SUN_OPTIONS[i].en);
      button.setAttribute('aria-pressed', String(i === index));
    }
  }

  function paintPlayback() {
    const item = replaySource(), media = video;
    const ready = !!media && Number.isFinite(media.duration) && media.duration > 0;
    const playing = ready && !media.paused && !media.ended;
    playButton.textContent = playing ? t('暂停', 'Pause') : t('播放', 'Play');
    playButton.disabled = !ready || loadState === 'error';
    seek.disabled = !ready || loadState === 'error';
    if (ready) seek.max = String(Math.max(0, Math.ceil(media.duration * REPLAY_FPS - .00001) - 1));
    const current = ready ? media.currentTime : position;
    const clamped = Math.min(Number(seek.max), Math.floor(current * REPLAY_FPS + .0001));
    seek.value = String(clamped);
    const clock = item ? replayTimeTAI(item.replayStartTAI, clamped / REPLAY_FPS) : '';
    if (timestamp.textContent !== clock) timestamp.textContent = clock;
    seek.setAttribute('aria-valuetext', clock);
  }

  function updateTransform(reframe = false) {
    const width = stage.clientWidth, height = stage.clientHeight;
    // Fit and pan PIA00213 by columns [321, 927), excluding only solid black margins.
    const ratio = detail === USHAS ? 606 / 1500 : detail === HOLLOWS ? 1020 / 1024 : 1;
    const fit = Math.min(width / ratio, height);
    if (!fit) return;
    if (detail === USHAS && reframe && photo.firstElementChild instanceof HTMLImageElement) {
      photo.firstElementChild.style.height = fit + 'px';
    }
    const imageHeight = fit * scale;
    const boundX = Math.max(0, (imageHeight * ratio - width) / 2);
    const boundY = Math.max(0, (imageHeight - height) / 2);
    x = Math.max(-boundX, Math.min(boundX, reframe ? offsetX * imageHeight : x));
    y = Math.max(-boundY, Math.min(boundY, reframe ? offsetY * imageHeight : y));
    if (!reframe) {
      offsetX = x / imageHeight;
      offsetY = y / imageHeight;
    }
    photo.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
  }

  function endGesture() {
    for (const id of pointers.keys()) {
      if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
    }
    pointers.clear();
  }

  function reset() {
    scale = 1;
    x = y = offsetX = offsetY = 0;
    endGesture();
    updateTransform();
  }

  function loadFrame(preserveView = false) {
    const oldVideo = video;
    const item = frame(), current = ++token;
    if (oldVideo && Number.isFinite(oldVideo.duration)) position = oldVideo.currentTime;
    video = null;
    if (oldVideo) {
      oldVideo.pause();
      oldVideo.removeAttribute('src');
      oldVideo.load();
    }
    photo.replaceChildren();
    if (preserveView) endGesture();
    else reset();
    if (!replaySource()) { replay = false; position = 0; }
    if (!item) { loadState = 'idle'; return; }
    loadState = 'loading';
    const moving = replay ? replaySource() : null;
    if (moving) {
      const media = document.createElement('video');
      video = media;
      media.playsInline = true;
      media.muted = true;
      media.preload = 'auto';
      media.poster = `/textures/solar/${moving.file}`;
      media.setAttribute('aria-label', moving.instrument);
      media.addEventListener('loadedmetadata', () => {
        if (current !== token) return;
        media.currentTime = Math.min(position, Math.max(0, media.duration - 1 / REPLAY_FPS));
        paintPlayback();
      });
      media.addEventListener('loadeddata', () => {
        if (current !== token) return;
        loadState = 'ready';
        updateTransform(true);
        paint();
      });
      for (const name of ['play', 'pause', 'timeupdate', 'seeked', 'ended'] as const) {
        media.addEventListener(name, () => { if (current === token) paintPlayback(); });
      }
      media.addEventListener('error', () => {
        if (current !== token) return;
        loadState = 'error';
        paint();
      });
      photo.replaceChildren(media);
      media.src = `/textures/solar/${moving.movie}`;
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    img.draggable = false;
    const opener = document.activeElement;
    img.onload = () => {
      if (current !== token) return;
      loadState = 'ready';
      photo.replaceChildren(img);
      updateTransform(true);
      paint();
      if (detail && opener === document.activeElement && opener?.matches(':focus-visible')) stage.focus({ preventScroll: true });
    };
    img.onerror = () => {
      if (current !== token) return;
      loadState = 'error';
      paint();
    };
    img.src = `/textures/solar/${item.file}`;
  }

  replayButton.addEventListener('click', () => {
    if (!replaySource()) return;
    replay = !replay;
    loadFrame(true);
    paint();
    onChange();
  });
  focusButton.addEventListener('click', () => {
    if (!replaySource() || loadState !== 'ready') return;
    if (video && Number.isFinite(video.duration)) {
      video.pause();
      video.currentTime = Math.min(SUN_REPLAY_FOCUS, video.duration);
      paintPlayback();
    }
    scale = 2.25;
    const size = Math.min(stage.clientWidth, stage.clientHeight) * scale;
    x = -0.23 * size;
    y = -0.096 * size;
    updateTransform();
  });
  playButton.addEventListener('click', () => {
    const media = video;
    if (!media || !Number.isFinite(media.duration)) return;
    if (media.paused) {
      if (media.ended) media.currentTime = 0;
      void media.play().catch(() => { if (media === video) paintPlayback(); });
    } else media.pause();
  });
  seek.addEventListener('input', () => {
    if (!video || !Number.isFinite(video.duration)) return;
    video.currentTime = Number(seek.value) / REPLAY_FPS + .0001;
    paintPlayback();
  });

  function zoom(factor: number) {
    scale = Math.max(1, Math.min(4, scale * factor));
    updateTransform();
  }

  stage.addEventListener('keydown', (event) => {
    if (stage.hidden || loadState !== 'ready' || event.target !== stage || document.activeElement !== stage
      || event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey
      || (event.shiftKey && event.key !== '+')) return;
    const step = Math.min(stage.clientWidth, stage.clientHeight) / 8;
    switch (event.key) {
      case 'ArrowLeft': x -= step; break;
      case 'ArrowRight': x += step; break;
      case 'ArrowUp': y -= step; break;
      case 'ArrowDown': y += step; break;
      case '+': event.preventDefault(); return zoom(1.25);
      case '-': event.preventDefault(); return zoom(.8);
      case 'Home': event.preventDefault(); return reset();
      default: return;
    }
    event.preventDefault();
    updateTransform();
  });

  stage.addEventListener('wheel', (event) => {
    if (loadState !== 'ready') return;
    event.preventDefault();
    zoom(Math.exp(-event.deltaY * .0025));
  }, { passive: false });
  // As on the 3D canvas, keep a quick pan from suppressing the next tap on Back.
  stage.addEventListener('touchmove', event => {
    if (detail && loadState === 'ready' && event.cancelable) event.preventDefault();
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
  const resizeObserver = new ResizeObserver(() => {
    endGesture();
    updateTransform(true);
  });
  resizeObserver.observe(stage);

  return {
    frame,
    isArchive: () => visible && frame() !== null,
    isReplay: () => visible && replay && replaySource() !== null,
    pause: () => video?.pause(),
    connect: () => resizeObserver.observe(stage),
    dispose: () => {
      video?.pause();
      resizeObserver.disconnect();
    },
    reset,
    zoom,
    sync(active: 'sun' | 'ceres' | 'vesta' | 'mercury' | 'venus' | 'mars' | false, language: Lang, withoutModel = false) {
      lang = language;
      noModel = withoutModel;
      visible = !!active;
      occator.hidden = active !== 'ceres';
      octavia.hidden = active !== 'vesta';
      ushas.hidden = active !== 'venus';
      hollows.hidden = active !== 'mercury';
      hirise.hidden = active !== 'mars';
      if ((active !== 'sun' && index > 0) || ((detail === OCCATOR || detail === FACULA) && occator.hidden)
        || (detail === OCTAVIA && octavia.hidden) || (detail === HOLLOWS && hollows.hidden)
        || (detail === USHAS && ushas.hidden) || ((detail === HIRISE || detail === EJECTA) && hirise.hidden)) {
        index = 0;
        detail = null;
        loadFrame();
      }
      paint();
    },
  };
}

export interface SolarFocusCandidate {
  isConnected?: boolean;
  hidden?: boolean;
  disabled?: boolean;
  tabIndex?: number;
  getAttribute?(name: string): string | null;
  focus(): void;
}

export function resolveSolarRetryFocusTarget(
  canvas: SolarFocusCandidate | null | undefined,
  fallbacks: ReadonlyArray<SolarFocusCandidate | null | undefined>,
): SolarFocusCandidate | null {
  if (
    canvas
    && canvas.isConnected !== false
    && !canvas.hidden
    && (canvas.tabIndex ?? -1) >= 0
    && canvas.getAttribute?.('aria-hidden') !== 'true'
  ) {
    return canvas;
  }
  for (const el of fallbacks) {
    if (el && el.isConnected !== false && !el.hidden && !el.disabled) return el;
  }
  return null;
}
