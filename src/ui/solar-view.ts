import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Lang } from '../i18n';
import {
  distanceAU, heliocentricSceneAU, mapSolarPosition, sampleSolarOrbit, SATURN_RING_INNER_KM, SATURN_RING_OUTER_KM,
  PLUTO, SOLAR_BODIES, SOLAR_DAY_MS,
  type SolarBody, type SolarId, type SolarScale, type SolarVec,
} from '../orbit/solar-system';
import { makeSolarBodyGeometry, makeSaturnRingGeometry, setPlanetocentricUV } from '../scene/solar-geometry';
import { charonOrbitKm, plutoCharon, plutoOrbitKm } from '../orbit/charon';
import { europaPath, europaPosition, projectEuropa } from '../orbit/europa';
import { COMET, cometAvailable, cometPath, cometPosition } from '../orbit/comet67p';
import { MAIN_BELT, beltPosition, type BeltBody } from '../orbit/main-belt';
import { makeSolarSky } from '../scene/solar-sky';
import { buildSolarLimb } from '../scene/solar-atmosphere';
import {
  addEarthNight, addSaturnRingShadow, makeEarthClouds, makeSaturnRingMaterial,
  makeSolarPhotosphere, solarStudioDirection, SOLAR_DEFAULT_PHASE,
} from '../scene/solar-materials';
import {
  applyPlanetTerrain, DEFAULT_TERRAIN_FACTOR, setTerrainFactor, SOLAR_TERRAIN, terrainLocation,
} from '../scene/solar-terrain';
import { mountSolarObservation } from './solar-observation';
import { formatSolarHash, isLocalViewHost, parseSolarUtc } from './url-state';

interface Hooks {
  dayPreview?: Promise<HTMLImageElement | null>;
  language(): Lang;
  time(): number;
  step(days: number): void;
  jump(timeMs: number): void;
  now(): void;
  earthMoon(): void;
}
const bodies = [...SOLAR_BODIES, ...MAIN_BELT, PLUTO, COMET];
type Overview = typeof bodies[number];
type Id = Overview['id'];
type Mode = 'orbit' | 'inspect';

const viewportFit = (aspect: number) => THREE.MathUtils.clamp(aspect, .53, 1);
// Inspect-only spheres. The overview and the orbital inset keep Jupiter as their reference.
const EUROPA = { id: 'europa', zh: '木卫二', en: 'Europa', diameter: 3100, radius: 1550, polar: 1550, tilt: 0 } as const;
const GANYMEDE = { id: 'ganymede', zh: '木卫三', en: 'Ganymede', diameter: 5262.4, radius: 2631.2, polar: 2631.2, tilt: 0 } as const;
const IO = { id: 'io', zh: '木卫一', en: 'Io', diameter: 3642.98, radius: 1821.49, polar: 1821.49, tilt: 0 } as const;
const CALLISTO = { id: 'callisto', zh: '木卫四', en: 'Callisto', diameter: 4820.6, radius: 2410.3, polar: 2410.3, tilt: 0 } as const;
const CHARON = { id: 'charon', zh: '卡戎', en: 'Charon', diameter: 1212, radius: 606, polar: 606, tilt: 0 } as const;
const MIRANDA = { id: 'miranda', zh: '天卫五（米兰达）', en: 'Miranda', diameter: 471.6, radius: 235.8, polar: 235.8, tilt: 0 } as const;
const TRITON = { id: 'triton', zh: '海卫一', en: 'Triton', diameter: 2705.2, radius: 1352.6, polar: 1352.6, tilt: 0 } as const;
type Moon = typeof EUROPA | typeof GANYMEDE | typeof IO | typeof CALLISTO | typeof CHARON | typeof TRITON | typeof MIRANDA;
type MoonView = { body: Moon; from: Mode; opener: HTMLButtonElement };
const planetTexture = (body: SolarId | BeltBody['id'] | typeof PLUTO.id | Moon['id']) => `/textures/solar/${body}.webp`;
const LANDMARKS = {
  mars: [[18.65, -133.8, '奥林帕斯山', 'Olympus Mons'], [-14, -64, '水手谷', 'Valles Marineris']],
  // IAU Gazetteer centers, degrees north and west (Europa's map starts at 0°).
  europa: [[-25.2, 271.4, 'Pwyll\n明亮射纹', 'Pwyll\nBright rays'], [2.6, 181.9, 'Cilix\n明亮中心', 'Cilix\nBright center']],
  // Dawn: IAU planetocentric north/east. Fit the broad south polar basin to the viewport.
  ceres: [[19.82, 239.33, 'Occator\n亮斑', 'Occator\nBright spots'], [5.8, 10.77, 'Haulani\n亮色喷出物', 'Haulani\nBright ejecta']],
  vesta: [[8.98, 339.55, 'Marcia\n大型撞击坑', 'Marcia\nLarge crater'], [-71.95, 86.3, 'Rheasilvia\n南极盆地', 'Rheasilvia\nPolar basin', true]],
  mercury: [[30.5, 162.7, '卡洛里斯盆地', 'Caloris Basin']],
} as const;

function vector(p: SolarVec) { return new THREE.Vector3(p.x, p.y, p.z); }

export function mountSolarView(hooks: Hooks) {
  const get = <T extends HTMLElement>(id: string) => document.getElementById(`solar-${id}`) as T;
  const open = get<HTMLButtonElement>('open');
  const close = get<HTMLButtonElement>('close');
  const copy = get<HTMLButtonElement>('copy');
  const localLink = isLocalViewHost(location.hostname);
  const png = get<HTMLButtonElement>('png');
  const transparent = get<HTMLInputElement>('transparent');
  const copyStatus = get('copy-status');
  const link = get<HTMLInputElement>('link');
  const dialog = get<HTMLDialogElement>('dialog');
  const stamp = get<HTMLTimeElement>('time');
  const jump = get<HTMLButtonElement>('jump');
  const form = get<HTMLFormElement>('jump-form');
  const dateInput = get<HTMLInputElement>('date');
  const timeInput = get<HTMLInputElement>('clock');
  const error = get('jump-error');
  const viewport = get('viewport');
  const starsControl = get('stars-control');
  const stars = get<HTMLInputElement>('stars');
  const sky = get<HTMLCanvasElement>('sky');
  let drawSky: ReturnType<typeof makeSolarSky>;
  stars.addEventListener('change', updateSky);
  const retry = get<HTMLButtonElement>('retry');
  let retryFailed: (() => void) | null = null;
  let retrying = false;
  let legacyRings = false;
  retry.addEventListener('click', () => {
    if (!dialog.open || retry.hidden || retrying || !retryFailed) return;
    retrying = true;
    paintText();
    retryFailed();
  });
  const observation = mountSolarObservation(viewport, get('spectrum'), () => { paintText(); render(); });
  const labelLayer = get('labels');
  const orbitButton = get<HTMLButtonElement>('orbit');
  const inspectButton = get<HTMLButtonElement>('inspect');
  const earthMoon = get<HTMLButtonElement>('earth-moon');
  const scaleControl = get<HTMLSelectElement>('scale');
  const credits = get('credit');
  const belt = get('belt');
  const dust = get<HTMLInputElement>('dust');
  let minor: BeltBody | typeof PLUTO | typeof COMET | undefined;
  const planetNav = get('bodies');
  let lastPickerId: Id | undefined;
  const query = get<HTMLInputElement>('query');
  const clear = get<HTMLButtonElement>('clear');
  const empty = get('empty');
  const phase = get<HTMLInputElement>('phase');
  const terrainControl = get<HTMLSelectElement>('terrain');
  const landmarks = get('landmarks');
  const mola = get<HTMLButtonElement>('mola');
  let mapLoad: 'idle' | 'loading' | 'failed' = 'idle';
  let restoreMars: (() => void) | undefined;
  let terrainFactor = DEFAULT_TERRAIN_FACTOR;
  let terrainObject: THREE.Mesh | null = null;
  let terrainBody: SolarBody | null = null;
  let paintedLandmarks: keyof typeof LANDMARKS | null = null;
  const yAxis = new THREE.Vector3(0, 1, 0);
  let focusYaw = 0;
  const sunDirection = solarStudioDirection(SOLAR_DEFAULT_PHASE, new THREE.Vector3());
  const localSun = new THREE.Vector3();
  const inverseRotation = new THREE.Quaternion();
  phase.value = String(SOLAR_DEFAULT_PHASE);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, .012, 180);
  const orbitGroup = new THREE.Group();
  const detailGroup = new THREE.Group();
  const bodyNodes = new Map<Id, { mesh: THREE.Mesh; line: THREE.Line | null; tag: HTMLElement; chip: HTMLButtonElement }>();
  const textures = new Map<string, Promise<THREE.Texture>>();
  const loader = new THREE.TextureLoader();
  let renderer: THREE.WebGLRenderer | null = null;
  let controls: OrbitControls | null = null;
  let mode: Mode = 'orbit';
  let moon: MoonView | undefined;
  let scale: SolarScale = 'compact';
  const earth = SOLAR_BODIES.find((body) => body.id === 'earth')!;
  let selected: SolarBody = earth;
  const compare = get<HTMLDetailsElement>('compare');
  let paths = new Map<Id, SolarVec[]>();
  let positions = new Map<Id, SolarVec>();
  let orbitAt = Number.NaN;
  let lastTime = Number.NaN;
  let loadToken = 0;
  let detail: THREE.Group | null = null;
  let preview: THREE.Texture | null = null;
  let viewError = false;
  let handingOff = false;
  const t = (zh: string, en: string) => hooks.language() === 'zh' ? zh : en;
  const label = (b: Overview | Moon) => t(b.zh, b.en);

  function closeJump() {
    form.hidden = true;
    jump.setAttribute('aria-expanded', 'false');
    error.textContent = '';
  }

  jump.addEventListener('click', () => {
    if (!form.hidden) return closeJump();
    dateInput.value = stamp.dateTime.slice(0, 10);
    timeInput.value = stamp.dateTime.slice(11, 19);
    form.hidden = false;
    jump.setAttribute('aria-expanded', 'true');
    dateInput.focus();
    form.scrollIntoView({ block: 'nearest' });
  });
  function cancelJump() {
    closeJump();
    jump.focus();
  }
  get('cancel').addEventListener('click', cancelJump);
  const focusView = get<HTMLButtonElement>('focus');
  const coverageKey = document.createElement('span');
  let savedScroll = 0;
  function setFocusView(active: boolean) {
    coverageKey.hidden = !active;
    focusView.textContent = active ? t('退出专注', 'Exit focus') : t('专注近景', 'Focus view');
    if (active === dialog.hasAttribute('data-focus')) return;
    if (active) savedScroll = dialog.scrollTop;
    dialog.toggleAttribute('data-focus', active);
    if (active) renderer?.domElement.focus({ preventScroll: true });
    else if (dialog.open) {
      dialog.scrollTop = savedScroll;
      const back = focusView.hidden ? close : focusView;
      back.focus({ preventScroll: true });
      back.scrollIntoView({ block: 'nearest' });
    }
  }
  function syncFocusView() {
    focusView.hidden = !cameraActive() || viewport.dataset.texture !== 'ready' || !renderer || renderer.getContext().isContextLost();
    setFocusView(!focusView.hidden && dialog.hasAttribute('data-focus'));
  }
  focusView.addEventListener('click', () => {
    if (!focusView.hidden) setFocusView(!dialog.hasAttribute('data-focus'));
  });
  // Repeated Escape can produce a non-cancelable native dialog cancel.
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing && dialog.hasAttribute('data-focus')) {
      event.preventDefault();
      setFocusView(false);
    }
  });
  dialog.addEventListener('cancel', event => {
    if (dialog.hasAttribute('data-focus')) {
      event.preventDefault();
      return setFocusView(false);
    }
    if (form.hidden) return;
    event.preventDefault();
    cancelJump();
  });
  form.addEventListener('input', () => { error.textContent = ''; });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const ms = parseSolarUtc(dateInput.value, timeInput.value);
    if (ms === null) {
      error.textContent = t('请输入 1957 至 2100 年内有效的 UTC 日期和时间。', 'Enter a valid UTC date and time from 1957 through 2100.');
      (dateInput.validity.valid ? timeInput : dateInput).focus();
      form.scrollIntoView({ block: 'nearest' });
      return;
    }
    hooks.jump(ms);
    refresh(hooks.time(), true);
    jump.focus();
  });

  const imageCopy = get<HTMLButtonElement>('image-copy');
  const imageStatus = get('image-status');
  const imageText = get<HTMLTextAreaElement>('image-text');
  let copyAttempt = 0;
  function clearLink() {
    copyAttempt++;
    copyStatus.textContent = '';
    link.hidden = true;
    link.value = '';
    imageStatus.textContent = '';
    imageText.hidden = true;
    imageText.value = '';
  }

  function imageCredit(body: Moon) {
    const url = get(body.id + '-credit').querySelector('a')!.href;
    const utc = t('PNG 文件名中的 UTC 为模拟时间。', ' The PNG filename uses simulated UTC.');
    if (body.id === 'charon') return [
      t('卡戎（冥卫一）· 新视野号 New Horizons LORRI/MVIC · 2015 年 7 月观测',
        'Charon · New Horizons LORRI/MVIC observations from July 2015'),
      t('2017 年发布的灰度底图 · PIA21860 图 1', 'Grayscale basemap released in 2017 · PIA21860 Fig. 1') + ' · NASA/JHUAPL/SwRI',
      t('蓝灰色表示该拼图无可用影像。', 'Blue-gray marks areas with no usable imagery in this mosaic.') + utc,
      url,
    ].join('\n');
    if (body.id === 'miranda') return [
      label(body) + ' · USGS I-1920 · The Southern Hemisphere of Miranda',
      t('左幅摄影拼图 · NASA/JPL 旅行者 2 号窄角相机，1986 年 1 月 24 日拍摄',
        'Left photomosaic · NASA/JPL Voyager 2 narrow-angle camera, 24 January 1986'),
      t('南半球影像，清晰度不一。蓝灰色表示影像缺口或已遮罩的地图标注。',
        'Southern mosaic with variable detail. Blue-gray marks gaps or masked map markings.') + utc,
      url,
    ].join('\n');
    if (body.id === 'triton') return [
      label(body) + ' · Map of Triton · PIA18668 (2014) · Paul Schenk · NASA/JPL-Caltech/Lunar & Planetary Institute',
      t('旅行者 2 号窄角相机，1989 年拍摄。色彩对比度经增强，清晰度不一。',
        'Voyager 2 narrow-angle camera, 1989. Enhanced color contrast, variable detail.'),
      t('拼图未覆盖北极。蓝灰色表示影像缺口或已遮罩的近黑像素。',
        'The north pole is outside the mosaic. Blue-gray marks gaps or masked near-black pixels.') + utc,
      url,
    ].join('\n');

    // Credit the actual Gazetteer sheets, not similarly named mission products.
    const [title, file, coverage] = {
      io: ['Controlled Photomosaic Map of Io', 'io_comp_color.pdf',
        t('保留原图配色，不保证为自然色。', 'Original mosaic colors, not necessarily natural color.')],
      europa: ['Europa', 'europa_comp.pdf',
        t('灰度拼图，极区平滑灰斑为影像缺口。', 'Grayscale mosaic. Flat gray polar patches mark gaps.')],
      ganymede: ['Ganymede', 'gany_15ppi.pdf',
        t('灰度拼图，极区黑块为影像缺口。', 'Grayscale mosaic. Black polar patches mark gaps.')],
      callisto: ['Controlled Photomosaic Map of Callisto', 'callisto_comp.pdf',
        t('灰度拼图，极区平滑灰斑为影像缺口，南极区尤为明显。',
          'Grayscale mosaic. Smooth gray polar patches mark gaps, especially in the south.')],
    }[body.id];
    return [
      t(body.zh + ' · ', '') + title + ' · USGS Astrogeology / IAU Gazetteer of Planetary Nomenclature',
      t('图幅未注明供图任务或相机。各区清晰度不一。', 'The sheet does not identify contributing missions or cameras. Detail varies by region.'),
      coverage + utc,
      'https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/' + file,
    ].join('\n');
  }

  imageCopy.addEventListener('click', async () => {
    const view = moon;
    if (!view || imageCopy.hidden || !dialog.open) return;
    clearLink();
    const attempt = copyAttempt;
    const current = () => attempt === copyAttempt && moon === view && dialog.open && !imageCopy.hidden && !dialog.hasAttribute('data-focus');
    const credit = imageCredit(view.body);
    try {
      await navigator.clipboard.writeText(credit);
      if (current()) imageStatus.textContent = t('影像来源已复制', 'Image credit copied');
    } catch {
      if (!current()) return;
      imageStatus.textContent = t('请手动复制下方影像来源。', 'Copy the image credit below manually.');
      imageText.value = credit;
      imageText.hidden = false;
      imageText.focus();
      imageText.select();
    }
  });

  copy.addEventListener('click', async () => {
    clearLink();
    const attempt = copyAttempt;
    const hash = formatSolarHash(selected.id, hooks.time());
    if (!hash || location.origin === 'null') {
      copyStatus.textContent = t('无法为当前视图生成链接。', 'A link is unavailable for this view.');
      return;
    }
    const url = location.origin + location.pathname + hash;
    try {
      await navigator.clipboard.writeText(url);
      if (attempt !== copyAttempt) return;
      copyStatus.textContent = localLink
        ? t('链接已复制，仅限在本机运行 Orbit Watch 时打开。', 'Link copied. It works only on this device while Orbit Watch is running.')
        : t('视图链接已复制', 'View link copied');
    } catch {
      if (attempt !== copyAttempt) return;
      copyStatus.textContent = localLink
        ? t('请手动复制下方链接，仅限在本机运行 Orbit Watch 时打开。',
          'Copy the link below manually. It only works on this device while Orbit Watch is running.')
        : t('请手动复制下方链接。', 'Copy the link below manually.');
      link.value = url;
      link.hidden = false;
      link.focus();
      link.select();
    }
  });

  png.addEventListener('click', async () => {
    if (!dialog.open || mode !== 'inspect' || observation.isArchive() || !renderer || !detail) return;
    clearLink();
    const attempt = copyAttempt;
    const failed = () => {
      if (attempt === copyAttempt) copyStatus.textContent = t('无法生成 PNG 图片。', 'Could not create the PNG.');
    };
    const canvas = renderer.domElement;
    if (!canvas.width || !canvas.height || renderer.getContext().isContextLost()) return failed();
    try {
      const utc = new Date(hooks.time()).toISOString().replace(/:/g, '-');
      const filename = `orbit-watch-${(moon?.body ?? minor ?? selected).id}-${utc}.png`;
      // Capture in the same turn as the draw. WebGL discards the buffer after compositing.
      render();
      let output = canvas;
      if (!transparent.checked) {
        output = document.createElement('canvas');
        output.width = canvas.width;
        output.height = canvas.height;
        const ctx = output.getContext('2d');
        if (!ctx) return failed();
        ctx.fillStyle = '#080d17'; // Solid mid-tone from the close-up backdrop.
        ctx.fillRect(0, 0, output.width, output.height);
        ctx.drawImage(canvas, 0, 0);
      }
      const blob = await new Promise<Blob | null>(resolve => output.toBlob(resolve, 'image/png'));
      if (!blob?.size || blob.type !== 'image/png') return failed();
      const url = URL.createObjectURL(blob);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      const download = document.createElement('a');
      download.href = url;
      download.download = filename;
      download.click();
    } catch {
      failed();
    }
  });

  scene.add(orbitGroup, detailGroup);
  const key = new THREE.DirectionalLight(0xfff7ed, 2.85);
  key.position.copy(sunDirection).multiplyScalar(5);
  scene.add(new THREE.HemisphereLight(0xbfd5f8, 0x11141e, .16), key);

  function syncSun() {
    solarStudioDirection(Number(phase.value), sunDirection);
    sunDirection.applyAxisAngle(yAxis, focusYaw);
    key.position.copy(sunDirection).multiplyScalar(5);
    if (detail) localSun.copy(sunDirection).applyQuaternion(inverseRotation.copy(detail.quaternion).invert());
    get('phase-value').textContent = `${phase.value}°`;
    render();
  }

  const markers = new THREE.SphereGeometry(1, 24, 16);
  const radius: Record<Id, number> = { comet67p: .25, pluto: .28, ceres: .26, vesta: .24, sun: .55, mercury: .14, venus: .2, earth: .22, mars: .17, jupiter: .42, saturn: .35, uranus: .26, neptune: .24 };
  for (const b of bodies) {
    const mesh = new THREE.Mesh(markers, new THREE.MeshBasicMaterial({ color: b.color }));
    orbitGroup.add(mesh);
    const line = b.days
      ? new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: b.color, transparent: true, opacity: .25 }))
      : null;
    if (line) orbitGroup.add(line);
    const tag = document.createElement('span');
    tag.className = 'solar-label';
    tag.dataset.body = b.id;
    labelLayer.append(tag);
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'ghost solar-chip';
    chip.dataset.body = b.id;
    chip.style.setProperty('--body-tint', `#${b.color.toString(16).padStart(6, '0')}`);
    chip.addEventListener('click', () => choose(b));
    if (b === COMET || b.id === 'pluto') {
      chip.style.minHeight = '44px';
      get('filter').after(chip);
    } else ('a' in b ? belt : planetNav).append(chip);
    bodyNodes.set(b.id, { mesh, line, tag, chip });
  }

  function filterBodies() {
    const term = query.value.trim().toLowerCase();
    let matches = 0;
    for (const body of bodies) {
      const { chip } = bodyNodes.get(body.id)!;
      const available = 'a' in body ? mode === 'orbit' && (dust.checked || viewError)
        : body === COMET || body === PLUTO ? mode === 'orbit' : true;
      chip.hidden = !available || !!term && ![chip.textContent, body.zh, body.en]
        .some(name => name?.toLowerCase().includes(term));
      if (!chip.hidden) matches++;
    }
    // These results lead to existing controls, never to new orbit objects.
    const searchable = term.length >= 2 && !viewError && renderer && !renderer.getContext().isContextLost();
    for (const { body, parent, result } of moonPaths) {
      const zh = body === CHARON ? '卡戎（冥卫一）' : body.zh;
      result.hidden = !searchable || (parent === PLUTO && mode !== 'orbit' && minor !== PLUTO)
        || !(zh.includes(term) || body.en.toLowerCase().includes(term));
      if (result.hidden) continue;
      result.textContent = t(parent.zh + ' · 显示' + zh + '近景入口', parent.en + ' · Show ' + body.en + ' close-up button');
      matches++;
    }
    clear.hidden = !query.value;
    const message = term && !matches ? t('当前视图中没有匹配的天体。', 'No matching bodies in this view.') : '';
    if (empty.textContent !== message) empty.textContent = message;
  }
  function clearFilter() {
    query.value = '';
    filterBodies();
    query.focus();
  }
  query.addEventListener('input', filterBodies);
  clear.addEventListener('click', clearFilter);
  query.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing && query.value) {
      event.preventDefault();
      clearFilter();
    }
  });

  // Fixed illustrative cross-section. Prefixes stay evenly spread as the view zooms.
  let seed = 41;
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 2 ** 32;
  const colors: number[] = [];
  const samples = Array.from({ length: 1200 }, (_, j) => {
    const angle = j * 2.39996323;
    const r = 2.1 + (j % 3) * .43 + rand() * .36;
    const height = (rand() - rand()) * (j % 4 ? .32 : .76);
    new THREE.Color(j % 4 ? 0xd2b497 : 0x93bfdb).multiplyScalar(.3 + .7 * rand()).toArray(colors, j * 3);
    return { x: r * Math.cos(angle), y: height, z: r * Math.sin(angle) };
  });
  const grains = new THREE.Points(new THREE.BufferGeometry(),
    new THREE.PointsMaterial({ size: 1.3, sizeAttenuation: false, vertexColors: true, transparent: true,
      opacity: .63, depthWrite: false }));
  grains.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  orbitGroup.add(grains);
  dust.addEventListener('change', () => choose(minor && !('a' in minor) ? minor : selected));

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(.33, .43, 40),
    new THREE.MeshBasicMaterial({ color: 0xe3f3ff, side: THREE.DoubleSide, transparent: true, opacity: .75, depthTest: false, depthWrite: false }),
  );
  halo.renderOrder = 9;
  orbitGroup.add(halo);
  let pointer: { x: number; y: number } | null = null;

  function patchLabels() {
    if (mode !== 'orbit' || !renderer) return;
    const w = viewport.clientWidth, h = viewport.clientHeight;
    const placed: { x: number; y: number }[] = [];
    const priority = [minor ?? selected, SOLAR_BODIES[0], ...bodies].filter((b, i, all) => all.indexOf(b) === i);
    for (const b of priority) {
      const node = bodyNodes.get(b.id)!;
      if (!node.mesh.visible) { node.tag.hidden = true; continue; }
      const clip = node.mesh.position.clone().project(camera);
      const x = (clip.x * .5 + .5) * w;
      const y = (1 - clip.y) * .5 * h;
      const show = clip.z > -1 && clip.z < 1 && x > 28 && x < w - 28 && y > 22 && y < h - 25
        && !placed.some((p) => Math.abs(p.x - x) < 57 && Math.abs(p.y - y) < 24);
      node.tag.hidden = !show;
      if (show) {
        node.tag.style.left = `${x}px`;
        // Keep 67P clear of the inner planets and the bottom scale badge.
        const above = b === COMET && (y < h / 2 || y > h - 68);
        node.tag.style.top = `${above ? y - 23 : y + 9}px`;
        if (above) placed.push({ x, y: y - 32 });
        placed.push({ x, y });
      }
    }
  }

  // Separate screen layer keeps both model PNG formats unchanged.
  function updateSky() {
    const hidden = starsControl.hidden || !stars.checked;
    if (sky.hidden !== hidden) sky.hidden = hidden;
    if (!hidden && renderer) drawSky?.(camera, renderer.domElement, renderer.getPixelRatio());
  }

  function render() {
    if (!dialog.open || !renderer || observation.isArchive()) return;
    if (mode === 'orbit') {
      const id = (minor ?? selected).id;
      const mesh = bodyNodes.get(id)!.mesh;
      // CSS pixels per scene unit at the Sun. Limit crowding in the inner-system view.
      const pixels = renderer.domElement.height * camera.projectionMatrix.elements[5]
        / (2 * renderer.getPixelRatio() * camera.position.length());
      const count = pixels ** 2 * (scale === 'compact' ? 7 : .8);
      grains.geometry.setDrawRange(0, Math.min(samples.length, Math.ceil(count)));
      for (const [key, node] of bodyNodes) {
        node.mesh.scale.setScalar((key === 'pluto' || key === COMET.id) && key === id ? 3 / pixels
          : minor ? Math.min(radius[key], 4 / pixels) : radius[key]);
      }
      halo.visible = mesh.visible;
      halo.position.copy(mesh.position);
      halo.quaternion.copy(camera.quaternion);
      halo.scale.setScalar(minor ? 18 / pixels : radius[id] * 3.35);
    }
    updateSky();
    renderer.render(scene, camera);
    patchLabels();
  }

  // Keep the requested zoom separate from the distance allowed in this viewport.
  let framing: { fitted: number; distance: number } | undefined;

  function onCameraChange() {
    // Orbiting alone can introduce roundoff. Only a real zoom replaces the fit.
    if (controls && framing && Math.abs(controls.getDistance() - framing.distance) > 1e-7) {
      framing = undefined;
    }
    render();
  }

  function resize() {
    if (!renderer || !dialog.open) return;
    const w = viewport.clientWidth, h = viewport.clientHeight;
    if (!w || !h) return;
    const nextAspect = w / h;
    const oldFit = viewportFit(camera.aspect);
    const nextFit = viewportFit(nextAspect);
    if (controls && nextFit !== oldFit) {
      const { target, minDistance, maxDistance } = controls;
      const fitted = framing?.fitted ?? controls.getDistance() * oldFit;
      const distance = THREE.MathUtils.clamp(fitted / nextFit, minDistance, maxDistance);
      framing = { fitted, distance };
      camera.position.sub(target).setLength(distance).add(target);
    }
    camera.aspect = nextAspect;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    render();
  }

  function aimEuropa(distance: number, lat: number, west: number) {
    // +Z is 90°E. Convert the Gazetteer's west longitude to camera azimuth.
    camera.position.setFromSphericalCoords(distance,
      THREE.MathUtils.degToRad(90 - lat), THREE.MathUtils.degToRad(270 - west));
  }

  function home(overhead = false) {
    if (!controls) return;
    framing = undefined;
    const portrait = viewportFit(camera.aspect);
    controls.target.set(0, 0, 0);
    camera.up.set(0, 1, 0);
    const outer = minor?.id === 'pluto';
    camera.far = outer ? 420 : 180;
    camera.updateProjectionMatrix();
    if (mode === 'inspect') {
      focusYaw = 0;
      const isSaturn = !minor && selected.id === 'saturn';
      const distance = (isSaturn ? 5.98 : 3.58) / portrait;
      // Pluto's map runs 0–360°E. SphereGeometry puts 90°E on +Z and 180°E on +X.
      if (moon?.body === CHARON) camera.position.setFromSphericalCoords(distance,
        THREE.MathUtils.degToRad(90 - 3.60), THREE.MathUtils.degToRad(90 + 30.80)); // Kubrick Mons, map centered on 0°E
      else if (outer) camera.position.setFromSphericalCoords(distance,
        THREE.MathUtils.degToRad(90 - 19.51), THREE.MathUtils.degToRad(178.69 - 90)); // Sputnik Planitia
      else if (moon?.body === MIRANDA) camera.position.setFromSphericalCoords(distance,
        THREE.MathUtils.degToRad(90 + 55), THREE.MathUtils.degToRad(90 - 60)); // 55°S 60°W, between Stephano and Alonso
      else if (moon?.body === TRITON) camera.position.setFromSphericalCoords(distance,
        THREE.MathUtils.degToRad(90 + 25.5), THREE.MathUtils.degToRad(90 + 14)); // Near Namazu Macula, 14°E
      else if (moon?.body === GANYMEDE) camera.position.setFromSphericalCoords(distance, Math.PI / 2, Math.PI / 4); // 45°W, Tros above right
      else if (moon?.body === IO) camera.position.setFromSphericalCoords(distance, Math.PI / 2, 3 * Math.PI / 4); // 45°E, Loki Patera above right
      else if (moon?.body === CALLISTO) camera.position.setFromSphericalCoords(distance,
        THREE.MathUtils.degToRad(90 - 14.70), THREE.MathUtils.degToRad(90 - 56)); // Valhalla, 56°W
      else if (moon) aimEuropa(distance, -5, 250); // Pwyll below left
      else camera.position.set(distance * .25, distance * (isSaturn ? .43 : .22), distance);
      controls.minDistance = isSaturn ? 2.7 : 1.35;
      controls.maxDistance = 32;
    } else {
      // Allow for Pluto's ~49 AU aphelion plus the label, even in portrait.
      const spread = minor === COMET ? (scale === 'distance' ? 7 : 19)
        : scale === 'distance' ? (outer ? 55 : minor ? 5.6 : 31) : (outer ? 32 : minor ? 15.5 : 25);
      const fit = (spread * 1.14) / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) / portrait;
      if (overhead) camera.position.set(0, fit, .003);
      else camera.position.set(spread * .27, fit * .80, fit * .55);
      controls.minDistance = 1.8;
      controls.maxDistance = outer ? 350 : 230;
    }
    controls.update();
    if (mode === 'inspect') syncSun();
    else render();
  }

  function focusLandmark(lat: number, lon: number, wide = false) {
    if (moon?.body === EUROPA || minor) {
      if (!controls || viewport.dataset.texture !== 'ready') return;
      if (minor) {
        const surface = detail?.getObjectByName(minor.id);
        if (!surface) return;
        // The UVs already account for the seams and Vesta's radial latitude.
        // Transform the ray through the actual mesh rotation, without flattening it again.
        camera.position.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - lat), THREE.MathUtils.degToRad(90 + lon));
        const distance = wide ? 3.4 / viewportFit(camera.aspect) : minor.id === 'ceres' ? 1.5 : 1.65;
        surface.localToWorld(camera.position).setLength(distance);
      } else aimEuropa(1.5, lat, lon);
      framing = undefined;
      controls.update();
      viewport.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (!terrainObject || !terrainBody || !controls) return;
    const point = terrainObject.localToWorld(terrainLocation(terrainBody, lat, lon));
    framing = undefined;
    const portrait = viewportFit(camera.aspect);
    controls.target.set(0, 0, 0);
    camera.position.copy(point).setLength(2.86 / portrait);
    focusYaw = Math.atan2(point.x, point.z) - THREE.MathUtils.degToRad(15);
    if (restoreMars) viewport.scrollIntoView({ block: 'nearest' });
    phase.value = '67';
    controls.update();
    syncSun();
  }

  function cameraActive() {
    return dialog.open && mode === 'inspect' && !viewError && !observation.isArchive()
      && viewport.dataset.texture !== 'fallback';
  }

  function cameraKey(event: KeyboardEvent) {
    if (!controls || !renderer || !cameraActive() || renderer.getContext().isContextLost()
      || event.target !== renderer.domElement || document.activeElement !== event.target
      || event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey
      || (event.shiftKey && event.key !== '+')) return;
    const step = THREE.MathUtils.degToRad(5);
    switch (event.key) {
      case 'ArrowLeft': controls.rotateLeft(step); break;
      case 'ArrowRight': controls.rotateLeft(-step); break;
      case 'ArrowUp': controls.rotateUp(step); break;
      case 'ArrowDown': controls.rotateUp(-step); break;
      case '+': zoomBy(.80); break;
      case '-': zoomBy(1.25); break;
      case 'Home': home(); break;
      default: return;
    }
    event.preventDefault();
  }

  function onContextChange(event: Event) {
    // Closing deliberately loses the old canvas, possibly after a new one opens.
    if (!dialog.open || event.target !== renderer?.domElement) return;
    paintText();
    // Three has rebuilt its resources, but this viewer only draws on demand.
    if (event.type === 'webglcontextrestored') render();
  }

  function ensureRenderer() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.debug.checkShaderErrors = Boolean(import.meta.env?.DEV);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.domElement.setAttribute('role', 'application');
    renderer.domElement.addEventListener('keydown', cameraKey);
    renderer.domElement.addEventListener('webglcontextlost', onContextChange);
    renderer.domElement.addEventListener('webglcontextrestored', onContextChange);
    // OrbitControls owns the drag. Chromium can otherwise suppress the
    // next button click after a quick swipe, even with touch-action: none.
    renderer.domElement.addEventListener('touchmove', event => {
      if (cameraActive() && event.cancelable) event.preventDefault();
    }, { passive: false });
    viewport.prepend(renderer.domElement);
    drawSky ??= makeSolarSky(sky);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    controls.enablePan = false;
    controls.rotateSpeed = .65;
    controls.zoomSpeed = .82;
    controls.addEventListener('change', onCameraChange);
    renderer.domElement.addEventListener('pointerdown', (event) => {
      if (event.isPrimary) pointer = { x: event.clientX, y: event.clientY };
    });
    renderer.domElement.addEventListener('pointerup', (event) => {
      if (!event.isPrimary || !pointer || mode !== 'orbit' || !renderer) return;
      const moved = Math.hypot(pointer.x - event.clientX, pointer.y - event.clientY);
      pointer = null;
      if (moved > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      let closest: Overview | null = null;
      let threshold = 23;
      for (const body of bodies) {
        const { mesh } = bodyNodes.get(body.id)!;
        if (!mesh.visible) continue;
        const point = mesh.position.clone().project(camera);
        const x = rect.left + (point.x + 1) / 2 * rect.width;
        const y = rect.top + (1 - point.y) / 2 * rect.height;
        const d = Math.hypot(event.clientX - x, event.clientY - y);
        if (point.z > -1 && point.z < 1 && d < threshold) {
          closest = body;
          threshold = d;
        }
      }
      if (closest) choose(closest);
    });
    resize();
  }

  function readTexture(url: string, linear = false) {
    const key = `${url}:${linear}`;
    let promise = textures.get(key);
    if (!promise) {
      promise = loader.loadAsync(url).then((map) => {
        map.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
        map.anisotropy = Math.min(renderer?.capabilities.getMaxAnisotropy() || 1, 8);
        return map;
      }).catch((error) => { textures.delete(key); throw error; });
      textures.set(key, promise);
    }
    return promise;
  }

  function clearDetail() {
    restoreMars?.();
    mola.onclick = null;
    mapLoad = 'idle';
    retryFailed = null;
    retrying = legacyRings = false;
    get('ring-credit').hidden = true;
    preview?.dispose();
    preview = null;
    terrainObject = null;
    terrainBody = null;
    viewport.dataset.terrain = 'none';
    if (!detail) return;
    detailGroup.remove(detail);
    detail.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of mats) material.dispose();
      }
    });
    detail = null;
  }

  function showDetail() {
    const token = ++loadToken;
    clearDetail();
    // Ceres uses its map sphere. Average Vesta's two equatorial radii (JPL SBDB).
    const body = moon ? moon.body
      : minor?.id === 'ceres' ? { ...minor, radius: 470, polar: 470, tilt: 0 }
      : minor?.id === 'vesta' ? { ...minor, radius: 280.93, polar: 226.33, tilt: 0 }
      : minor?.id === 'pluto' ? minor : selected;
    const mosaic = 'diameter' in body;
    const terrain = mosaic ? undefined : SOLAR_TERRAIN[body.id];
    const base = new THREE.Group();
    // Obliquity is used for presentation; the texture is not phased to a
    // live subsolar longitude and the viewer is free to change camera angle.
    base.rotation.z = THREE.MathUtils.degToRad(body.tilt % 180);
    // The spacecraft mosaics already contain lighting and shadows.
    const material = mosaic ? new THREE.MeshBasicMaterial({ color: 0x555555, toneMapped: false })
      : body.id === 'sun'
        ? makeSolarPhotosphere(null)
        : new THREE.MeshStandardMaterial({ color: body.color, roughness: .94, metalness: 0 });
    const object = new THREE.Mesh(makeSolarBodyGeometry(body, terrain ? 256 : 128), material);
    if (body.id === 'ceres' || body.id === 'vesta') object.name = body.id;
    if (body.id === 'vesta') object.rotation.y = THREE.MathUtils.degToRad(-55.5); // Face Marcia.
    if (body.id === 'ceres') object.rotation.y = Math.PI / 4; // Face Occator on reset.
    // Put Jupiter's Great Red Spot on the lit side of the initial view.
    if (body.id === 'jupiter') object.rotation.y = -.66;
    if (body.id === 'mars') object.rotation.y = .34;
    if (body.id === 'mercury') object.rotation.y = 2.15;
    const limb = buildSolarLimb(body.id, sunDirection);
    limb.scale.y = body.polar / body.radius;
    base.add(object, limb);
    const isCurrent = () => loadToken === token && dialog.open && mode === 'inspect';
    if (body.id === 'mars') {
      mola.onclick = async () => {
        if (!isCurrent() || mola.hidden || mapLoad === 'loading') return;
        if (restoreMars) restoreMars();
        else {
          mapLoad = 'loading';
          paintText();
          try {
            const map = await readTexture('/textures/solar/mars-mola.png');
            if (!isCurrent()) return;
            map.wrapS = THREE.RepeatWrapping;
            const elevation = new THREE.MeshBasicMaterial({ map, toneMapped: false });
            const uv = object.geometry.attributes.uv;
            const photoUV = uv.array.slice();
            setPlanetocentricUV(object.geometry);
            object.material = elevation;
            limb.visible = false;
            restoreMars = () => {
              uv.array.set(photoUV);
              uv.needsUpdate = true;
              object.material = material;
              limb.visible = true;
              elevation.dispose();
              restoreMars = undefined;
            };
            mapLoad = 'idle';
          } catch {
            if (!isCurrent()) return;
            mapLoad = 'failed';
          }
        }
        paintText();
        render();
      };
    }
    const ring = {
      sun: localSun, inner: SATURN_RING_INNER_KM / body.radius, outer: SATURN_RING_OUTER_KM / body.radius,
      polar: body.polar / body.radius,
    };
    const rings = body.id === 'saturn'
      ? new THREE.Mesh(makeSaturnRingGeometry(body.radius), makeSaturnRingMaterial(null, ring))
      : null;
    if (rings) base.add(rings);
    detailGroup.add(base);
    detail = base;
    viewport.dataset.texture = 'loading';
    syncSun();
    const setSurfaceMap = (map: THREE.Texture) => {
      material.map = map;
      material.color.setHex(0xffffff);
      material.needsUpdate = true;
      render();
    };
    type Layer = () => Promise<void>;
    const layers: Layer[] = [
      () => readTexture(planetTexture(body.id)).then((map) => {
        if (!isCurrent()) return;
        if (mosaic) map.wrapS = THREE.RepeatWrapping;
        if (body.id === 'mercury') {
          // The older imagery starts at 0°E. Match the DEM's -180° seam.
          map.wrapS = THREE.RepeatWrapping;
          map.offset.x = .5;
          map.needsUpdate = true;
        }
        if (preview) {
          preview.dispose();
          preview = null;
          viewport.dataset.texture = 'loading';
          paintText();
        }
        setSurfaceMap(map);
      }),
    ];
    if (body.id === 'earth') {
      // Both day maps use the same equirectangular UVs. Share the globe's
      // image while keeping the atlas material's sRGB interpretation.
      void hooks.dayPreview?.then((image) => {
        if (!image || !isCurrent() || material.map) return;
        preview = new THREE.Texture(image);
        preview.colorSpace = THREE.SRGBColorSpace;
        preview.needsUpdate = true;
        setSurfaceMap(preview);
        viewport.dataset.texture = viewport.dataset.texture === 'fallback' ? 'preview-only' : 'preview';
        paintText();
      });
    }
    if (rings && material instanceof THREE.MeshStandardMaterial) {
      const applyRings = (map: THREE.Texture, measured: boolean) => {
        if (!isCurrent()) return;
        legacyRings = !measured;
        get('ring-credit').hidden = !measured;
        if (!rings.material.map) addSaturnRingShadow(material, rings.material, ring);
        rings.material.map = map;
        rings.material.opacity = 1;
        rings.material.color.setHex(0xffffff);
        rings.material.needsUpdate = true;
        render();
      };
      layers.push(async () => {
        const map = await readTexture('/textures/solar/saturn-pps.png').catch(async error => {
          if (isCurrent() && !rings.material.map) {
            applyRings(await readTexture('/textures/solar/saturn-rings.webp'), false);
          }
          // Even a working legacy strip leaves the measured profile retryable.
          throw error;
        });
        applyRings(map, true);
      });
    }
    if (!mosaic && terrain && material instanceof THREE.MeshStandardMaterial) {
      viewport.dataset.terrain = 'loading';
      layers.push(() => Promise.all([
        readTexture(`/textures/solar/${body.id}-elevation.webp`, true),
        readTexture(`/textures/solar/${body.id}-slopes.webp`, true),
      ]).then(([height, slope]) => {
        if (!isCurrent()) return;
        applyPlanetTerrain(material, height, slope);
        setTerrainFactor(material, terrain, body.radius, terrainFactor);
        terrainObject = object;
        terrainBody = body;
        viewport.dataset.terrain = 'ready';
        render();
      }).catch((err) => {
        if (isCurrent()) viewport.dataset.terrain = 'unavailable';
        throw err;
      }));
    }
    if (body.id === 'earth' && material instanceof THREE.MeshStandardMaterial) {
      const earthTex = (url: string, linear: boolean, set: (map: THREE.Texture) => void): Layer => () =>
        readTexture(url, linear).then((map) => {
          if (isCurrent()) { set(map); render(); }
        });
      layers.push(earthTex('/textures/earth-normal.jpg', true, (map) => {
        material.normalMap = map;
        material.normalScale.set(.34, .34);
        material.needsUpdate = true;
      }), earthTex('/textures/earth-roughness.jpg', true, (map) => {
        material.roughness = .92;
        material.roughnessMap = map;
        material.needsUpdate = true;
      }), earthTex('/textures/earth-night-preview.webp', false, (map) => {
        addEarthNight(material, map, localSun);
      }), earthTex('/textures/solar/earth-clouds.webp', true, (map) => {
        const clouds = new THREE.Mesh(makeSolarBodyGeometry(body), makeEarthClouds(map, sunDirection));
        clouds.scale.setScalar(1.008);
        clouds.renderOrder = 1;
        base.add(clouds);
      }));
    }
    // Retry only failed layers on this same model. readTexture also retains
    // the successful half of a terrain pair and shares in-flight requests.
    async function load(batch: Layer[]) {
      const results = await Promise.allSettled(batch.map(layer => layer()));
      if (!isCurrent()) return;
      const failed = batch.filter((_, i) => results[i].status === 'rejected');
      retryFailed = failed.length ? () => void load(failed) : null;
      retrying = false;
      viewport.dataset.texture = preview ? 'preview-only' : !material.map ? 'fallback'
        : failed.length ? 'partial' : 'ready';
      const restoreFocus = !failed.length && document.activeElement === retry;
      paintText();
      if (restoreFocus) renderer?.domElement.focus();
    }
    void load(layers);
  }

  const charon = get<HTMLDetailsElement>('charon');
  // Face-on orbital plane, 200 km per SVG unit. Only the dots are enlarged.
  for (const [id, km] of [['pluto', -plutoOrbitKm], ['charon', charonOrbitKm]] as const) {
    const x = km / 200;
    get(id + '-track').setAttribute('r', String(Math.abs(x)));
    get(id + '-dot').setAttribute('cx', String(x));
    get('charon-line').setAttribute(id === 'pluto' ? 'x1' : 'x2', String(x));
  }
  function updateCharon(utc: number) {
    if (!charon.open || charon.hidden || !dialog.open) return;
    const pair = plutoCharon(utc);
    get('charon-panel').hidden = !pair;
    get('charon-range').textContent = pair ? '2026 UTC · JPL Horizons · ' + t('圆轨道拟合', 'Circular fit')
      : t('仅适用于 2026 年 UTC。请调整日期。', 'Available only in 2026 UTC. Choose a date in that year.');
    if (!pair) return;
    get('charon-pair').setAttribute('transform', `rotate(${-pair.angle})`);
    get('charon-km').textContent = `≈ ${number(pair.separation, 0)} km`;
    get('charon-angle').textContent = t('冥卫一方位 ', 'Charon angle ') + Math.round(pair.angle) % 360 + '°';
  }
  charon.addEventListener('toggle', () => {
    if (!charon.open || !dialog.open) return;
    updateCharon(hooks.time());
    charon.scrollIntoView({ block: 'start' });
  });

  const europa = get<HTMLDetailsElement>('europa');
  const surface = get<HTMLButtonElement>('europa-surface');
  const moonButtons = [IO, EUROPA, GANYMEDE, CALLISTO].map(body => ({
    body, button: get<HTMLButtonElement>(body === EUROPA ? 'europa-direct' : body.id + '-surface'),
  }));
  const charonSurface = get<HTMLButtonElement>('charon-surface');
  const mirandaSurface = get<HTMLButtonElement>('miranda-surface');
  const tritonSurface = get<HTMLButtonElement>('triton-surface');
  const moonBack = get<HTMLButtonElement>('jupiter-back');
  function moonParent(body: Moon) {
    return body === CHARON ? 'pluto' : body === TRITON ? 'neptune' : body === MIRANDA ? 'uranus' : 'jupiter';
  }
  const moonPaths = [...moonButtons, { body: MIRANDA, button: mirandaSurface },
    { body: TRITON, button: tritonSurface }, { body: CHARON, button: charonSurface }].map(({ body, button }) => {
    const parent = bodies.find(b => b.id === moonParent(body))!;
    const result = document.createElement('button');
    result.type = 'button';
    result.className = 'ghost';
    result.style.minHeight = '44px';
    result.setAttribute('aria-controls', button.id);
    result.addEventListener('click', () => {
      if (moon || (minor ?? selected) !== parent) choose(parent);
      if (body === CHARON) charon.open = true;
      button.focus();
      button.scrollIntoView({ block: 'center' });
    });
    return { body, parent, result };
  });
  get('filter').after(...moonPaths.map(path => path.result));

  function exploreMoon(body: Moon, opener: HTMLButtonElement) {
    if (viewError || moon || (minor ?? selected).id !== moonParent(body)) return;
    clearLink();
    setMode('inspect', { body, from: mode, opener });
    // Center the grid so the guide below the canvas stays in reach on short phones.
    viewport.parentElement!.scrollIntoView({ block: 'center' });
    renderer?.domElement.focus({ preventScroll: true });
  }
  mirandaSurface.addEventListener('click', () => exploreMoon(MIRANDA, mirandaSurface));
  tritonSurface.addEventListener('click', () => exploreMoon(TRITON, tritonSurface));
  charonSurface.addEventListener('click', () => exploreMoon(CHARON, charonSurface));
  surface.addEventListener('click', () => exploreMoon(EUROPA, surface));
  for (const { body, button } of moonButtons) button.addEventListener('click', () => exploreMoon(body, button));
  moonBack.addEventListener('click', () => {
    if (!moon) return;
    const { opener, from } = moon;
    setMode(from);
    const card = opener.closest('details');
    (card && !card.open ? card.querySelector('summary')! : opener).focus();
  });
  let pathDay = NaN;
  function updateEuropa(utc: number) {
    if (!europa.open || europa.hidden || !dialog.open) return;
    const p = europaPosition(utc);
    get('europa-panel').hidden = !p;
    get('europa-range').textContent = (p ? '' : t('超出范围，位置不可用。', 'Position unavailable outside '))
      + '2020–2035 UTC · Astronomy Engine';
    if (!p) return;
    const today = Math.floor(utc / SOLAR_DAY_MS);
    if (pathDay !== today) {
      get('europa-path').setAttribute('points', europaPath(utc));
      pathDay = today;
    }
    const [x, y] = projectEuropa(p);
    get('europa-marker').setAttribute('transform', `translate(${x} ${y})`);
    get('europa-ray').setAttribute('x2', String(x));
    get('europa-ray').setAttribute('y2', String(y));
    const km = (n: number) => number(Math.round(n / 100) * 100 || 0, 0);
    get('europa-km').textContent = `≈ ${km(Math.hypot(p.x, p.y, p.z))} km`;
    get('europa-x').textContent = `X ${km(p.x)}`;
    get('europa-y').textContent = `Y ${km(p.y)}`;
    get('europa-z').textContent = `Z ${km(p.z)}`;
  }
  europa.addEventListener('toggle', () => {
    if (!europa.open || !dialog.open) return;
    updateEuropa(hooks.time());
    europa.scrollIntoView({ block: 'start' });
  });

  let cometScale: SolarScale | undefined;
  function mapPath(line: THREE.Line, arc: SolarVec[]) {
    line.geometry.dispose();
    line.geometry = new THREE.BufferGeometry().setFromPoints(arc.map(v => vector(mapSolarPosition(v, scale))));
  }

  function mapOrbits() {
    grains.geometry.setFromPoints(samples.map(p => vector(mapSolarPosition(p, scale))));
    grains.geometry.computeBoundingSphere();
    for (const b of bodies) {
      const node = bodyNodes.get(b.id)!;
      const p = positions.get(b.id);
      if (p) node.mesh.position.copy(vector(mapSolarPosition(p, scale)));
      const arc = paths.get(b.id);
      if (arc && node.line) mapPath(node.line, arc);
    }
  }

  function monthSpan() {
    return scale === 'compact'
      ? t('易读轨道：径向距离压缩，行星图标放大。', 'Orbit guide: radial distances compressed; body markers enlarged.')
      : t('距离比例：位置间隔以 AU 线性显示；行星标记仍放大。', 'Distance view: spacing is linear in AU; body markers remain enlarged.');
  }

  function number(value: number, digits: number) {
    return new Intl.NumberFormat(t('zh-CN', 'en'), { maximumFractionDigits: digits }).format(value);
  }

  function compareDiameter() {
    compare.hidden = !!minor || !!moon || selected.id === 'earth';
    if (compare.hidden) {
      compare.open = false;
      return;
    }
    get('compare-title').textContent = t('与地球比较直径', 'Diameter vs Earth');
    get('compare-scale').textContent = t('赤道直径等比绘制，比例随天体组合调整。',
      'Equatorial diameters share a scale that fits each pair.');
    get('compare-body').textContent = label(selected);
    get('compare-earth').textContent = label(earth);
    get('ratio').textContent = '≈ ' + number(selected.radius / earth.radius, 2) + '×';
    // Same units per km for both discs, even for Earth beside the Sun.
    const scale = 38 / Math.max(selected.radius, earth.radius);
    for (const [id, body] of [['body', selected], ['earth', earth]] as const) {
      const disc = get(id + '-disc');
      disc.setAttribute('r', String(body.radius * scale));
      disc.setAttribute('fill', '#' + body.color.toString(16).padStart(6, '0'));
    }
  }

  function paintText() {
    const current = minor ?? selected;
    const subject = moon?.body ?? current;
    const mosaic = !!moon || current.id === 'ceres' || current.id === 'vesta' || current.id === 'pluto';
    // The local archive images need neither a renderer nor a ready globe texture.
    const hasDetail = current.id === 'ceres' || current.id === 'vesta' || current.id === 'mercury'
      || current.id === 'venus' || current.id === 'mars';
    const lost = !!renderer?.getContext().isContextLost();
    const noModel = viewError || lost;
    // Recovery must not close a 2D image opened from the interrupted overview.
    const active = current.id === 'sun' && mode === 'inspect' ? 'sun'
      : hasDetail && (mode === 'inspect' || noModel || observation.isArchive()) && current.id;
    if (!active && mode === 'orbit' && document.activeElement?.getAttribute('aria-controls') === 'solar-observation') {
      orbitButton.focus();
    }
    observation.sync(active, hooks.language(), noModel);
    const archive = observation.frame();
    viewport.hidden = viewError && hasDetail && !archive;
    const ushas = archive?.id === 'ushas';
    const hollows = archive?.id === 'hollows';
    const hirise = archive?.id === 'hirise' || archive?.id === 'ejecta';
    const occator = archive?.id === 'occator' || archive?.id === 'facula';
    const dawnImage = occator || archive?.id === 'octavia';
    const sunReplay = observation.isReplay();
    const canvas = renderer?.domElement;
    const interrupted = !archive && lost;
    get('context').textContent = interrupted
      ? t('三维视图中断。如未恢复，请关闭并重新打开太阳系。', '3D view interrupted. If it does not recover, close and reopen Solar system.')
      : '';
    if (canvas && cameraActive()) {
      canvas.removeAttribute('aria-hidden');
      canvas.tabIndex = interrupted ? -1 : 0;
      canvas.setAttribute('aria-label', t(`${subject.zh}三维近景`, `${subject.en} 3D close-up`));
      get('camera-keys').textContent = t('方向键旋转 · + / − 缩放 · Home 重置视角',
        'Arrow keys rotate · + / − zoom · Home resets the view');
    } else if (canvas) {
      if (document.activeElement === canvas) (mode === 'orbit' ? orbitButton : inspectButton).focus();
      canvas.removeAttribute('tabindex');
      canvas.setAttribute('aria-hidden', 'true');
    }
    open.textContent = t('太阳系', 'Solar system');
    get('title').textContent = t('太阳系', 'Solar system');
    get('subtitle').textContent = t('太阳、八大行星与小天体 · 同一模拟时钟', 'Sun, eight planets and smaller worlds · one clock');
    query.placeholder = t('按名称筛选天体', 'Filter by name');
    query.setAttribute('aria-label', query.placeholder);
    clear.textContent = t('清除', 'Clear');
    belt.hidden = mode !== 'orbit';
    grains.visible = dust.checked && paths.size > 0;
    labelLayer.hidden = viewError || mode !== 'orbit';
    belt.setAttribute('aria-label', t('小行星带', 'Asteroid belt'));
    get('belt-label').textContent = t('小行星带', 'Main belt');
    dust.parentElement!.hidden = viewError;
    inspectButton.disabled = !!minor && (!mosaic || viewError);
    close.setAttribute('aria-label', t('关闭太阳系', 'Close solar system'));
    orbitButton.textContent = t('轨道总览', 'Orbit overview');
    inspectButton.textContent = t(mosaic ? subject.zh + '近景' : '行星近景', 'Close-up');
    orbitButton.setAttribute('aria-pressed', String(mode === 'orbit'));
    inspectButton.setAttribute('aria-pressed', String(mode === 'inspect'));
    get('top-view').textContent = t('俯视', 'Top view');
    get('reset-view').textContent = t('重置视角', 'Reset view');
    get('stars-label').textContent = t('星空（示意）', 'Illustrative stars');
    starsControl.hidden = !drawSky || viewError || !!archive;
    if (starsControl.hidden) sky.hidden = true;
    const model = mode === 'inspect' && !archive && !viewError;
    const mapReady = model && viewport.dataset.texture === 'ready';
    const tritonReady = mapReady && subject.id === 'triton';
    const mirandaReady = mapReady && subject.id === 'miranda';
    const coverage = tritonReady ? t('蓝灰色表示无影像', 'Blue-gray means no image')
      : mirandaReady ? t('蓝灰色：影像缺口或遮罩区', 'Blue-gray: image gaps or masked areas')
      : mapReady && subject.id === 'ganymede'
        ? t('极区黑块为影像缺口', 'Polar image gaps: black patches')
      : mapReady && (subject.id === 'callisto' || subject.id === 'europa')
        ? t('极区平滑灰斑为影像缺口', 'Polar image gaps: flat gray patches')
      : mapReady && (subject.id === 'pluto' || subject.id === 'charon')
        ? t('蓝灰色：拼图无可用影像', 'Blue-gray: no usable imagery in this mosaic') : '';
    canvas?.setAttribute('aria-describedby', coverage ? 'solar-camera-keys solar-caption' : 'solar-camera-keys');
    get('focus-name').textContent = label(subject);
    syncFocusView();
    copy.hidden = !model || mosaic; // View links only support SOLAR_BODIES.
    get('ceres-credit').hidden = !model || current.id !== 'ceres';
    get('europa-credit').hidden = subject.id !== 'europa';
    get('io-credit').hidden = subject.id !== 'io';
    get('callisto-credit').hidden = subject.id !== 'callisto';
    get('ganymede-credit').hidden = subject.id !== 'ganymede';
    get('miranda-credit').hidden = subject.id !== 'miranda';
    get('triton-credit').hidden = subject.id !== 'triton';
    get('charon-credit').hidden = subject.id !== 'charon';
    imageCopy.hidden = !moon || !mapReady || !!interrupted;
    imageCopy.textContent = t('复制影像来源', 'Copy image credit');
    imageText.setAttribute('aria-label', t('影像来源', 'Image credit'));
    get('pluto-credit').hidden = !model || subject.id !== 'pluto';
    get('vesta-credit').hidden = !model || current.id !== 'vesta';
    copy.textContent = localLink
      ? t('复制链接（仅限本机）', 'Copy link (this device only)') : t('复制视图链接', 'Copy view link');
    link.setAttribute('aria-label', localLink
      ? t('仅限本机的视图链接', 'View link for this device only') : t('视图链接', 'View link'));
    get('export').hidden = !model;
    retry.hidden = get('recovery').hidden = !model || !retryFailed;
    retry.setAttribute('aria-disabled', String(retrying));
    retry.textContent = retrying ? t('正在重试…', 'Retrying…') : t('重试加载细节', 'Retry details');
    get('issue').textContent = retry.hidden ? '' : legacyRings
      ? t('实测环剖面未加载，正显示旧版环图。', 'Measured profile unavailable. Showing legacy rings.')
      : preview ? t('仅显示地球预览。', 'Earth preview only.')
      : t('部分贴图未加载。', 'Some textures are unavailable.');
    get('transparent-label').textContent = t('透明背景', 'Transparent background');
    png.disabled = interrupted || viewport.dataset.texture === 'loading' || (mosaic && viewport.dataset.texture !== 'ready');
    png.textContent = t('保存 PNG', 'Save PNG');
    if (!model || (moon && interrupted)) clearLink();
    get('phase-label').textContent = t('光照角度', 'Lighting angle');
    const elevation = !!restoreMars && !hirise;
    mola.hidden = !model || subject.id !== 'mars' || viewport.dataset.texture !== 'ready';
    mola.setAttribute('aria-disabled', String(mapLoad === 'loading'));
    mola.textContent = elevation ? t('返回表面影像', 'Surface image')
      : mapLoad === 'loading' ? t('加载高程图…', 'Loading elevation…')
      : mapLoad === 'failed' ? t('重试高程图', 'Retry elevation')
      : t('MOLA 高程图', 'MOLA elevation');
    get('mola-key').hidden = !elevation;
    get('mode-note').hidden = elevation;
    get('datum').textContent = t('MOLA · 相对水准面 km', 'MOLA · km from areoid');
    get('phase-field').hidden = !model || mosaic || current.id === 'sun' || elevation;
    const terrain = minor ? undefined : SOLAR_TERRAIN[selected.id];
    const terrainVisible = model && !!terrain;
    get('terrain-field').hidden = !terrainVisible || elevation;
    terrainControl.disabled = viewport.dataset.terrain !== 'ready';
    get('terrain-label').textContent = t('地形起伏', 'Terrain relief');
    terrainControl.options[0].text = t('关闭地形', 'Terrain off');
    terrainControl.options[1].text = t('实际高程（1×）', 'Actual height (1×)');
    terrainControl.options[2].text = t('增强起伏（4×）', 'Enhanced relief (4×)');
    get('terrain-source').textContent = viewport.dataset.terrain === 'unavailable'
      ? t('地形未加载', 'Terrain unavailable')
      : viewport.dataset.terrain === 'loading'
        ? t('正在加载实测高程…', 'Loading measured elevations…')
        : terrain?.source ?? '';
    const crater = model && viewport.dataset.texture === 'ready'
      && (subject.id === 'europa' || subject.id === 'ceres' || subject.id === 'vesta') ? subject.id : null;
    const guide = crater ?? (terrainVisible && viewport.dataset.terrain === 'ready'
      && (selected.id === 'mars' || selected.id === 'mercury') ? selected.id : null);
    if (guide) {
      if (paintedLandmarks !== guide || landmarks.dataset.lang !== hooks.language()) {
        landmarks.classList.toggle('craters', !!crater);
        landmarks.setAttribute('aria-label', crater
          ? t('居中查看撞击坑', 'Center a crater') : t('定位地标', 'Center a landmark'));
        const buttons = LANDMARKS[guide].map(([lat, lon, zh, en, wide]) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'ghost';
          button.textContent = t(zh, en);
          button.addEventListener('click', () => focusLandmark(lat, lon, wide));
          return button;
        });
        landmarks.replaceChildren(...buttons);
        landmarks.dataset.lang = hooks.language();
        paintedLandmarks = guide;
      }
      landmarks.hidden = false;
    } else landmarks.hidden = true;
    get('zoom').hidden = interrupted || (!model && !archive);
    get('zoom-in').setAttribute('aria-label', t('放大近景', 'Zoom in'));
    get('zoom-out').setAttribute('aria-label', t('缩小近景', 'Zoom out'));
    get('now').textContent = t('回到现在', 'Back to now');
    jump.textContent = t('跳转到 UTC', 'Jump to UTC');
    get('date-label').textContent = t('UTC 日期', 'UTC date');
    get('clock-label').textContent = t('UTC 时间', 'UTC time');
    get('apply').textContent = t('应用', 'Apply');
    get('cancel').textContent = t('取消', 'Cancel');
    get('now').setAttribute('aria-label', get('now').textContent!);
    get('day-back').setAttribute('aria-label', t('后退一天', 'Back one day'));
    get('day-forward').setAttribute('aria-label', t('前进一天', 'Forward one day'));
    get('month-back').setAttribute('aria-label', t('后退三十天', 'Back 30 days'));
    get('month-forward').setAttribute('aria-label', t('前进三十天', 'Forward 30 days'));
    get<HTMLButtonElement>('top-view').hidden = mode !== 'orbit';
    get('scale-label').hidden = mode !== 'orbit';
    scaleControl.disabled = mode !== 'orbit';
    scaleControl.options[0].text = t('易读距离', 'Easy-to-read spacing');
    scaleControl.options[1].text = t('线性距离（AU）', 'Linear distance (AU)');
    scaleControl.setAttribute('aria-label', t('轨道比例', 'Orbit scale'));
    charon.hidden = current.id !== 'pluto';
    if (charon.hidden) charon.open = false;
    else {
      charonSurface.hidden = viewError || !!moon;
      charonSurface.textContent = t('查看卡戎（冥卫一）近景', 'Explore Charon’s surface');
      get('charon-title').textContent = t('冥王星与冥卫一 · 共同质心', 'Pluto–Charon barycenter');
      get('charon-primary').textContent = label(current);
      get('charon-center').textContent = t('质心', 'Barycenter');
      get('charon-moon').textContent = t('冥卫一', 'Charon');
      get('charon-distance').textContent = t('三维球心间距（圆轨道近似值固定）', '3D center separation · constant in this model');
      get('charon-plane').textContent = t('轨道面俯视示意，距离等比例，圆点放大。1 月 1 日 00:00 UTC 冥卫一在右侧，逆时针约 6.387 天一周。',
        'Face-on schematic. Distances to scale, dots enlarged. Charon starts at right (0°) on Jan 1 at 00:00 UTC and circles counterclockwise in about 6.387 days.');
      updateCharon(hooks.time());
    }
    surface.hidden = viewError || !!moon;
    surface.textContent = t('查看木卫二表面', 'Explore Europa’s surface');
    get('moons').hidden = viewError || subject.id !== 'jupiter';
    get('moons-title').textContent = t('卫星近景', 'Moon close-ups');
    for (const { body, button } of moonButtons) {
      button.textContent = label(body);
      button.setAttribute('aria-label', t(body.zh + '近景', body.en + ' close-up'));
    }
    mirandaSurface.hidden = viewError || subject.id !== 'uranus';
    mirandaSurface.textContent = t('天卫五（米兰达）近景', 'Miranda close-up');
    tritonSurface.hidden = viewError || subject.id !== 'neptune';
    tritonSurface.textContent = t('海卫一近景', 'Triton close-up');
    moonBack.hidden = !moon;
    moonBack.textContent = t('返回' + current.zh, 'Back to ' + current.en);
    europa.hidden = current.id !== 'jupiter' || (!!moon && moon.body !== EUROPA);
    if (current.id !== 'jupiter') europa.open = false;
    else if (!europa.hidden) {
      get('europa-title').textContent = t('木卫二 · 绕木星轨道', 'Europa’s orbit around Jupiter');
      get('europa-planet').textContent = label(current);
      get('europa-moon').textContent = t('木卫二', 'Europa');
      get('europa-distance').textContent = t('距木星中心（三维）', '3D distance from Jupiter’s center');
      get('europa-plane').textContent = t('以木星为原点（km）。XY 线性投影到 J2000 地球赤道面。轨迹为采样值，标记已放大。',
        'Jupiter-centered XYZ (km). Linear XY projection onto Earth’s J2000 equatorial plane. Sampled path, enlarged markers.');
      get('europa-facts').textContent = t('直径约 3,100 km · 周期约 3.5 天', 'Diameter ≈ 3,100 km · Period ≈ 3.5 days');
      updateEuropa(hooks.time());
    }
    earthMoon.hidden = current.id !== 'earth';
    earthMoon.textContent = t('打开地月系统', 'Open Earth–Moon');
    get('selected').textContent = label(subject);
    get('metrics').hidden = !!moon || dawnImage || hirise || hollows || ushas;
    if (hirise || hollows || ushas) compare.hidden = true;
    else compareDiameter();
    get('selected').classList.toggle('solar-comet', current === COMET);
    const entry = positions.get(current.id);
    const epoch = get('epoch');
    epoch.hidden = !minor || !!moon || dawnImage;
    if (current === COMET) {
      epoch.textContent = 'NASA/JPL Horizons · 2024–2030 UTC · '
        + t('日心 J2000 黄道', 'Heliocentric J2000 ecliptic')
        + (entry ? t(' · 插值 XYZ (AU) ', ' · Interpolated XYZ (AU) ') + [entry.x, -entry.z, entry.y].map(v => v.toFixed(3)).join(', ')
          : t(' · 超出范围，位置和轨迹不可用', ' · Outside range, position and path unavailable'));
    } else if (minor?.id === 'pluto') {
      epoch.textContent = t('日心 J2000 黄道 · 约 248 年的采样轨道', 'Heliocentric J2000 ecliptic · sampled ~248-year path')
        + ' · Astronomy Engine';
    } else if (minor) {
      const year = new Date(lastTime).getUTCFullYear();
      const outside = year < 2025 || year > 2027;
      epoch.textContent = (outside ? t('超期外推 · ', 'Extrapolated · ') : '')
        + t('日心 J2000 黄道 · 两体近似，适用于 2025–2027 年。', 'Heliocentric J2000 ecliptic · two-body estimate for 2025–27. ')
        + 'JPL SBDB · JD 2461200.5 TDB';
    }
    get('description').textContent = elevation
      ? t('NASA MGS / MOLA · 0.25° 网格。颜色表示相对火星水准面的高程，部分区域经插值。',
        'NASA MGS / MOLA · 0.25° grid. Colors show height relative to the Martian areoid. Some cells are interpolated.')
      : subject.id === 'io'
      ? t(`平均直径约 ${number(IO.diameter, 0)} km · 历史彩色影像拼图，非实时。`,
        `Mean diameter ≈ ${number(IO.diameter, 0)} km · Historical color mosaic, not live.`)
      : subject.id === 'triton'
      ? t('平均直径约 2,705 km · 旅行者 2 号增强色影像，非实时。', 'Mean diameter ≈ 2,705 km · Enhanced Voyager 2 colors, not live.')
      : subject.id === 'charon'
      ? t('平均直径约 1,212 km · 新视野号历史影像，非实时。', 'Mean diameter ≈ 1,212 km · New Horizons imagery, not live.')
        + (viewport.dataset.texture === 'ready' ? t('重置视角对准库布里克山。', ' Reset centers Kubrick Mons.') : '')
      : subject.id === 'ganymede' || subject.id === 'callisto' || subject.id === 'miranda'
      ? t(`平均直径约 ${number(subject.diameter, 0)} km · 历史灰度影像拼图，非实时。`,
        `Mean diameter ≈ ${number(subject.diameter, 0)} km · Historical grayscale mosaic, not live.`)
      : moon
      ? t('木星的卫星 · 直径约 3,100 km · 公转周期约 3.5 天', 'Moon of Jupiter · Diameter ≈ 3,100 km · Orbit ≈ 3.5 days')
      : archive ? t(archive.zhNote, archive.enNote)
      : mode === 'inspect' && current.id === 'sun'
        ? t('看到的是太阳发光的光球层。三维纹理用于示意，不代表任何一刻的黑子或耀斑。',
          'This shows the bright photosphere. The 3D texture is illustrative, not a record of sunspots or flares at a particular time.')
      : current === COMET ? t('木星族彗星。2014 年罗塞塔号抵达，菲莱号着陆。',
        'Jupiter-family comet. Rosetta arrived and Philae landed in 2014.')
        + (entry && !viewError ? t(' 粉线为 2024–2030 年插值轨迹。', ' Pink line shows the sampled 2024–2030 path.') : '')
      : minor ? (minor.id !== 'vesta' ? t('矮行星', 'Dwarf planet') : t('小行星', 'Asteroid'))
        + (model && current.id === 'pluto' && viewport.dataset.texture === 'ready'
          ? t(' · 重置视角可对准斯普特尼克平原', ' · Reset view centers Sputnik Planitia') : '')
        + ('i' in minor ? t(' · 倾角 ', ' · Inclination ') + number(minor.i, 2) + '°' : '')
      : t(selected.noteZh, selected.noteEn);
    get('observation-details').hidden = !archive;
    if (ushas) {
      get('observation-instrument').textContent = archive.instrument;
      get('observation-date').textContent = t('1996-02-01 发布 · 约 40 × 112 公里 · 北朝上',
        'Released 1996-02-01 · ≈40 × 112 km · North up');
      const credit = get<HTMLAnchorElement>('observation-credit');
      credit.href = archive.source;
      credit.textContent = 'NASA/JPL';
    } else if (hollows) {
      get('observation-instrument').textContent = archive.instrument;
      get('observation-date').textContent = t('2014-03-07 拍摄 · 2014-03-12 发布 · 完整影像 1020×1024 像素',
        'Captured 2014-03-07 · Released 2014-03-12 · Full frame 1020×1024 px');
      const credit = get<HTMLAnchorElement>('observation-credit');
      credit.href = archive.source;
      credit.textContent = 'NASA/Johns Hopkins University Applied Physics Laboratory/Carnegie Institution of Washington';
    } else if (hirise) {
      get('observation-instrument').textContent = archive.instrument;
      get('observation-date').textContent = t('2017-06-13 发布 · ', 'Released 2017-06-13 · ')
        + (archive.id === 'hirise' ? t('彩色裁切 1200×1200 像素', '1200×1200 px color crop')
          : t('较粗略的全景裁切 704×704 像素', '704×704 px coarser overview crop'));
      const credit = get<HTMLAnchorElement>('observation-credit');
      credit.href = archive.source;
      credit.textContent = 'NASA/JPL-Caltech/Univ. of Arizona';
    } else if (dawnImage) {
      const vesta = archive.id === 'octavia';
      get('observation-instrument').textContent = archive.instrument;
      get('observation-date').textContent = vesta
        ? t('2011-12-29 拍摄 · LAMO 原图约 19 米/像素 · 右图裁切 920×920 像素',
          'Captured 2011-12-29 · LAMO ≈19 m/source pixel · 920×920 px crop of right panel')
        : archive.id === 'facula'
        ? t('2018-07-16 发布 · 原图裁切 900×900 像素，未缩采样',
          'Released 2018-07-16 · 900×900 px crop at original sampling')
        : t('2018-07-16 发布 · 7500×8673 原图，中央裁切缩至 2048×2048',
          'Released 2018-07-16 · 7500×8673 original, center crop reduced to 2048×2048');
      const credit = get<HTMLAnchorElement>('observation-credit');
      credit.href = archive.source;
      credit.textContent = 'NASA/JPL-Caltech/UCLA/MPS/DLR/IDA' + (vesta ? '' : '/PSI');
    } else if (archive) {
      get('observation-instrument').textContent = archive.instrument;
      const date = sunReplay ? '2024-05-10 · 06:23–08:29 TAI'
        : archive.timestamp ? '2024-05-10 ' + archive.timestamp : '2024-05-10';
      get('observation-date').textContent = date + t(' · X3.9 耀斑档案', ' · X3.9 flare archive');
      const credit = get<HTMLAnchorElement>('observation-credit');
      credit.href = archive.source;
      credit.textContent = t('NASA/SDO · 原始观测与出处', 'NASA/SDO · observation and credit');
    }
    get('diameter-title').textContent = minor?.id === 'pluto' ? t('平均直径（约）', 'Approx. mean diameter')
      : minor ? t('有效直径', 'Effective diameter') : t('赤道直径', 'Equatorial diameter');
    get('distance-title').textContent = t('距太阳', 'Distance from Sun');
    get('period-title').textContent = current === COMET ? t('周期（2015 年）', 'Period (2015)') : t('公转周期', 'Orbital period');
    get('diameter').textContent = `${minor ? minor.diameter : number(selected.radius * 2, 0)} km`;
    get('distance').textContent = current.id === 'sun' || !entry ? '—' : `${number(distanceAU(entry), 3)} AU`;
    get('period').textContent = !current.days ? '—'
      : current.days > 366 ? t(`${number(current.days / 365.256, 2)} 年`, `${number(current.days / 365.256, 2)} yr`)
        : t(`${number(current.days, 2)} 天`, `${number(current.days, 2)} d`);
    get('mode-note').textContent = ushas ? 'SAR · 2D'
      : hollows ? 'MDIS · 2D · PIA18117'
      : hirise ? 'HiRISE · 2D · PIA21758'
      : archive?.id === 'octavia' ? 'Dawn · 2D · PIA15866'
      : occator ? 'Dawn · 2D · PIA21924' : sunReplay
      ? t('NASA/SDO 耀斑回放 · 加速', 'NASA/SDO flare replay · time-lapse')
      : archive
      ? t('NASA/SDO 档案 · 2024-05-10', 'NASA/SDO archive · 2024-05-10')
      : mode === 'inspect' && current.id === 'sun'
        ? t('光球三维示意 · 非实时', '3D photosphere · illustrative')
      : model && mosaic
        ? viewport.dataset.texture === 'ready'
          ? subject.id === 'miranda' ? t('旅行者 2 号 · 1986', 'Voyager 2 · 1986')
          : subject.id === 'triton' ? t('旅行者 2 号 · 1989', 'Voyager 2 · 1989')
          : moon && moon.body !== CHARON ? label(subject) + ' · USGS'
          : current.id === 'pluto' ? t('新视野号 · 2015', 'New Horizons · 2015') : 'Dawn FC2 · HAMO'
          : retrying || viewport.dataset.texture === 'loading' ? t('加载影像…', 'Loading map…') : t('影像不可用', 'Map unavailable')
      : mode === 'inspect' && viewport.dataset.texture === 'preview'
        ? t('预览 · 加载中…', 'Preview · Loading…')
      : mode === 'inspect' && viewport.dataset.texture === 'preview-only'
        ? t('仅预览 · 高清图不可用', 'Preview only')
      : mode === 'inspect' && current.id === 'earth' && viewport.dataset.texture === 'fallback'
        ? t('日间贴图不可用', 'Day map unavailable')
      : mode === 'inspect'
      ? t('近景 · 单独缩放', 'Close-up · independently framed')
      : current === COMET && !entry
        ? t('67P 仅限 2024–2030 UTC', '67P only in 2024–2030 UTC')
      : scale === 'distance'
        ? t('线性距离 · 天体标记放大', 'Linear distance · enlarged markers')
        : t('压缩距离 · 天体标记放大', 'Compressed distance · enlarged markers');
    // The caption is out of sight in Focus view. Keep the map key beside the credit.
    if (coverage) {
      coverageKey.replaceChildren(document.createElement('br'), coverage);
      get('mode-note').append(coverageKey);
    }
    get('caption').textContent = ushas
      ? t('亮度表示合成孔径雷达回波强弱，并非可见光颜色或地形高度。图中最小可辨物体约 120 米。',
        'Brightness shows synthetic aperture radar echoes, not visible light or elevation. The smallest visible objects are about 120 m across.')
      : hollows
      ? t('图幅宽约 8 公里，原图每像素 7.9 米。保留发布时的方向，缩放仅改变显示比例。',
        'About 8 km across at 7.9 m per source pixel. Original published orientation. Zoom changes display scale only.')
      : hirise
      ? t('原始采样 24.8 厘米/像素，投影网格 25 厘米/像素，约可分辨 49.6 厘米的物体。屏幕比例随缩放变化，三维模型不变。',
        'Source: 24.8 cm/pixel. Map grid: 25 cm/pixel. Objects ≈49.6 cm across are resolved. Display scale varies with zoom. The 3D model is unchanged.')
      : archive?.id === 'octavia'
      ? t('这是独立档案图。点击来源对比左图（HAMO，约 63 米/像素）和右图（LAMO，约 19 米/像素）。',
        'Separate archive image. Open the source to compare HAMO (left, ≈63 m/pixel) with LAMO (right, ≈19 m/pixel).')
      : occator
      ? t('曙光号拍摄细节时距表面最近约 34 公里。覆盖缺口显示约 385 公里高度拍摄的较粗影像。可缩放、拖动查看。',
        'Dawn imaged details from as low as 34 km. Gaps show coarser imagery taken from about 385 km altitude. Zoom and drag to explore.')
      : sunReplay
      ? t('历史观测加速回放。切换 304 Å / 171 Å 保留进度，档案时间不随模拟日期改变。',
        'Historical time-lapse. Switching 304 Å / 171 Å preserves the replay position; the simulation clock does not change the archive.')
      : archive
      ? t('这是朝向地球的一面，不是全表面贴图；切换模拟日期不会改变档案影像。',
        'Earth-facing disk only, not a global map. The simulation clock does not change the archive image.')
      : viewError && hasDetail
      ? t('此设备无法开启 WebGL，仍可查看二维档案图。', 'WebGL is unavailable. You can still open the 2D archive image.')
      : viewError
      ? t('此设备无法开启 WebGL。仍可切换天体、查看尺寸和轨道数据。', 'WebGL is unavailable. You can still switch bodies and read their measurements.')
      : mode === 'orbit'
        ? monthSpan() + (dust.checked ? t(' 小行星带散点为示意，谷神星与灶神星按轨道根数推算。',
          ' Belt dots are illustrative. Ceres and Vesta use orbital elements.') : '')
        : elevation
          ? t('高程以颜色表示，无光照或地形起伏。图例各段的高差不同。',
            'Color encodes elevation without lighting or relief. Height intervals vary along the scale.')
        : mirandaReady
          ? t('南半球影像，清晰度不一。蓝灰色为无数据区（含北半球和原图标注处）。贴图 2048×1024，光影固定，无地形起伏。',
            'Southern mosaic, variable detail. Blue-gray marks gaps including the north and masked map labels. Texture 2048×1024. Fixed lighting, no relief.')
        : tritonReady
          ? t('拼图未覆盖北极。蓝灰色表示影像缺口或已遮罩的近黑像素。原图采样 600 米/像素，各区清晰度不一。贴图 4096×2048，固定光影，无地形起伏。',
            'This mosaic excludes the north pole. Blue-gray marks gaps and masked near-black pixels. Source grid 600 m/pixel. Detail varies. Texture 4096×2048. Fixed lighting, no relief.')
        : subject.id === 'io' && viewport.dataset.texture === 'ready'
          ? t('保留拼图原色，各区清晰度不一。光影固定，无地形起伏。',
            'Original mosaic colors. Detail varies by region. Fixed lighting, no terrain relief.')
        : subject.id === 'callisto' && viewport.dataset.texture === 'ready'
          ? t('各区清晰度不一。极区平滑灰斑为原图缺口。光影固定，无地形起伏。',
            'Detail varies by region. Smooth polar patches mark gaps in the mosaic. Fixed lighting, no relief.')
        : subject.id === 'ganymede' && viewport.dataset.texture === 'ready'
          ? t('各区观测清晰度不一，极区黑块为影像缺口。光影固定，无地形起伏。',
            'Detail varies by region. Black polar patches mark gaps. Fixed lighting, no terrain relief.')
        : moon && moon.body !== CHARON && viewport.dataset.texture === 'ready'
          ? t('USGS 灰度影像拼图，清晰度因区域而异。极区平灰色为影像空缺。固定光影，无地形起伏。',
            'USGS grayscale mosaic. Detail varies by region. Flat gray near the poles marks gaps. Fixed lighting, no relief.')
        : current.id === 'pluto' && viewport.dataset.texture === 'ready'
          ? t('新视野号黑白拼图，清晰度因区域而异。蓝灰色表示缺少影像。光影固定，球面无地形起伏。',
            'New Horizons grayscale mosaic. Detail varies by region. Blue-gray marks missing coverage. Fixed lighting on a sphere without relief.')
        : current.id === 'vesta' && viewport.dataset.texture === 'ready'
          ? t('曙光号 2011–2012 年黑白拼图，投影在近似扁球上。光影固定，无地形起伏。近黑区域可能缺光或缺少观测。',
            'Dawn 2011–12 clear-filter mosaic on an oblate approximation. Fixed lighting, no relief. Near-black areas may be unlit or lack coverage.')
        : current.id === 'ceres' && viewport.dataset.texture === 'ready'
          ? t('曙光号 2015 年黑白拼图，投影在球面上。深灰平涂区缺少观测或光照。光影固定，无地形起伏。',
            'Dawn 2015 clear-filter mosaic on a sphere. Flat dark gray marks missing or unlit areas. Lighting is fixed. No elevation model.')
        : viewport.dataset.texture === 'preview-only'
          ? t('高清日间贴图未加载，当前显示较低分辨率的地球预览。', 'The full day map is unavailable. Showing a lower-resolution Earth preview.')
        : viewport.dataset.texture === 'fallback'
          ? t('贴图未加载，当前显示形状示意。', 'The texture did not load; the model shows the body shape.')
          : viewport.dataset.texture === 'partial'
            ? t('部分细节图层未加载。可旋转、缩放查看其余内容。', 'Some detail layers could not load. Rotate or zoom to inspect the available view.')
            : t('拖动旋转，双指或 + / − 缩放。近景各自取景，纹理与光照不是实时状态。',
              'Drag to orbit, pinch or use + / − to zoom. Views are framed independently; textures and lighting are illustrative.');
    for (const b of bodies) {
      const node = bodyNodes.get(b.id)!;
      const active = b.id === subject.id;
      if ('a' in b) {
        node.mesh.visible = dust.checked;
        node.line!.visible = active;
      }
      if (b === COMET) {
        node.mesh.visible = node.line!.visible = active && !!entry;
        if (node.mesh.visible && !viewError && cometScale !== scale) {
          mapPath(node.line!, cometPath());
          cometScale = scale;
        }
      }
      node.tag.textContent = b === COMET ? '67P' : label(b);
      node.tag.classList.toggle('is-active', active);
      if (b.id === 'pluto') {
        node.line!.visible = active;
      }
      node.chip.textContent = b === COMET ? t('67P 彗星', 'Comet 67P')
        : b.id === 'pluto' ? t('冥王星 · 矮行星', 'Pluto · Dwarf planet') : label(b);
      node.chip.setAttribute('aria-pressed', String(active));
      if (node.line) (node.line.material as THREE.LineBasicMaterial).opacity = active ? .9 : .28;
    }
    filterBodies();
    credits.hidden = false;
    // Only a new selection may move the strip. Leave manual scrolling alone on redraw.
    if (dialog.open && lastPickerId !== current.id) {
      lastPickerId = current.id;
      if (!minor && !query.value.trim() && planetNav.scrollWidth > planetNav.clientWidth) {
        const chip = bodyNodes.get(selected.id)!.chip.getBoundingClientRect();
        const strip = planetNav.getBoundingClientRect();
        if (chip.left < strip.left) planetNav.scrollLeft -= Math.ceil(strip.left - chip.left);
        else if (chip.right > strip.right) planetNav.scrollLeft += Math.ceil(chip.right - strip.right);
      }
    }
  }

  let shownSecond = NaN;
  function refresh(time: number, force = false) {
    if (!dialog.open || !Number.isFinite(time)) return;
    const second = Math.floor(time / 1000);
    if (force || second !== shownSecond) {
      shownSecond = second;
      updateCharon(time);
      updateEuropa(time);
      const date = new Date(time);
      stamp.dateTime = Number.isFinite(date.getTime()) ? date.toISOString() : '';
      stamp.textContent = stamp.dateTime ? `${stamp.dateTime.slice(0, 19).replace('T', ' ')} UTC` : '—';
    }
    if (!force && Math.abs(time - lastTime) < 60_000 && cometAvailable(time) === cometAvailable(lastTime)) return;
    if (force) { clearLink(); closeJump(); }
    lastTime = time;
    const date = new Date(time);
    for (const b of bodies) {
      const p = b.id === COMET.id ? cometPosition(time)
        : 'a' in b ? beltPosition(b, date) : heliocentricSceneAU(b, date);
      if (!p) { positions.delete(b.id); continue; }
      positions.set(b.id, p);
      bodyNodes.get(b.id)!.mesh.position.copy(vector(mapSolarPosition(p, scale)));
    }
    if (mode === 'orbit' && (!Number.isFinite(orbitAt) || Math.abs(time - orbitAt) > 180 * SOLAR_DAY_MS)) {
      paths = new Map([...SOLAR_BODIES, PLUTO].map((b) => [b.id, sampleSolarOrbit(b, date)]));
      orbitAt = time;
      for (const b of MAIN_BELT) {
        paths.set(b.id, Array.from({ length: 97 }, (_, j) =>
          beltPosition(b, new Date(time + b.days * SOLAR_DAY_MS * j / 96))));
      }
      mapOrbits();
    }
    paintText();
    render();
  }

  function choose(body: Overview) {
    if (mode === 'orbit' && body !== (minor ?? selected)) clearArchiveDetail();
    clearLink();
    moon = undefined;
    const previous = minor;
    if ('diameter' in body) minor = body;
    else { minor = undefined; selected = body; }
    if (mode === 'inspect' && !viewError) { showDetail(); home(); }
    paintText();
    if (previous !== minor && !(previous && 'a' in previous && minor && 'a' in minor)) home();
    else render();
  }

  function setMode(value: Mode, nextMoon?: MoonView) {
    if (value === mode && nextMoon === moon) return;
    if (!viewError) clearArchiveDetail();
    moon = nextMoon;
    query.value = '';
    mode = value;
    viewport.dataset.view = mode;
    orbitGroup.visible = mode === 'orbit';
    detailGroup.visible = mode === 'inspect';
    if (mode === 'inspect' && !viewError) showDetail();
    else {
      loadToken += 1;
      clearDetail();
    }
    refresh(hooks.time(), true);
    home();
  }

  const observer = new ResizeObserver(resize);
  function clearArchiveDetail() {
    if (observation.isArchive() && (minor ?? selected).id !== 'sun') observation.sync(false, hooks.language());
  }
  function show(body?: SolarBody) {
    handingOff = false;
    moon = undefined;
    if (!dialog.open) {
      // A quick reopen can precede the queued close event. Keep only the Sun's replay selection.
      clearArchiveDetail();
      query.value = '';
      compare.open = false;
      charon.open = false;
      europa.open = false;
      dialog.showModal();
    }
    try {
      ensureRenderer();
      viewError = false;
    } catch {
      viewError = true;
    }
    observer.observe(viewport);
    observation.connect();
    if (body) {
      minor = undefined;
      selected = body;
      observation.sync(false, hooks.language());
      if (mode !== 'inspect') return setMode('inspect');
    }
    if (mode === 'inspect' && !viewError) showDetail();
    refresh(hooks.time(), true);
    home();
  }
  open.addEventListener('click', () => {
    // Give showModal a return target even when a tap didn't focus the button.
    open.focus({ preventScroll: true });
    show();
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    dialog.removeAttribute('data-focus');
    closeJump();
    clearLink();
    observation.dispose();
    clearArchiveDetail();
    loadToken += 1;
    observer.disconnect();
    clearDetail();
    controls?.dispose();
    controls = null;
    renderer?.domElement.remove();
    renderer?.dispose();
    renderer?.forceContextLoss();
    renderer = null;
    sky.width = sky.height = 0;
    pointer = null;
    // Native focus restoration and the user's next Tab can precede this event.
    const active = document.activeElement;
    if (!handingOff && (active === document.body || dialog.contains(active))) open.focus();
  });
  orbitButton.addEventListener('click', () => setMode('orbit'));
  inspectButton.addEventListener('click', () => setMode('inspect', moon));
  scaleControl.addEventListener('change', () => {
    scale = scaleControl.value === 'distance' ? 'distance' : 'compact';
    mapOrbits();
    paintText();
    home();
  });
  get('top-view').addEventListener('click', () => home(true));
  get('reset-view').addEventListener('click', () => {
    if (observation.isArchive()) observation.reset();
    else home();
  });
  phase.addEventListener('input', syncSun);
  terrainControl.addEventListener('change', () => {
    const value = Number(terrainControl.value);
    terrainFactor = value === 0 || value === 1 ? value : DEFAULT_TERRAIN_FACTOR;
    if (!terrainBody || !(terrainObject?.material instanceof THREE.MeshStandardMaterial)) return;
    setTerrainFactor(terrainObject.material, SOLAR_TERRAIN[terrainBody.id]!, terrainBody.radius, terrainFactor);
    render();
  });
  function zoomBy(factor: number) {
    if (observation.isArchive()) { observation.zoom(1 / factor); return; }
    if (!controls || mode !== 'inspect') return;
    const delta = camera.position.clone().sub(controls.target);
    const distance = THREE.MathUtils.clamp(delta.length() * factor, controls.minDistance, controls.maxDistance);
    camera.position.copy(controls.target).add(delta.setLength(distance));
    if (!controls.update()) onCameraChange();
  }
  get('zoom-in').addEventListener('click', () => zoomBy(.80));
  get('zoom-out').addEventListener('click', () => zoomBy(1.25));
  for (const [id, days] of [['month-back', -30], ['day-back', -1], ['day-forward', 1], ['month-forward', 30]] as const) {
    get(id).addEventListener('click', () => { hooks.step(days); refresh(hooks.time(), true); });
  }
  get('now').addEventListener('click', () => { hooks.now(); refresh(hooks.time(), true); });
  earthMoon.addEventListener('click', () => { handingOff = true; dialog.close(); hooks.earthMoon(); });
  orbitGroup.visible = true;
  detailGroup.visible = false;
  paintText();

  return { show, close: () => dialog.close(), refresh, localize: paintText, isOpen: () => dialog.open };
}
