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
import { buildSolarCorona, buildSolarLimb, type SolarCorona } from '../scene/solar-atmosphere';
import {
  addEarthNight, addSaturnRingShadow, makeEarthClouds, makeSaturnRingMaterial,
  makeSolarPhotosphere, solarStudioDirection, SOLAR_DEFAULT_PHASE,
} from '../scene/solar-materials';
import {
  applyPlanetTerrain, DEFAULT_TERRAIN_FACTOR, setTerrainFactor, SOLAR_TERRAIN, terrainLocation,
} from '../scene/solar-terrain';
import type { mountSolarObservation, solarObsNote as solarObsNoteFn } from './solar-observation';
import type { CosmicViewApi, CosmicViewOptions } from './cosmic-view';
import { createLazyLoader, createLocaleNotice, createRetryGate, resolveModuleExport } from './lazy-modules';
import {
  ensureSolarLanguage,
  fillSolarTemplate,
  isSolarLanguageLoaded,
  solarLanguageFailed,
  solarLocaleFallbackNotice,
  solarViewLabels,
  type SolarLandmarkKey,
} from './solar-view-i18n';
import { formatSolarHash, isLocalViewHost, parseSolarUtc } from './url-state';
import { triggerBlobDownload } from './format';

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
  mars: [[18.65, -133.8, 'marsOlympus'], [-14, -64, 'marsValles']],
  // IAU Gazetteer centers, degrees north and west (Europa's map starts at 0°).
  europa: [[-25.2, 271.4, 'europaPwyll'], [2.6, 181.9, 'europaCilix']],
  // Dawn: IAU planetocentric north/east. Fit the broad south polar basin to the viewport.
  ceres: [[19.82, 239.33, 'ceresOccator'], [5.8, 10.77, 'ceresHaulani']],
  vesta: [[8.98, 339.55, 'vestaMarcia'], [-71.95, 86.3, 'vestaRheasilvia', true]],
  mercury: [[30.5, 162.7, 'mercuryCaloris']],
} as const satisfies Record<string, readonly (readonly [number, number, SolarLandmarkKey, boolean?])[]>;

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
  type SolarObsMod = {
    mountSolarObservation: typeof mountSolarObservation;
    solarObsNote: typeof solarObsNoteFn;
  };
  type SolarObsApi = ReturnType<typeof mountSolarObservation>;
  const loadObservation = createLazyLoader<SolarObsMod>(() => import('./solar-observation'));
  const obsGate = createRetryGate();
  let obsMod: SolarObsMod | null = null;
  let obsApi: SolarObsApi | null = null;
  let obsLoading = false;
  let obsToken = 0;
  let obsTarget: 'sun' | 'ceres' | 'vesta' | 'mercury' | 'venus' | 'mars' | false = false;
  let obsNoModel = false;
  const observation = {
    isArchive: () => obsApi?.isArchive() ?? false,
    isReplay: () => obsApi?.isReplay() ?? false,
    frame: () => obsApi?.frame() ?? null,
    connect: () => obsApi?.connect(),
    dispose: () => obsApi?.dispose(),
    reset: () => obsApi?.reset(),
    zoom: (factor: number) => obsApi?.zoom(factor),
    sync: (active: 'sun' | 'ceres' | 'vesta' | 'mercury' | 'venus' | 'mars' | false, lang: Lang, withoutModel = false) => {
      obsApi?.sync(active, lang, withoutModel);
    },
  };
  const labelLayer = get('labels');
  const orbitButton = get<HTMLButtonElement>('orbit');
  const inspectButton = get<HTMLButtonElement>('inspect');
  const cosmicButton = get<HTMLButtonElement>('cosmic');
  const cosmicPanel = get('cosmic-panel');
  const earthMoon = get<HTMLButtonElement>('earth-moon');
  const rosettaLink = document.createElement('button');
  rosettaLink.id = 'solar-rosetta';
  rosettaLink.type = 'button';
  rosettaLink.className = 'ghost';
  rosettaLink.hidden = true;
  const probeLink = document.createElement('button');
  probeLink.id = 'solar-probe-link';
  probeLink.type = 'button';
  probeLink.className = 'ghost';
  probeLink.hidden = true;
  const sheetHeading = dialog.querySelector('.solar-heading')!;
  const probeLinksRow = document.createElement('div');
  probeLinksRow.className = 'solar-probe-links';
  probeLinksRow.append(rosettaLink, probeLink);
  sheetHeading.after(probeLinksRow);
  const ROSETTA_LINK_LABEL: Record<Lang, string> = {
    en: 'Rosetta 3D ↗',
    zh: '罗塞塔号 3D ↗',
    ja: 'ロゼッタ 3D ↗',
    ko: '로제타 3D ↗',
    ru: 'Розетта 3D ↗',
    es: 'Rosetta 3D ↗',
    pt: 'Rosetta 3D ↗',
    fr: 'Rosetta 3D ↗',
  };
  type BodyProbeId = 'messenger' | 'magellan' | 'perseverance' | 'dawn';
  const BODY_PROBE_MAP: Partial<Record<Id, BodyProbeId>> = {
    mercury: 'messenger',
    venus: 'magellan',
    mars: 'perseverance',
    ceres: 'dawn',
    vesta: 'dawn',
  };
  const PROBE_LINK_LABELS: Record<BodyProbeId, Record<Lang, string>> = {
    messenger: {
      en: 'MESSENGER 3D ↗', zh: '信使号 3D ↗', ja: 'メッセンジャー 3D ↗', ko: '메신저 3D ↗',
      ru: 'MESSENGER 3D ↗', es: 'MESSENGER 3D ↗', pt: 'MESSENGER 3D ↗', fr: 'MESSENGER 3D ↗',
    },
    magellan: {
      en: 'Magellan 3D ↗', zh: '麦哲伦号 3D ↗', ja: 'マゼラン 3D ↗', ko: '마젤란 3D ↗',
      ru: 'Магеллан 3D ↗', es: 'Magallanes 3D ↗', pt: 'Magalhães 3D ↗', fr: 'Magellan 3D ↗',
    },
    perseverance: {
      en: 'Perseverance 3D ↗', zh: '毅力号 3D ↗', ja: 'パーサヴィアランス 3D ↗', ko: '퍼서비어런스 3D ↗',
      ru: 'Персеверанс 3D ↗', es: 'Perseverance 3D ↗', pt: 'Perseverance 3D ↗', fr: 'Perseverance 3D ↗',
    },
    dawn: {
      en: 'Dawn 3D ↗', zh: '黎明号 3D ↗', ja: 'ドーン 3D ↗', ko: '돈 3D ↗',
      ru: 'Dawn 3D ↗', es: 'Dawn 3D ↗', pt: 'Dawn 3D ↗', fr: 'Dawn 3D ↗',
    },
  };
  const scaleControl = get<HTMLSelectElement>('scale');
  const credits = get('credit');
  const belt = get('belt');
  const dust = get<HTMLInputElement>('dust');
  const SUN_PLAY_LABELS: Record<Lang, readonly [string, string]> = {
    en: ['Play', 'Pause'], zh: ['播放', '暂停'], ja: ['再生', '一時停止'], ko: ['재생', '일시정지'],
    ru: ['Пуск', 'Пауза'], es: ['Reproducir', 'Pausa'], pt: ['Reproduzir', 'Pausar'], fr: ['Lecture', 'Pause'],
  };
  const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const sunControls = document.createElement('div');
  sunControls.id = 'solar-corona-controls';
  sunControls.className = 'cosmic-3d-controls';
  sunControls.hidden = true;
  const sunPlayBtn = document.createElement('button');
  sunPlayBtn.id = 'solar-corona-play';
  sunPlayBtn.type = 'button';
  sunPlayBtn.className = 'cosmic-3d-play';
  sunControls.append(sunPlayBtn);
  viewport.append(sunControls);
  let sunCorona: SolarCorona | null = null;
  let sunPhotosphereTime: { value: number } | null = null;
  let sunPlaying = !reducedMotion();
  let sunRaf = 0;
  let sunLastMs = 0;
  let sunElapsed = 0;
  function stopSunLoop() {
    if (sunRaf) {
      cancelAnimationFrame(sunRaf);
      sunRaf = 0;
    }
    sunLastMs = 0;
  }
  function syncSunControls() {
    const active = dialog.open && mode === 'inspect' && !minor && selected.id === 'sun' && !observation.isArchive() && !viewError && !!sunCorona;
    sunControls.hidden = !active;
    if (!active) return;
    const pair = SUN_PLAY_LABELS[hooks.language()] ?? SUN_PLAY_LABELS.en;
    sunPlayBtn.textContent = sunPlaying ? pair[1] : pair[0];
    sunPlayBtn.setAttribute('aria-pressed', String(sunPlaying));
    sunPlayBtn.setAttribute('aria-label', sunPlayBtn.textContent);
  }
  function sunLoop(now: number) {
    sunRaf = 0;
    if (!dialog.open || mode !== 'inspect' || minor || selected.id !== 'sun' || observation.isArchive() || !sunPlaying || !sunCorona) {
      sunLastMs = 0;
      return;
    }
    const dt = sunLastMs ? Math.min(0.05, (now - sunLastMs) / 1000) : 0.016;
    sunLastMs = now;
    sunElapsed += dt;
    sunCorona.update(sunElapsed);
    if (sunPhotosphereTime) sunPhotosphereTime.value = sunElapsed;
    render();
    sunRaf = requestAnimationFrame(sunLoop);
  }
  function startSunLoop() {
    stopSunLoop();
    if (dialog.open && mode === 'inspect' && !minor && selected.id === 'sun' && !observation.isArchive() && sunPlaying && sunCorona) {
      sunRaf = requestAnimationFrame(sunLoop);
    }
  }
  sunPlayBtn.addEventListener('click', () => {
    sunPlaying = !sunPlaying;
    syncSunControls();
    if (sunPlaying) startSunLoop();
    else stopSunLoop();
  });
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
  const loc = () => solarViewLabels(hooks.language());
  const fill = fillSolarTemplate;
  const label = (b: Overview | Moon) => loc().names[b.id];
  let localeToken = 0;
  let localeLoadingLang: Lang | null = null;

  const localeNotice = createLocaleNotice('solar-locale-notice', () => syncSolarLocale(true));
  dialog.querySelector('.solar-head')!.after(localeNotice.el);

  const obsNotice = createLocaleNotice('solar-obs-notice', () => {
    if (obsTarget) ensureObservation(obsTarget, obsNoModel, true);
  });
  localeNotice.el.after(obsNotice.el);
  function paintObsNotice() {
    const { ui } = loc();
    obsNotice.text.textContent = ui.obsOffline;
    obsNotice.button.textContent = ui.obsRetry;
  }
  paintObsNotice();

  const loadCosmic = createLazyLoader<{
    mountCosmicView: (host: HTMLElement, lang: Lang, opts?: CosmicViewOptions) => CosmicViewApi;
  }>(
    () => import('./cosmic-view'),
  );
  const cosmicGate = createRetryGate();
  let cosmicApi: CosmicViewApi | null = null;
  let cosmicLoading = false;
  let cosmicOpen = false;
  let cosmicToken = 0;
  const cosmicNotice = createLocaleNotice('solar-cosmic-notice', () => ensureCosmic(true));
  cosmicPanel.before(cosmicNotice.el);
  function openModelGallery(id: 'jwst' | 'voyager1' | 'cassini' | 'parker' | 'juno' | 'osirisrex' | 'perseverance' | 'ingenuity' | 'rosetta' | 'dawn' | 'messenger' | 'magellan' | 'pioneer10' | 'kepler') {
    const trigger = document.getElementById('models-open') as HTMLButtonElement | null;
    if (!trigger) return;
    handingOff = true;
    dialog.close();
    handingOff = false;
    trigger.click();
    const deadline = performance.now() + 8_000;
    const trySelect = () => {
      const sel = document.getElementById('models-select') as HTMLSelectElement | null;
      if (sel?.querySelector(`option[value="${id}"]`)) {
        sel.value = id;
        sel.dispatchEvent(new Event('change'));
        return;
      }
      if (performance.now() < deadline) requestAnimationFrame(trySelect);
    };
    requestAnimationFrame(trySelect);
  }
  function syncCosmicState() {
    cosmicButton.setAttribute('aria-pressed', String(cosmicOpen));
    cosmicPanel.hidden = !cosmicOpen || !dialog.open;
    if (cosmicOpen && cosmicApi) cosmicApi.localize(hooks.language());
  }
  function ensureCosmic(retry = false) {
    if (cosmicApi) {
      cosmicNotice.hide();
      syncCosmicState();
      return;
    }
    if (cosmicLoading) return;
    if (cosmicGate.skip(retry)) {
      cosmicNotice.show(loc().ui.cosmicOffline, loc().ui.obsRetry);
      return;
    }
    cosmicLoading = true;
    const token = ++cosmicToken;
    cosmicNotice.setBusy(true);
    void loadCosmic()
      .then((mod) => {
        const mountCosmic = resolveModuleExport<
          (host: HTMLElement, lang: Lang, opts?: CosmicViewOptions) => CosmicViewApi
        >(mod, 'mountCosmicView');
        if (!mountCosmic) throw new Error('mountCosmicView export missing');
        cosmicGate.ok();
        cosmicLoading = false;
        cosmicNotice.setBusy(false);
        if (token !== cosmicToken) return;
        cosmicNotice.hide();
        cosmicApi = mountCosmic(cosmicPanel, hooks.language(), {
          onInspectModel: openModelGallery,
          retryLabel: () => loc().ui.obsRetry,
        });
        syncCosmicState();
      })
      .catch(() => {
        cosmicGate.fail();
        cosmicLoading = false;
        cosmicNotice.setBusy(false);
        if (token !== cosmicToken || !cosmicOpen || !dialog.open) return;
        cosmicNotice.show(loc().ui.cosmicOffline, loc().ui.obsRetry);
      });
  }

  function ensureObservation(
    active: 'sun' | 'ceres' | 'vesta' | 'mercury' | 'venus' | 'mars',
    withoutModel: boolean,
    retry: boolean,
  ) {
    obsTarget = active;
    obsNoModel = withoutModel;
    if (obsApi) {
      obsNotice.hide();
      obsApi.sync(active, hooks.language(), withoutModel);
      return;
    }
    if (obsLoading) return;
    if (obsGate.skip(retry)) {
      paintObsNotice();
      obsNotice.el.hidden = false;
      return;
    }
    obsLoading = true;
    const token = ++obsToken;
    obsNotice.setBusy(true);
    void loadObservation()
      .then((mod) => {
        obsMod = mod;
        obsGate.ok();
        obsLoading = false;
        obsNotice.setBusy(false);
        if (!dialog.open || token !== obsToken) return;
        if (!obsApi) {
          obsApi = mod.mountSolarObservation(viewport, get('spectrum'), () => { paintText(); render(); });
        }
        obsApi.connect();
        obsNotice.hide();
        if (obsTarget) obsApi.sync(obsTarget, hooks.language(), obsNoModel);
        paintText();
        render();
      })
      .catch(() => {
        obsGate.fail();
        obsLoading = false;
        obsNotice.setBusy(false);
        if (!dialog.open || token !== obsToken || !obsTarget) return;
        paintObsNotice();
        obsNotice.el.hidden = false;
      });
  }

  function paintLocaleNotice() {
    const target = hooks.language();
    if (isSolarLanguageLoaded(target) || !solarLanguageFailed(target)) {
      localeNotice.hide();
      return;
    }
    const msg = solarLocaleFallbackNotice(target);
    localeNotice.show(msg.text, msg.retry);
  }

  function syncSolarLocale(retry = false) {
    if (!dialog.open) return;
    const target = hooks.language();
    if (isSolarLanguageLoaded(target)) {
      localeToken += 1;
      localeLoadingLang = null;
      localeNotice.setBusy(false);
      paintLocaleNotice();
      return;
    }
    paintLocaleNotice();
    if (!retry && (solarLanguageFailed(target) || localeLoadingLang === target)) return;
    const token = ++localeToken;
    localeLoadingLang = target;
    localeNotice.setBusy(true);
    void ensureSolarLanguage(target, { retry }).then((ok) => {
      if (token !== localeToken) return;
      localeLoadingLang = null;
      localeNotice.setBusy(false);
      if (hooks.language() !== target || !dialog.open) return;
      paintLocaleNotice();
      if (ok) {
        paintText();
        render();
      }
    });
  }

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
    const { ui } = loc();
    focusView.textContent = active ? ui.exitFocus : ui.focusView;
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
      error.textContent = loc().ui.jumpError;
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
    const { ui, names } = loc();
    const utc = ui.creditUtc;
    if (body.id === 'charon') return [
      ui.creditCharon1,
      ui.creditCharon2 + ' · NASA/JHUAPL/SwRI',
      ui.creditCharon3 + utc,
      url,
    ].join('\n');
    if (body.id === 'miranda') return [
      label(body) + ' · USGS I-1920 · The Southern Hemisphere of Miranda',
      ui.creditMiranda2,
      ui.creditMiranda3 + utc,
      url,
    ].join('\n');
    if (body.id === 'triton') return [
      label(body) + ' · Map of Triton · PIA18668 (2014) · Paul Schenk · NASA/JPL-Caltech/Lunar & Planetary Institute',
      ui.creditTriton2,
      ui.creditTriton3 + utc,
      url,
    ].join('\n');

    // Credit the actual Gazetteer sheets, not similarly named mission products.
    const [title, file, coverage] = {
      io: ['Controlled Photomosaic Map of Io', 'io_comp_color.pdf', ui.creditIoCov],
      europa: ['Europa', 'europa_comp.pdf', ui.creditEuropaCov],
      ganymede: ['Ganymede', 'gany_15ppi.pdf', ui.creditGanymedeCov],
      callisto: ['Controlled Photomosaic Map of Callisto', 'callisto_comp.pdf', ui.creditCallistoCov],
    }[body.id];
    return [
      names[body.id] + ' · ' + title + ' · USGS Astrogeology / IAU Gazetteer of Planetary Nomenclature',
      ui.creditGazNote,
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
      if (current()) imageStatus.textContent = loc().ui.imageCreditCopied;
    } catch {
      if (!current()) return;
      imageStatus.textContent = loc().ui.imageCreditManual;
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
      copyStatus.textContent = loc().ui.linkUnavailable;
      return;
    }
    const url = location.origin + location.pathname + hash;
    try {
      await navigator.clipboard.writeText(url);
      if (attempt !== copyAttempt) return;
      copyStatus.textContent = localLink ? loc().ui.linkCopiedLocal : loc().ui.linkCopied;
    } catch {
      if (attempt !== copyAttempt) return;
      copyStatus.textContent = localLink ? loc().ui.linkManualLocal : loc().ui.linkManual;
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
      if (attempt === copyAttempt) copyStatus.textContent = loc().ui.pngFailed;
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
      triggerBlobDownload(blob, filename);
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
    const { ui, names } = loc();
    let matches = 0;
    for (const body of bodies) {
      const { chip } = bodyNodes.get(body.id)!;
      const available = 'a' in body ? mode === 'orbit' && (dust.checked || viewError)
        : body === COMET || body === PLUTO ? mode === 'orbit' : true;
      chip.hidden = !available || !!term && ![chip.textContent, names[body.id], body.zh, body.en]
        .some(name => name?.toLowerCase().includes(term));
      if (!chip.hidden) matches++;
    }
    // These results lead to existing controls, never to new orbit objects.
    const searchable = term.length >= 2 && !viewError && renderer && !renderer.getContext().isContextLost();
    for (const { body, parent, result } of moonPaths) {
      const display = body === CHARON ? ui.charonFull : names[body.id];
      const aliases = [display, body.zh, body.en];
      result.hidden = !searchable || (parent === PLUTO && mode !== 'orbit' && minor !== PLUTO)
        || !aliases.some(name => name.toLowerCase().includes(term));
      if (result.hidden) continue;
      result.textContent = fill(ui.moonEntry, { parent: names[parent.id], moon: display });
      matches++;
    }
    clear.hidden = !query.value;
    const message = term && !matches ? ui.noMatches : '';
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
    stopSunLoop();
    sunCorona = null;
    sunPhotosphereTime = null;
    sunControls.hidden = true;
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
    if (body.id === 'sun') {
      sunCorona = buildSolarCorona();
      sunPhotosphereTime = (material.userData?.solarTime as { value: number } | undefined) ?? null;
      sunElapsed = 0;
      sunCorona.update(0);
      if (sunPhotosphereTime) sunPhotosphereTime.value = 0;
      base.add(sunCorona.group);
    }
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
    syncSunControls();
    startSunLoop();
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
      if (restoreFocus) {
        const canvas = renderer?.domElement;
        const target = canvas && canvas.isConnected !== false && !canvas.hidden
          && (canvas.tabIndex ?? -1) >= 0 && canvas.getAttribute?.('aria-hidden') !== 'true'
          ? canvas
          : [inspectButton, orbitButton, close].find(el => el.isConnected !== false && !el.hidden && !el.disabled) ?? null;
        target?.focus();
      }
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
    const { ui } = loc();
    get('charon-panel').hidden = !pair;
    get('charon-range').textContent = pair ? '2026 UTC · JPL Horizons · ' + ui.charonFit : ui.charonOnly2026;
    if (!pair) return;
    get('charon-pair').setAttribute('transform', `rotate(${-pair.angle})`);
    get('charon-km').textContent = `≈ ${number(pair.separation, 0)} km`;
    get('charon-angle').textContent = fill(ui.charonAngle, { deg: Math.round(pair.angle) % 360 });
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
    get('europa-range').textContent = p ? '2020–2035 UTC · Astronomy Engine' : loc().ui.europaOutOfRange;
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
    const { ui } = loc();
    return scale === 'compact' ? ui.monthSpanCompact : ui.monthSpanDistance;
  }

  function number(value: number, digits: number) {
    return new Intl.NumberFormat(loc().intl, { maximumFractionDigits: digits }).format(value);
  }

  function compareDiameter() {
    compare.hidden = !!minor || !!moon || selected.id === 'earth';
    if (compare.hidden) {
      compare.open = false;
      return;
    }
    const { ui } = loc();
    get('compare-title').textContent = ui.compareTitle;
    get('compare-scale').textContent = ui.compareScale;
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
    const { lang: resolvedLang, ui, names, notes, landmarks: landmarkLabels } = loc();
    paintLocaleNotice();
    paintObsNotice();
    cosmicButton.textContent = ui.cosmicScale;
    if (cosmicApi) cosmicApi.localize(hooks.language());
    if (!cosmicNotice.el.hidden) cosmicNotice.show(ui.cosmicOffline, ui.obsRetry);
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
    obsTarget = active;
    obsNoModel = noModel;
    if (obsApi) {
      obsNotice.hide();
      obsApi.sync(active, hooks.language(), noModel);
    } else if (active) {
      ensureObservation(active, noModel, false);
    } else {
      obsToken += 1;
      obsNotice.hide();
    }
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
    get('context').textContent = interrupted ? ui.contextLost : '';
    if (canvas && cameraActive()) {
      canvas.removeAttribute('aria-hidden');
      canvas.tabIndex = interrupted ? -1 : 0;
      canvas.setAttribute('aria-label', fill(ui.canvasAria, { body: names[subject.id] }));
      get('camera-keys').textContent = ui.cameraKeys;
    } else if (canvas) {
      if (document.activeElement === canvas) (mode === 'orbit' ? orbitButton : inspectButton).focus();
      canvas.removeAttribute('tabindex');
      canvas.setAttribute('aria-hidden', 'true');
    }
    open.textContent = ui.title;
    get('title').textContent = ui.title;
    get('subtitle').textContent = ui.subtitle;
    query.placeholder = ui.filterPlaceholder;
    query.setAttribute('aria-label', query.placeholder);
    clear.textContent = ui.clear;
    belt.hidden = mode !== 'orbit';
    grains.visible = dust.checked && paths.size > 0;
    labelLayer.hidden = viewError || mode !== 'orbit';
    belt.setAttribute('aria-label', ui.asteroidBelt);
    get('belt-label').textContent = ui.mainBelt;
    dust.parentElement!.hidden = viewError;
    inspectButton.disabled = !!minor && (!mosaic || viewError);
    close.setAttribute('aria-label', ui.closeAria);
    orbitButton.textContent = ui.orbitOverview;
    inspectButton.textContent = mosaic ? fill(ui.bodyCloseUp, { body: names[subject.id] }) : ui.closeUp;
    orbitButton.setAttribute('aria-pressed', String(mode === 'orbit'));
    inspectButton.setAttribute('aria-pressed', String(mode === 'inspect'));
    get('top-view').textContent = ui.topView;
    get('reset-view').textContent = ui.resetView;
    get('stars-label').textContent = ui.starsLabel;
    starsControl.hidden = !drawSky || viewError || !!archive;
    if (starsControl.hidden) sky.hidden = true;
    const model = mode === 'inspect' && !archive && !viewError;
    const mapReady = model && viewport.dataset.texture === 'ready';
    const tritonReady = mapReady && subject.id === 'triton';
    const mirandaReady = mapReady && subject.id === 'miranda';
    const coverage = tritonReady ? ui.covTriton
      : mirandaReady ? ui.covMiranda
      : mapReady && subject.id === 'ganymede' ? ui.covGanymede
      : mapReady && (subject.id === 'callisto' || subject.id === 'europa') ? ui.covCallistoEuropa
      : mapReady && (subject.id === 'pluto' || subject.id === 'charon') ? ui.covPlutoCharon : '';
    canvas?.setAttribute('aria-describedby', coverage ? 'solar-camera-keys solar-caption' : 'solar-camera-keys');
    get('focus-name').textContent = label(subject);
    syncFocusView();
    syncSunControls();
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
    imageCopy.textContent = ui.copyImageCredit;
    imageText.setAttribute('aria-label', ui.imageCreditAria);
    get('pluto-credit').hidden = !model || subject.id !== 'pluto';
    get('vesta-credit').hidden = !model || current.id !== 'vesta';
    copy.textContent = localLink ? ui.copyLinkLocal : ui.copyLink;
    link.setAttribute('aria-label', localLink ? ui.linkLocalAria : ui.linkAria);
    get('export').hidden = !model;
    retry.hidden = get('recovery').hidden = !model || !retryFailed;
    retry.setAttribute('aria-disabled', String(retrying));
    retry.textContent = retrying ? ui.retrying : ui.retryDetails;
    get('issue').textContent = retry.hidden ? '' : legacyRings ? ui.issueRings
      : preview ? ui.issuePreview : ui.issuePartial;
    get('transparent-label').textContent = ui.transparentLabel;
    png.disabled = interrupted || viewport.dataset.texture === 'loading' || (mosaic && viewport.dataset.texture !== 'ready');
    png.textContent = ui.savePng;
    if (!model || (moon && interrupted)) clearLink();
    get('phase-label').textContent = ui.phaseLabel;
    const elevation = !!restoreMars && !hirise;
    mola.hidden = !model || subject.id !== 'mars' || viewport.dataset.texture !== 'ready';
    mola.setAttribute('aria-disabled', String(mapLoad === 'loading'));
    mola.textContent = elevation ? ui.molaSurface
      : mapLoad === 'loading' ? ui.molaLoading
      : mapLoad === 'failed' ? ui.molaRetry
      : ui.molaOpen;
    get('mola-key').hidden = !elevation;
    get('mode-note').hidden = elevation;
    get('datum').textContent = ui.molaDatum;
    get('phase-field').hidden = !model || mosaic || current.id === 'sun' || elevation;
    const terrain = minor ? undefined : SOLAR_TERRAIN[selected.id];
    const terrainVisible = model && !!terrain;
    get('terrain-field').hidden = !terrainVisible || elevation;
    terrainControl.disabled = viewport.dataset.terrain !== 'ready';
    get('terrain-label').textContent = ui.terrainLabel;
    terrainControl.options[0].text = ui.terrainOff;
    terrainControl.options[1].text = ui.terrain1x;
    terrainControl.options[2].text = ui.terrain4x;
    get('terrain-source').textContent = viewport.dataset.terrain === 'unavailable'
      ? ui.terrainUnavailable
      : viewport.dataset.terrain === 'loading'
        ? ui.terrainLoading
        : terrain?.source ?? '';
    const crater = model && viewport.dataset.texture === 'ready'
      && (subject.id === 'europa' || subject.id === 'ceres' || subject.id === 'vesta') ? subject.id : null;
    const guide = crater ?? (terrainVisible && viewport.dataset.terrain === 'ready'
      && (selected.id === 'mars' || selected.id === 'mercury') ? selected.id : null);
    if (guide) {
      if (paintedLandmarks !== guide || landmarks.dataset.lang !== resolvedLang) {
        landmarks.classList.toggle('craters', !!crater);
        landmarks.setAttribute('aria-label', crater ? ui.centerCrater : ui.centerLandmark);
        const buttons = LANDMARKS[guide].map(([lat, lon, lmKey, wide]) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'ghost';
          button.textContent = landmarkLabels[lmKey];
          button.addEventListener('click', () => focusLandmark(lat, lon, wide));
          return button;
        });
        landmarks.replaceChildren(...buttons);
        landmarks.dataset.lang = resolvedLang;
        paintedLandmarks = guide;
      }
      landmarks.hidden = false;
    } else landmarks.hidden = true;
    get('zoom').hidden = interrupted || (!model && !archive);
    get('zoom-in').setAttribute('aria-label', ui.zoomIn);
    get('zoom-out').setAttribute('aria-label', ui.zoomOut);
    get('now').textContent = ui.backToNow;
    jump.textContent = ui.jumpToUtc;
    get('date-label').textContent = ui.dateLabel;
    get('clock-label').textContent = ui.clockLabel;
    get('apply').textContent = ui.apply;
    get('cancel').textContent = ui.cancel;
    get('now').setAttribute('aria-label', get('now').textContent!);
    get('day-back').setAttribute('aria-label', ui.dayBack);
    get('day-forward').setAttribute('aria-label', ui.dayForward);
    get('month-back').setAttribute('aria-label', ui.monthBack);
    get('month-forward').setAttribute('aria-label', ui.monthForward);
    get<HTMLButtonElement>('top-view').hidden = mode !== 'orbit';
    get('scale-label').hidden = mode !== 'orbit';
    scaleControl.disabled = mode !== 'orbit';
    scaleControl.options[0].text = ui.scaleCompact;
    scaleControl.options[1].text = ui.scaleDistance;
    scaleControl.setAttribute('aria-label', ui.scaleAria);
    charon.hidden = current.id !== 'pluto';
    if (charon.hidden) charon.open = false;
    else {
      charonSurface.hidden = viewError || !!moon;
      charonSurface.textContent = ui.exploreCharon;
      get('charon-title').textContent = ui.charonTitle;
      get('charon-primary').textContent = label(current);
      get('charon-center').textContent = ui.barycenter;
      get('charon-moon').textContent = ui.charonLabel;
      get('charon-distance').textContent = ui.charonDistance;
      get('charon-plane').textContent = ui.charonPlane;
      updateCharon(hooks.time());
    }
    surface.hidden = viewError || !!moon;
    surface.textContent = ui.exploreEuropa;
    get('moons').hidden = viewError || subject.id !== 'jupiter';
    get('moons-title').textContent = ui.moonsTitle;
    for (const { body, button } of moonButtons) {
      button.textContent = label(body);
      button.setAttribute('aria-label', fill(ui.moonCloseUpAria, { body: names[body.id] }));
    }
    mirandaSurface.hidden = viewError || subject.id !== 'uranus';
    mirandaSurface.textContent = ui.mirandaCloseUp;
    tritonSurface.hidden = viewError || subject.id !== 'neptune';
    tritonSurface.textContent = ui.tritonCloseUp;
    moonBack.hidden = !moon;
    moonBack.textContent = fill(ui.backTo, { body: names[current.id] });
    europa.hidden = current.id !== 'jupiter' || (!!moon && moon.body !== EUROPA);
    if (current.id !== 'jupiter') europa.open = false;
    else if (!europa.hidden) {
      get('europa-title').textContent = ui.europaTitle;
      get('europa-planet').textContent = label(current);
      get('europa-moon').textContent = names.europa;
      get('europa-distance').textContent = ui.europaDistance;
      get('europa-plane').textContent = ui.europaPlane;
      get('europa-facts').textContent = ui.europaFacts;
      updateEuropa(hooks.time());
    }
    earthMoon.hidden = current.id !== 'earth';
    earthMoon.textContent = ui.earthMoon;
    rosettaLink.hidden = current !== COMET;
    rosettaLink.textContent = ROSETTA_LINK_LABEL[hooks.language()] ?? ROSETTA_LINK_LABEL.en;
    const bodyProbe = !moon ? BODY_PROBE_MAP[current.id] : undefined;
    probeLink.hidden = !bodyProbe;
    if (bodyProbe) {
      probeLink.dataset.model = bodyProbe;
      probeLink.textContent = PROBE_LINK_LABELS[bodyProbe][hooks.language()] ?? PROBE_LINK_LABELS[bodyProbe].en;
    } else {
      delete probeLink.dataset.model;
    }
    probeLinksRow.hidden = rosettaLink.hidden && probeLink.hidden;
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
        + ui.epochEcliptic
        + (entry ? fill(ui.epochCometXyz, { xyz: [entry.x, -entry.z, entry.y].map(v => v.toFixed(3)).join(', ') })
          : ui.epochCometOut);
    } else if (minor?.id === 'pluto') {
      epoch.textContent = ui.epochPluto + ' · Astronomy Engine';
    } else if (minor) {
      const year = new Date(lastTime).getUTCFullYear();
      const outside = year < 2025 || year > 2027;
      const sep = ui.epochMinor.endsWith('。') ? '' : ' ';
      epoch.textContent = (outside ? ui.epochExtrapolated : '') + ui.epochMinor + sep + 'JPL SBDB · JD 2461200.5 TDB';
    }
    get('description').textContent = elevation
      ? ui.descMola
      : subject.id === 'io'
      ? fill(ui.descIo, { d: number(IO.diameter, 0) })
      : subject.id === 'triton'
      ? ui.descTriton
      : subject.id === 'charon'
      ? ui.descCharon + (viewport.dataset.texture === 'ready' ? ui.descCharonKubrick : '')
      : subject.id === 'ganymede' || subject.id === 'callisto' || subject.id === 'miranda'
      ? fill(ui.descGrayMoon, { d: number(subject.diameter, 0) })
      : moon
      ? ui.descEuropaMoon
      : archive ? (obsMod?.solarObsNote(archive.id, hooks.language()) ?? '')
      : mode === 'inspect' && current.id === 'sun'
        ? ui.descSun
      : current === COMET ? ui.descComet + (entry && !viewError ? ui.descCometPath : '')
      : minor ? (minor.id !== 'vesta' ? ui.descDwarf : ui.descAsteroid)
        + (model && current.id === 'pluto' && viewport.dataset.texture === 'ready' ? ui.descPlutoSputnik : '')
        + ('i' in minor ? fill(ui.descInclination, { inc: number(minor.i, 2) }) : '')
      : notes[selected.id];
    get('observation-details').hidden = !archive;
    if (ushas) {
      get('observation-instrument').textContent = archive.instrument;
      get('observation-date').textContent = ui.obsUshasDate;
      const credit = get<HTMLAnchorElement>('observation-credit');
      credit.href = archive.source;
      credit.textContent = 'NASA/JPL';
    } else if (hollows) {
      get('observation-instrument').textContent = archive.instrument;
      get('observation-date').textContent = ui.obsHollowsDate;
      const credit = get<HTMLAnchorElement>('observation-credit');
      credit.href = archive.source;
      credit.textContent = 'NASA/Johns Hopkins University Applied Physics Laboratory/Carnegie Institution of Washington';
    } else if (hirise) {
      get('observation-instrument').textContent = archive.instrument;
      get('observation-date').textContent = ui.obsHirisePrefix
        + (archive.id === 'hirise' ? ui.obsHiriseColor : ui.obsHiriseWide);
      const credit = get<HTMLAnchorElement>('observation-credit');
      credit.href = archive.source;
      credit.textContent = 'NASA/JPL-Caltech/Univ. of Arizona';
    } else if (dawnImage) {
      const vesta = archive.id === 'octavia';
      get('observation-instrument').textContent = archive.instrument;
      get('observation-date').textContent = vesta
        ? ui.obsOctaviaDate
        : archive.id === 'facula'
        ? ui.obsFaculaDate
        : ui.obsOccatorDate;
      const credit = get<HTMLAnchorElement>('observation-credit');
      credit.href = archive.source;
      credit.textContent = 'NASA/JPL-Caltech/UCLA/MPS/DLR/IDA' + (vesta ? '' : '/PSI');
    } else if (archive) {
      get('observation-instrument').textContent = archive.instrument;
      const date = sunReplay ? '2024-05-10 · 06:23–08:29 TAI'
        : archive.timestamp ? '2024-05-10 ' + archive.timestamp : '2024-05-10';
      get('observation-date').textContent = date + ui.obsFlareSuffix;
      const credit = get<HTMLAnchorElement>('observation-credit');
      credit.href = archive.source;
      credit.textContent = ui.obsSdoCredit;
    }
    get('diameter-title').textContent = minor?.id === 'pluto' ? ui.diameterMean
      : minor ? ui.diameterEffective : ui.diameterEquatorial;
    get('distance-title').textContent = ui.distanceFromSun;
    get('period-title').textContent = current === COMET ? ui.period2015 : ui.periodOrbital;
    get('diameter').textContent = `${minor ? minor.diameter : number(selected.radius * 2, 0)} km`;
    get('distance').textContent = current.id === 'sun' || !entry ? '—' : `${number(distanceAU(entry), 3)} AU`;
    get('period').textContent = !current.days ? '—'
      : current.days > 366 ? fill(ui.periodYears, { n: number(current.days / 365.256, 2) })
        : fill(ui.periodDays, { n: number(current.days, 2) });
    get('mode-note').textContent = ushas ? 'SAR · 2D'
      : hollows ? 'MDIS · 2D · PIA18117'
      : hirise ? 'HiRISE · 2D · PIA21758'
      : archive?.id === 'octavia' ? 'Dawn · 2D · PIA15866'
      : occator ? 'Dawn · 2D · PIA21924' : sunReplay
      ? ui.modeFlareReplay
      : archive
      ? ui.modeSdoArchive
      : mode === 'inspect' && current.id === 'sun'
        ? ui.modePhotosphere
      : model && mosaic
        ? viewport.dataset.texture === 'ready'
          ? subject.id === 'miranda' ? ui.modeVoyager1986
          : subject.id === 'triton' ? ui.modeVoyager1989
          : moon && moon.body !== CHARON ? label(subject) + ' · USGS'
          : current.id === 'pluto' ? ui.modeNewHorizons : 'Dawn FC2 · HAMO'
          : retrying || viewport.dataset.texture === 'loading' ? ui.modeLoadingMap : ui.modeMapUnavailable
      : mode === 'inspect' && viewport.dataset.texture === 'preview'
        ? ui.modePreviewLoading
      : mode === 'inspect' && viewport.dataset.texture === 'preview-only'
        ? ui.modePreviewOnly
      : mode === 'inspect' && current.id === 'earth' && viewport.dataset.texture === 'fallback'
        ? ui.modeDayUnavailable
      : mode === 'inspect'
      ? ui.modeCloseUp
      : current === COMET && !entry
        ? ui.modeCometRange
      : scale === 'distance'
        ? ui.modeLinear
        : ui.modeCompressed;
    // The caption is out of sight in Focus view. Keep the map key beside the credit.
    if (coverage) {
      coverageKey.replaceChildren(document.createElement('br'), coverage);
      get('mode-note').append(coverageKey);
    }
    get('caption').textContent = ushas
      ? ui.capUshas
      : hollows
      ? ui.capHollows
      : hirise
      ? ui.capHirise
      : archive?.id === 'octavia'
      ? ui.capOctavia
      : occator
      ? ui.capOccator
      : sunReplay
      ? ui.capFlareReplay
      : archive
      ? ui.capSunArchive
      : viewError && hasDetail
      ? ui.capWebglArchive
      : viewError
      ? ui.capWebgl
      : mode === 'orbit'
        ? monthSpan() + (dust.checked ? ui.capBeltDust : '')
        : elevation
          ? ui.capMola
        : mirandaReady
          ? ui.capMiranda
        : tritonReady
          ? ui.capTriton
        : subject.id === 'io' && viewport.dataset.texture === 'ready'
          ? ui.capIo
        : subject.id === 'callisto' && viewport.dataset.texture === 'ready'
          ? ui.capCallisto
        : subject.id === 'ganymede' && viewport.dataset.texture === 'ready'
          ? ui.capGanymede
        : moon && moon.body !== CHARON && viewport.dataset.texture === 'ready'
          ? ui.capGrayMoon
        : current.id === 'pluto' && viewport.dataset.texture === 'ready'
          ? ui.capPluto
        : current.id === 'vesta' && viewport.dataset.texture === 'ready'
          ? ui.capVesta
        : current.id === 'ceres' && viewport.dataset.texture === 'ready'
          ? ui.capCeres
        : viewport.dataset.texture === 'preview-only'
          ? ui.capPreviewOnly
        : viewport.dataset.texture === 'fallback'
          ? ui.capFallback
          : viewport.dataset.texture === 'partial'
            ? ui.capPartial
            : ui.capDefault;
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
      node.chip.textContent = b === COMET ? ui.chipComet
        : b.id === 'pluto' ? ui.chipPluto : label(b);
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
    syncSolarLocale(false);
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
  function show(body?: SolarBody | SolarId) {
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
      selected = typeof body === 'string'
        ? (SOLAR_BODIES.find((b) => b.id === body) ?? selected)
        : body;
      observation.sync(false, hooks.language());
      if (mode !== 'inspect') return setMode('inspect');
    }
    if (mode === 'inspect' && !viewError) showDetail();
    syncSolarLocale(true);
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
    obsToken += 1;
    obsNotice.hide();
    cosmicToken += 1;
    cosmicOpen = false;
    cosmicNotice.hide();
    syncCosmicState();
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
    if (!handingOff) {
      const active = document.activeElement;
      if (active === document.body || dialog.contains(active)) open.focus();
      if (document.activeElement === open) open.scrollIntoView({ block: 'nearest' });
    }
  });
  orbitButton.addEventListener('click', () => setMode('orbit'));
  inspectButton.addEventListener('click', () => setMode('inspect', moon));
  cosmicButton.addEventListener('click', () => {
    cosmicOpen = !cosmicOpen;
    if (!cosmicOpen) {
      cosmicToken += 1;
      cosmicNotice.hide();
      syncCosmicState();
      return;
    }
    syncCosmicState();
    ensureCosmic(false);
    if (!cosmicPanel.hidden) cosmicPanel.scrollIntoView({ block: 'nearest' });
  });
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
  rosettaLink.addEventListener('click', () => openModelGallery('rosetta'));
  probeLink.addEventListener('click', () => {
    const target = probeLink.dataset.model as BodyProbeId | undefined;
    if (target) openModelGallery(target);
  });
  orbitGroup.visible = true;
  detailGroup.visible = false;
  paintText();
  const localize = () => {
    syncSolarLocale(true);
    paintText();
  };

  return { show, close: () => dialog.close(), refresh, localize, isOpen: () => dialog.open };
}
