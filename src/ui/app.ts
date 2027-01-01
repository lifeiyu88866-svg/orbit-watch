import type { City, Pass, SatEntry } from '../types';
import type { PassForecast } from '../orbit/passes';
import { lookAt, nextPassCountdown } from '../orbit/passes';
import { asNumber, decayRisk, meanElements, periodMinutes } from '../orbit/metrics';
import { latLonAltToScene } from '../orbit/geo';
import { compareOrbits, type OrbitSnapshot } from '../orbit/compare';
import { binDensity, type DensityCell } from '../orbit/density';
import { groundProjection } from '../orbit/groundtrack';
import type { TleSet } from '../orbit/legacy';
import { sampleHistory } from '../orbit/history';
import type { RunPlanOptions } from '../orbit/plan-run';
import { isSunlit, sunDirectionEci } from '../orbit/visibility';
import { sampleSkyPath, sampleSkyTrack, skyPointXY } from '../orbit/sky';
import type { ApproachEvent } from '../orbit/screening';
import { sanitizeWatchlist, toggleWatchlist } from './watchlist';
import { parsePrefs, serializePrefs } from './prefs-io';
import type { ObservationPlan } from '../orbit/plan';
import { gstime, propagate } from '../orbit/sgp4';
import type { ScreeningClient } from '../orbit/screening-client';
import type { ShellClient } from '../orbit/shell-client';
import { propagateState, sampleOrbit, satrecFromOmm, type StateVector } from '../orbit/propagate';
import { lunarOrbitAt, lunarSystemAt, type LunarSystem } from '../orbit/lunar-system';
import { createCityLoader, loadCityIndexInWorker, nearestCity, resolveLocal, suggestCities, type CityIndex } from '../data/cities';
import { EXTRA_GROUPS, searchNominatim, type OsmPlace } from '../data/celestrak';
import { Catalog, filterSatellites, type CatalogSort, type OrbitRegime } from '../data/catalog';
import { fetchSatcat, loadLaunchSites, type SatcatRecord } from '../data/library';
import type { GroundStation, StationLoad } from '../data/stations';
import { formatGroupLoadStatus } from '../data/retry';
import { CONSOLE_KEY, CONSOLE_MODULES, loadConsole, saveConsole, type ConsoleModule, type ConsoleState } from './console';
import { drawDensity } from './density-view';
import { drawDistribution, type DistroPoint } from './distribution';
import { elementFacts, formatAge, formatElementBanner, formatUtc, headerPill } from '../data/status';
import { applyLanguage, detectLanguage, ensureLanguage, isLanguageLoaded, translate, type Lang } from '../i18n';
import { fetchIpLocation, type IpLocation } from '../data/ip-location';
import { formatDuration, formatInstant, formatNumber, formatOffset , nextPassInMs, reminderDelayMs } from './format';
import type { Feed, FeedPoint } from '../data/point-feeds';
import { EarthView, type LunarView, type Marker } from '../scene/earth';
import { formatUrlState, parseUrlState } from './url-state';
import { spacecraftModelFor } from '../scene/model-library';
import {
  createLazyModelViewer,
  createLazySolarView,
  createLazySurfaceImagery,
  createLazyTonight,
} from './lazy-modals';
import {
  RADAR_STALE_MS,
  loadCsvModule,
  loadIcsModule,
  loadLegacyModule,
  loadPlanRunModule,
  loadPointFeedsModule,
  loadRadarModule,
  loadScreeningClientModule,
  loadScreeningModule,
  loadShellClientModule,
  loadStationsModule,
  attachPageHideCleanup,
} from './lazy-modules';

interface PlaceView {
  kind: Observer['kind'];
  lat: number;
  lon: number;
  heightKm: number;
  tz: string | null;
  label: string;
  detail: string;
}

type Observer =
  | { kind: 'city'; city: City }
  | { kind: 'osm'; label: string; lat: number; lon: number; osmId: number; tz: string | null; tzNote: string }
  | { kind: 'coords'; lat: number; lon: number; heightM: number; tz: string | null; tzNote: string };

type Suggestion = { kind: 'city'; city: City } | { kind: 'osm'; place: OsmPlace };

function must<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
}

function mountViewBar() {
  const bar = must('view-bar');
  const prev = must<HTMLButtonElement>('view-prev');
  const next = must<HTMLButtonElement>('view-next');
  const items = [...bar.querySelectorAll('button')];
  const edge = 48; // 44px control plus a 4px gap
  const end = (b: HTMLElement) => b.offsetLeft + b.offsetWidth;
  const update = () => {
    const x = Math.round(bar.scrollLeft), width = bar.clientWidth;
    const left = x <= 0 ? 0 : edge, right = x + width >= bar.scrollWidth ? 0 : edge;
    // Don't clip the outermost label for a fractional pixel of offsetWidth rounding.
    const visible = items.filter(b => (!left || b.offsetLeft >= x + left) && (!right || end(b) <= x + width - right));
    const first = visible[0], last = visible.at(-1);
    const from = first && left ? first.offsetLeft - x : left;
    const to = last && right ? width + x - end(last) : right;
    prev.hidden = !left;
    next.hidden = !right;
    bar.style.clipPath = `inset(0 ${to}px 0 ${from}px)`;
    return first;
  };
  const reveal = (item: HTMLElement) => {
    const left = item.offsetLeft - edge;
    const right = end(item) + edge - bar.clientWidth;
    if (left < bar.scrollLeft) bar.scrollLeft = left;
    else if (right > bar.scrollLeft) bar.scrollLeft = right;
    update();
  };
  const page = (forward: boolean) => {
    const x = Math.round(bar.scrollLeft);
    const item = forward
      ? items.find(b => end(b) > x + bar.clientWidth - edge)
      : [...items].reverse().find(b => b.offsetLeft < x + edge);
    if (!item) return;
    bar.scrollLeft = forward ? item.offsetLeft - edge : end(item) + edge - bar.clientWidth;
    update();
    if (forward ? next.hidden : prev.hidden) item.focus({ preventScroll: true });
  };
  prev.onclick = () => page(false);
  next.onclick = () => page(true);
  bar.addEventListener('scroll', update);
  bar.addEventListener('scrollend', () => {
    // A swipe can stop between two long translations with neither fully visible.
    if (update()) return;
    const middle = items.find(b => end(b) >= bar.scrollLeft + bar.clientWidth / 2);
    if (middle) reveal(middle);
  });
  for (const item of items) {
    item.addEventListener('focus', () => reveal(item));
    item.addEventListener('click', () => reveal(item));
  }
  const resize = new ResizeObserver(() => {
    const active = bar.querySelector<HTMLElement>(':focus') ?? bar.querySelector<HTMLElement>('[id^="view-"].on');
    if (active) reveal(active);
    else update();
  });
  resize.observe(bar);
  items.forEach(item => resize.observe(item));
  return () => resize.disconnect();
}

export async function startApp(): Promise<void> {
  const els = {
    pill: must<HTMLButtonElement>('status-pill'),
    ipInfo: must<HTMLButtonElement>('ip-info'),
    wallClock: must<HTMLElement>('wall-clock'),
    kpInfo: must<HTMLElement>('kp-info'),
    fps: must<HTMLElement>('fps'),
    lang: must<HTMLSelectElement>('lang-select'),
    fullscreen: must<HTMLButtonElement>('fullscreen'),
    themeToggle: must<HTMLButtonElement>('theme-toggle'),
    qualityToggle: must<HTMLButtonElement>('quality-toggle'),
    refresh: must<HTMLButtonElement>('refresh'),
    search: must<HTMLInputElement>('search'),
    watchOnly: must<HTMLInputElement>('watch-only'),
    sortBy: must<HTMLSelectElement>('sort-by'),
    regime: must<HTMLSelectElement>('regime'),
    prefsExport: must<HTMLButtonElement>('prefs-export'),
    catalogCsv: must<HTMLButtonElement>('catalog-csv'),
    prefsImport: must<HTMLButtonElement>('prefs-import'),
    prefsFile: must<HTMLInputElement>('prefs-file'),
    altMin: must<HTMLInputElement>('alt-min'),
    altMax: must<HTMLInputElement>('alt-max'),
    incMin: must<HTMLInputElement>('inc-min'),
    incMax: must<HTMLInputElement>('inc-max'),
    searchRemote: must<HTMLButtonElement>('search-remote'),
    groups: must<HTMLDivElement>('groups'),
    listMeta: must<HTMLDivElement>('list-meta'),
    listScroll: must<HTMLDivElement>('list-scroll'),
    listSpacer: must<HTMLDivElement>('list-spacer'),
    listRows: must<HTMLDivElement>('list-rows'),
    addGroup: must<HTMLSelectElement>('add-group'),
    loadNote: must<HTMLDivElement>('load-note'),
    satName: must<HTMLDivElement>('sat-name'),
    satId: must<HTMLDivElement>('sat-id'),
    alt: must<HTMLElement>('metric-alt'),
    spd: must<HTMLElement>('metric-spd'),
    inc: must<HTMLElement>('metric-inc'),
    per: must<HTMLElement>('metric-per'),
    lat: must<HTMLElement>('metric-lat'),
    lon: must<HTMLElement>('metric-lon'),
    apo: must<HTMLElement>('metric-apo'),
    peri: must<HTMLElement>('metric-peri'),
    ecc: must<HTMLElement>('metric-ecc'),
    sun: must<HTMLElement>('metric-sun'),
    epoch: must<HTMLElement>('metric-epoch'),
    age: must<HTMLElement>('metric-age'),
    focusSat: must<HTMLButtonElement>('focus-sat'),
    banner: must<HTMLDivElement>('banner'),
    city: must<HTMLInputElement>('city-input'),
    cityGo: must<HTMLButtonElement>('city-go'),
    suggest: must<HTMLUListElement>('city-suggest'),
    cityNote: must<HTMLDivElement>('city-note'),
    resolved: must<HTMLDivElement>('resolved'),
    modeSky: must<HTMLInputElement>('mode-sky'),
    modeRegion: must<HTMLInputElement>('mode-region'),
    visibleOnly: must<HTMLInputElement>('visible-only'),
    minEl: must<HTMLInputElement>('min-el'),
    radius: must<HTMLInputElement>('radius'),
    window: must<HTMLSelectElement>('window'),
    coordLat: must<HTMLInputElement>('coord-lat'),
    coordLon: must<HTMLInputElement>('coord-lon'),
    coordH: must<HTMLInputElement>('coord-h'),
    coordGo: must<HTMLButtonElement>('coord-go'),
    coordError: must<HTMLDivElement>('coord-error'),
    focusCity: must<HTMLButtonElement>('focus-city'),
    look: must<HTMLDivElement>('look-now'),
    countdown: must<HTMLDivElement>('countdown'),
    historyWindow: must<HTMLSelectElement>('history-window'),
    historyPlay: must<HTMLButtonElement>('history-play'),
    libraryStatus: must<HTMLDivElement>('library-status'),
    libraryBody: must<HTMLElement>('library-body'),
    viewGlobe: must<HTMLButtonElement>('view-globe'),
    viewDistro: must<HTMLButtonElement>('view-distro'),
    distro: must<HTMLCanvasElement>('distro'),
    starlinkBtn: must<HTMLButtonElement>('toggle-starlink'),
    stationsBtn: must<HTMLButtonElement>('toggle-stations'),
    layerNote: must<HTMLDivElement>('layer-note'),
    stationCard: must<HTMLDivElement>('station-card'),
    stationTitle: must<HTMLElement>('station-title'),
    stationBody: must<HTMLElement>('station-body'),
    stationSource: must<HTMLElement>('station-source'),
    stationClose: must<HTMLButtonElement>('station-close'),
    stationFilter: must<HTMLInputElement>('station-filter'),
    stationResults: must<HTMLDivElement>('station-results'),
    viewDensity: must<HTMLButtonElement>('view-density'),
    viewTrack: must<HTMLButtonElement>('view-track'),
    consoleBtn: must<HTMLButtonElement>('console-btn'),
    consolePanel: must<HTMLDivElement>('console-panel'),
    consoleClose: must<HTMLButtonElement>('console-close'),
    consoleOptions: must<HTMLDivElement>('console-options'),
    screenGo: must<HTMLButtonElement>('screen-go'),
    screenKm: must<HTMLInputElement>('screen-km'),
    screenHours: must<HTMLInputElement>('screen-hours'),
    screenList: must<HTMLDivElement>('screen-list'),
    screenChart: must<HTMLCanvasElement>('screen-chart'),
    screenLegend: must<HTMLDivElement>('screen-legend'),
    screenExport: must<HTMLButtonElement>('screen-export'),
    screenCsv: must<HTMLButtonElement>('screen-csv'),
    comparePin: must<HTMLButtonElement>('compare-pin'),
    compareClear: must<HTMLButtonElement>('compare-clear'),
    compareCsv: must<HTMLButtonElement>('compare-csv'),
    compareBody: must<HTMLDivElement>('compare-body'),
    compareChart: must<HTMLCanvasElement>('compare-chart'),
    compareLegend: must<HTMLDivElement>('compare-legend'),
    planGo: must<HTMLButtonElement>('plan-go'),
    planWatch: must<HTMLButtonElement>('plan-watch'),
    planBody: must<HTMLDivElement>('plan-body'),
    planExport: must<HTMLButtonElement>('plan-export'),
    planCsv: must<HTMLButtonElement>('plan-csv'),
    historyCompare: must<HTMLButtonElement>('history-compare'),
    historyBody: must<HTMLDivElement>('history-body'),
    historyExport: must<HTMLButtonElement>('history-export'),
    historyChart: must<HTMLCanvasElement>('history-chart'),
    historyLegend: must<HTMLDivElement>('history-legend'),
    passMeta: must<HTMLDivElement>('pass-meta'),
    passCountdown: must<HTMLDivElement>('pass-countdown'),
    passList: must<HTMLDivElement>('pass-list'),
    skyChart: must<HTMLCanvasElement>('sky-chart'),
    skyLegend: must<HTMLDivElement>('sky-legend'),
    play: must<HTMLButtonElement>('play'),
    speed: must<HTMLSelectElement>('speed'),
    scrub: must<HTMLInputElement>('scrub'),
    now: must<HTMLButtonElement>('now'),
    clock: must<HTMLDivElement>('clock'),
    clockMode: must<HTMLDivElement>('clock-mode'),
    autoRotate: must<HTMLInputElement>('auto-rotate'),
    hud: must<HTMLDivElement>('hud'),
  };

  const disposeViewBar = mountViewBar();
  const lifecycle = new AbortController();
  const { signal: lifeSignal } = lifecycle;
  let disposed = false;
  let rafId = 0;
  let passTimer: number | null = null;
  let lang = detectLanguage();
  applyLanguage(lang);
  let earth: EarthView | null = null;
  try {
    earth = new EarthView(must<HTMLCanvasElement>('globe'), must<HTMLDivElement>('labels'));
  } catch (error) {
    // Keep the required child so the panel and radar fallback can still start.
    els.hud.replaceChildren(`${translate(lang, 'webgl')} ${error instanceof Error ? error.message : ''}`, must('moon-info'));
  }

  const catalog = new Catalog();
  let cityIndex: CityIndex | null = null;
  let selectedId = 25544;
  const modelViewer = createLazyModelViewer({
    language: () => lang,
    selected: () => spacecraftModelFor(selectedId, catalog.byId.get(selectedId)?.name),
  });
  let observer: Observer | null = null;
  let pinned: number[] = [];
  let watchlist: number[] = [];
  let theme: 'glass' | 'solid' = 'glass';
  const applyTheme = () => {
    document.body.classList.toggle('solid', theme === 'solid');
    els.themeToggle.textContent = translate(lang, theme === 'glass' ? 'themeGlass' : 'themeSolid');
  };
  const PREFS_KEY = 'orbit-watch-prefs';
  const savePrefs = () => {
    try {
      const coords = observer?.kind === 'coords'
        ? { lat: observer.lat, lon: observer.lon, heightM: observer.heightM }
        : null;
      localStorage.setItem(PREFS_KEY, JSON.stringify({ coords, visibleOnly: els.visibleOnly.checked, pinned, watchlist, theme }));
    } catch {
      // storage unavailable; preferences simply do not persist
    }
  };
  try {
    const prefs = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null') as {
      coords?: { lat: number; lon: number; heightM?: number } | null;
      visibleOnly?: boolean;
      pinned?: number[];
      watchlist?: number[];
      theme?: string;
    } | null;
    if (prefs?.visibleOnly) els.visibleOnly.checked = true;
    if (prefs?.theme === 'solid') theme = 'solid';
    watchlist = sanitizeWatchlist(prefs?.watchlist);
    if (Array.isArray(prefs?.pinned)) {
      pinned = prefs.pinned.filter((id) => Number.isInteger(id) && id > 0).slice(-4);
    }
    const c = prefs?.coords;
    if (c && Number.isFinite(c.lat) && Number.isFinite(c.lon) && Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180) {
      els.coordLat.value = String(c.lat);
      els.coordLon.value = String(c.lon);
      els.coordH.value = String(Number.isFinite(c.heightM) ? c.heightM : 0);
      observer = { kind: 'coords', lat: c.lat, lon: c.lon, heightM: Number.isFinite(c.heightM) ? (c.heightM as number) : 0, tz: null, tzNote: '' };
    }
  } catch {
    // corrupted prefs are ignored
  }
  let suggestions: Suggestion[] = [];
  let highlight = 0;
  let playing = false;
  let followNow = true;
  let speed = 60;
  let simMs = Date.now();
  const urlState = parseUrlState(window.location.hash);
  if (urlState.satId) selectedId = urlState.satId;
  if (urlState.timeMs != null) {
    simMs = urlState.timeMs;
    followNow = false;
  }
  let centerMs = simMs;
  let lastHashAt = 0;
  let lastHash = '';
  let spanMs = 36 * 3600 * 1000;
  let scrubbing = false;
  let cursor = 0;
  let covered = false;
  let lastPausedSim = Number.NaN;
  let passToken = 0;
  let pendingPasses = false;
  let prediction: { entry: SatEntry; site: Observer; view: PlaceView; options: RunPlanOptions; forecast: PassForecast } | null = null;
  const exportPasses = must<HTMLButtonElement>('pass-ics');
  const remindPass = must<HTMLButtonElement>('pass-remind');
  let remindTimer: number | null = null;
  let reminderRequest = 0;
  const cancelReminder = () => {
    reminderRequest++;
    if (remindTimer != null) window.clearTimeout(remindTimer);
    remindTimer = null;
  };
  let trackKey = '';
  let trackAt = 0;
  let groupSig = '';
  const enabled = new Set<string>();
  const disabled = new Set<string>();
  const states = new Map<number, StateVector>();
  const markerPool: Marker[] = [];
  const booted = { value: false };
  let launchSites = new Map<string, string>();
  let satcat: SatcatRecord | null = null;
  let satcatFor = 0;
  let satcatState: 'idle' | 'live' | 'unavailable' = 'idle';
  let satcatError: string | null = null;
  let stationLoad: StationLoad | null = null;
  let stationsOn = false;
  let mapOn = false;
  let densityOn = false;
  let trackOn = false;
  let densityAt = 0;
  let densityCache: { cells: DensityCell[]; title: string } | null = null;
  let densityKey = '';
  let densityJob: symbol | null = null;
  let densityGenSent = -1;
  let savedConsole: string | null = null;
  try { savedConsole = localStorage.getItem(CONSOLE_KEY); } catch { /* use defaults */ }
  let consoleState: ConsoleState = loadConsole(savedConsole);
  const compareColors = [0xff6eb4, 0x49f0b5, 0xc6ff6a, 0xff9a3c];
  let historyAnchor: number | null = null;
  let historyEnd: number | null = null;
  let starlinkIds: number[] = [];
  let starlinkIncl = new Float32Array();
  let starlinkLat = new Float32Array();
  let starlinkLon = new Float32Array();
  let starlinkAlt = new Float32Array();
  let starlinkReady = new Uint8Array();
  let starlinkXyz = new Float32Array();
  let starlinkCursor = 0;
  let starlinkError: string | null = null;
  let starlinkPhase: 'idle' | 'loading' | 'success' | 'failure' | 'cached' = 'idle';
  let starlinkStatusText = '';
  let shellClient: ShellClient | null = null;
  let shellClientLoading = false;
  let shellInitGen = 0;
  let screeningClient: ScreeningClient | null = null;
  let screeningClientPromise: Promise<ScreeningClient> | null = null;
  const ensureScreeningClient = (): Promise<ScreeningClient> => {
    if (disposed) return Promise.reject(new Error('App disposed'));
    if (screeningClient) return Promise.resolve(screeningClient);
    if (!screeningClientPromise) {
      screeningClientPromise = loadScreeningClientModule()
        .then(({ ScreeningClient: Client }) => {
          if (disposed) throw new Error('App disposed');
          if (!screeningClient) screeningClient = new Client();
          return screeningClient;
        })
        .finally(() => {
          screeningClientPromise = null;
        });
    }
    return screeningClientPromise;
  };
  let shellApplied: number | null = null;
  let shellSuspended = false;
  let shellRebuildPending = false;
  let shellUpdateMs = 0;
  let lastHistoryKey = '';
  let lastHistoryAt = 0;
  let lastMapAt = 0;
  let lastCountAt = 0;
  let filterKey = '';
  let filteredCache: ReturnType<typeof filterSatellites> = [];
  let catalogGen = 0;

  for (const group of EXTRA_GROUPS) {
    const option = document.createElement('option');
    option.value = group;
    option.textContent = group;
    els.addGroup.append(option);
  }

  const placeOf = (): PlaceView | null => {
    if (!observer) return null;
    if (observer.kind === 'city') {
      const city = observer.city;
      return {
        kind: observer.kind,
        lat: city.lat,
        lon: city.lon,
        heightKm: (city.elev || 0) / 1000,
        tz: city.tz,
        label: `${city.name} · ${city.country}`,
        detail: `${translate(lang, 'geonames')} ${city.id} · ${city.lat.toFixed(5)}, ${city.lon.toFixed(5)} · ${city.tz} · ${translate(lang, 'population')} ${city.pop.toLocaleString()}`,
      };
    }
    if (observer.kind === 'osm') {
      return {
        kind: observer.kind,
        lat: observer.lat,
        lon: observer.lon,
        heightKm: 0,
        tz: observer.tz,
        label: observer.label,
        detail: `${translate(lang, 'osm')} ${observer.osmId} · ${observer.lat.toFixed(5)}, ${observer.lon.toFixed(5)}\n${observer.tzNote}`,
      };
    }
    return {
      kind: observer.kind,
      lat: observer.lat,
      lon: observer.lon,
      heightKm: observer.heightM / 1000,
      tz: observer.tz,
      label: `${observer.lat.toFixed(4)}, ${observer.lon.toFixed(4)}`,
      detail: `${translate(lang, 'userCoords')}\n${observer.tzNote}`,
    };
  };

  const surfaceImagery = createLazySurfaceImagery({ language: () => lang, start: placeOf });

  const paintChrome = () => {
    els.play.textContent = playing ? translate(lang, 'pause') : translate(lang, 'play');
    els.fullscreen.textContent = document.fullscreenElement
      ? translate(lang, 'exitFullscreen')
      : translate(lang, 'fullscreen');
    els.lang.value = lang;
    document.body.classList.toggle('region', els.modeRegion.checked);
  };

  const paintBanner = () => {
    const entry = catalog.byId.get(selectedId) ?? null;
    const facts = elementFacts(entry, Date.now(), {
      liveError: catalog.groupErrors.length ? catalog.groupErrors.join('; ') : null,
      pendingLive: catalog.pendingLive,
    });
    const banner = formatElementBanner(facts, lang);
    els.banner.textContent = banner.text;
    els.banner.className = `banner ${banner.level}`;
    const pill = headerPill(facts, lang, catalog.groupErrors.length > 0);
    els.pill.textContent = pill.text;
    els.pill.className = `pill ${pill.level}`;
    els.pill.title = banner.text;
  };

  const paintResolved = () => {
    const view = placeOf();
    els.resolved.textContent = view ? `${translate(lang, 'resolved')}: ${view.label}\n${view.detail}` : '';
    const radius = els.modeRegion.checked ? Number(els.radius.value) : null;
    earth?.setObserver(view ? { lat: view.lat, lon: view.lon, label: view.label } : null, radius);
  };

  const drawSkyChart = (pass: Pass | null, view: PlaceView, skyMode: boolean) => {
    const canvas = els.skyChart;
    const ctx = canvas.getContext('2d');
    const satrec = catalog.satrecFor(selectedId);
    if (!ctx || !pass || !skyMode || !satrec || pass.riseMs == null || pass.setMs == null) {
      canvas.hidden = true;
      els.skyLegend.textContent = '';
      return;
    }
    const path = sampleSkyPath(
      satrec,
      { latDeg: view.lat, lonDeg: view.lon, heightKm: view.heightKm },
      pass.riseMs,
      pass.setMs,
    ).filter((point) => point.elDeg >= 0);
    if (path.length < 2) {
      canvas.hidden = true;
      els.skyLegend.textContent = '';
      return;
    }
    const { width, height } = canvas;
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(width, height) / 2 - 26;
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '12px system-ui, sans-serif';
    for (const el of [0, 30, 60]) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * (1 - el / 90), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillText(`${el}°`, cx + 4, cy - radius * (1 - el / 90) + 12);
    }
    for (const [az, label] of [[0, 'N'], [90, 'E'], [180, 'S'], [270, 'W']] as const) {
      const rim = skyPointXY(az, 0, cx, cy, radius);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(rim.x, rim.y);
      ctx.stroke();
      const labelPos = skyPointXY(az, -7, cx, cy, radius);
      ctx.fillText(label, labelPos.x - 4, labelPos.y + 4);
    }
    ctx.beginPath();
    path.forEach((point, index) => {
      const pos = skyPointXY(point.azDeg, point.elDeg, cx, cy, radius);
      if (index === 0) ctx.moveTo(pos.x, pos.y);
      else ctx.lineTo(pos.x, pos.y);
    });
    ctx.strokeStyle = pass.visibleLikely ? '#7dff9a' : '#6fd3ff';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.lineWidth = 1;
    const mark = (point: (typeof path)[number], color: string, label: string) => {
      const pos = skyPointXY(point.azDeg, point.elDeg, cx, cy, radius);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(label, pos.x + 7, pos.y + 4);
    };
    mark(path[0], '#ffd76f', lang === 'zh' ? '升起' : 'rise');
    const peak = path.reduce((best, point) => (point.elDeg > best.elDeg ? point : best), path[0]);
    mark(peak, '#ff6eb4', `${formatNumber(peak.elDeg, 0)}°`);
    mark(path[path.length - 1], '#ffb86b', lang === 'zh' ? '落下' : 'set');
    canvas.hidden = false;
    els.skyLegend.textContent = lang === 'zh'
      ? `天空图（第一次显示的过境）：中心天顶、边缘地平线，北上东右；${pass.visibleLikely ? '绿线=可能可见' : '蓝线=几何过境'}，粉点最高点 ${formatNumber(pass.maxElevationDeg, 1)}°。`
      : `Sky chart (first shown pass): zenith at centre, horizon at rim, north up, east right; ${pass.visibleLikely ? 'green = likely visible' : 'blue = geometric pass'}, pink dot culmination ${formatNumber(pass.maxElevationDeg, 1)}°.`;
  };

  // A forecast keeps its displayed reference time as the clock ticks. Explicit jumps reschedule it.
  const currentPrediction = () => {
    if (!prediction || prediction.entry !== catalog.byId.get(selectedId) || prediction.site !== observer) return null;
    const { options } = prediction;
    return options.mode === (els.modeRegion.checked ? 'region' : 'sky')
      && options.minElevationDeg === Number(els.minEl.value) && options.radiusKm === Number(els.radius.value)
      && options.windowHours === Number(els.window.value) ? prediction : null;
  };
  const shown = (forecast: PassForecast) => els.visibleOnly.checked
    ? forecast.passes.filter(pass => pass.visibleLikely) : forecast.passes;

  const paintPassCountdown = () => {
    const result = currentPrediction();
    if (!result) {
      els.passCountdown.textContent = '';
      return;
    }
    const inMs = nextPassInMs(shown(result.forecast), Date.now());
    els.passCountdown.textContent = inMs == null
      ? ''
      : lang === 'zh'
        ? `下一次过境倒计时：${formatDuration(inMs / 1000, lang)}`
        : `Next pass in ${formatDuration(inMs / 1000, lang)}`;
  };
  const passCountdownTimer = window.setInterval(paintPassCountdown, 1000);
  const paintPasses = () => {
    const result = currentPrediction();
    exportPasses.disabled = remindPass.disabled = !result;
    paintPassCountdown();
    els.passList.replaceChildren();
    els.skyChart.hidden = true;
    els.skyLegend.textContent = '';
    if (!result) {
      els.passMeta.textContent = translate(lang, !observer ? 'noCity' : pendingPasses ? 'calculating' : 'propagationFailed');
      return;
    }
    const { entry, view, forecast } = result;
    const facts = elementFacts(entry, Date.now(), {
      liveError: catalog.groupErrors.length ? catalog.groupErrors.join('; ') : null,
      pendingLive: catalog.pendingLive,
    });
    const originWord =
      facts.origin === 'live' ? 'LIVE' : facts.origin === 'cached' ? 'CACHED' : facts.origin === 'bundled' ? 'BUNDLED' : 'NO ELEMENTS';
    const head = `${entry.name} · ${originWord} · epoch ${facts.epochMs == null ? '—' : formatUtc(facts.epochMs)} · ${translate(lang, 'passAfter')} ${formatUtc(forecast.referenceMs)} · ${forecast.windowHours} h · ${translate(lang, 'geometric')}`;
    if (!forecast.passes.length) {
      els.passMeta.textContent = `${head}\n${translate(lang, 'noPass')}`;
      return;
    }
    const shownPasses = shown(forecast);
    els.passMeta.textContent = els.visibleOnly.checked
      ? `${head}\n${lang === 'zh' ? `只显示可能可见：${shownPasses.length}/${forecast.passes.length} 次。` : `Likely visible only: ${shownPasses.length} of ${forecast.passes.length} passes.`}`
      : head;
    const sky = forecast.mode === 'sky';
    shownPasses.forEach((pass, index) => {
      const card = document.createElement('article');
      card.className = 'pass';
      const title = document.createElement('h3');
      const flags = [
        pass.inProgress ? translate(lang, 'inProgress') : '',
        pass.kind === 'continuous' ? translate(lang, 'continuous') : '',
        pass.kind === 'clipped' && !pass.riseExact ? translate(lang, 'noRise') : '',
        pass.kind === 'clipped' && !pass.setExact ? translate(lang, 'noSet') : '',
      ].filter(Boolean);
      title.textContent = `${translate(lang, 'next')} ${index + 1}${flags.length ? ` · ${flags.join(' · ')}` : ''}`;
      card.append(title);
      const add = (name: string, ms: number | null) => {
        const row = document.createElement('div');
        row.className = 'pass-row';
        const label = document.createElement('span');
        label.textContent = name;
        const value = document.createElement('span');
        if (ms == null) value.textContent = '—';
        else {
          const formatted = formatInstant(ms, view.tz);
          value.textContent = view.tz && formatted.local ? `${formatted.local} · ${formatted.utc}` : formatted.utc;
        }
        row.append(label, value);
        card.append(row);
      };
      add(sky ? translate(lang, 'rise') : translate(lang, 'enters'), pass.riseMs);
      add(sky ? translate(lang, 'culmination') : translate(lang, 'closest'), pass.culminationMs);
      add(sky ? translate(lang, 'set') : translate(lang, 'leaves'), pass.setMs);
      const duration = document.createElement('div');
      duration.className = 'pass-row';
      duration.innerHTML = `<span>${translate(lang, 'duration')}</span><span>${pass.durationSec == null ? '—' : formatDuration(pass.durationSec, lang)}</span>`;
      const elevation = document.createElement('div');
      elevation.className = 'pass-row';
      elevation.innerHTML = `<span>${translate(lang, 'maxEl')}</span><span>${formatNumber(pass.maxElevationDeg, 1)}° · ${translate(lang, 'azimuth')} ${formatNumber(pass.azimuthDeg, 0)}°</span>`;
      const visibility = document.createElement('div');
      visibility.className = 'pass-row';
      const visText = pass.visibleLikely
        ? translate(lang, 'visibleLikely')
        : !pass.sunlit
          ? translate(lang, 'eclipsed')
          : translate(lang, 'daylight');
      visibility.innerHTML = `<span>${translate(lang, 'visibility')}</span><span>${visText} · ${lang === 'zh' ? '太阳高度' : 'sun'} ${formatNumber(pass.observerSunElDeg, 1)}°</span>`;
      card.append(duration, elevation, visibility);
      if (!sky) {
        const range = document.createElement('div');
        range.className = 'pass-row';
        range.innerHTML = `<span>${translate(lang, 'minRange')}</span><span>${formatNumber(pass.minGroundKm, 0)} km</span>`;
        card.append(range);
      }
      els.passList.append(card);
    });
    drawSkyChart(shownPasses[0] ?? null, view, sky);
  };

  const schedulePasses = () => {
    const token = ++passToken;
    prediction = null;
    cancelReminder();
    els.countdown.textContent = '';
    const site = observer;
    const view = placeOf();
    const entry = catalog.byId.get(selectedId);
    pendingPasses = !!(site && entry && catalog.satrecFor(entry.noradId));
    paintPasses();
    if (!site || !view || !entry || !pendingPasses || scrubbing) return;
    if (passTimer != null) window.clearTimeout(passTimer);
    passTimer = window.setTimeout(() => {
      passTimer = null;
      if (disposed || token !== passToken) return;
      const item = {
        noradId: entry.noradId,
        name: entry.name,
        origin: entry.origin,
        epochMs: entry.epochMs,
        omm: entry.omm,
      };
      const options = {
        observer: { latDeg: view.lat, lonDeg: view.lon, heightKm: view.heightKm },
        observerLabel: view.label,
        startMs: simMs,
        windowHours: Number(els.window.value) || 24,
        mode: els.modeRegion.checked ? 'region' as const : 'sky' as const,
        minElevationDeg: Number(els.minEl.value),
        radiusKm: Number(els.radius.value),
        lang,
      };
      ensureScreeningClient()
        .then((client) => client.forecast(item, options))
        .then((result) => result.forecast)
        .catch(() => (disposed || token !== passToken) ? null : loadPlanRunModule().then((m) => m.runForecast(item, options)))
        .catch(() => null)
        .then((forecast) => {
          if (disposed || token !== passToken) return;
          pendingPasses = false;
          if (forecast?.ok) prediction = { entry, site, view, options, forecast };
          paintPasses();
        });
    }, 60);
  };

  let visibleKey = '';
  let visibleCache: number[] = [];
  const visibleIds = (): number[] => {
    // Called every frame; rebuild only when catalog, selection, or groups change.
    const key = `${catalogGen}|${selectedId}|${[...enabled].sort().join(',')}`;
    if (key === visibleKey) return visibleCache;
    const ids: number[] = [];
    if (catalog.byId.has(25544)) ids.push(25544);
    if (selectedId && selectedId !== 25544 && catalog.byId.has(selectedId)) ids.push(selectedId);
    for (const entry of catalog.entries) {
      if (entry.noradId === 25544 || entry.noradId === selectedId) continue;
      if (entry.group === 'starlink') continue;
      if (!enabled.has(entry.group)) continue;
      ids.push(entry.noradId);
    }
    visibleKey = key;
    visibleCache = ids;
    return ids;
  };

  let lastGmstMs = NaN;
  let lastGmst = 0;
  const propOne = (id: number, date: Date) => {
    const satrec = catalog.satrecFor(id);
    if (!satrec) {
      states.delete(id);
      return;
    }
    const ms = date.getTime();
    if (ms !== lastGmstMs) {
      lastGmstMs = ms;
      lastGmst = gstime(date);
    }
    const state = propagateState(satrec, date, lastGmst);
    if (state) states.set(id, state);
    else states.delete(id);
  };

  const currentFiltered = () => {
    const rangeValue = (input: HTMLInputElement) => {
      const value = Number(input.value);
      return input.value.trim() && Number.isFinite(value) ? value : null;
    };
    const ranges = {
      altMinKm: rangeValue(els.altMin),
      altMaxKm: rangeValue(els.altMax),
      incMinDeg: rangeValue(els.incMin),
      incMaxDeg: rangeValue(els.incMax),
    };
    const key = `${catalogGen}|${els.search.value}|${[...enabled].sort().join(',')}|${JSON.stringify(ranges)}|${els.watchOnly.checked ? watchlist.join(',') : ''}|${els.sortBy.value}|${els.regime.value}`;
    if (key !== filterKey) {
      filterKey = key;
      filteredCache = filterSatellites(catalog.entries, els.search.value, enabled, ranges, els.sortBy.value as CatalogSort, els.regime.value as OrbitRegime);
      if (!els.search.value.trim()) filteredCache = filteredCache.filter((entry) => entry.group !== 'starlink');
      if (els.watchOnly.checked) filteredCache = filteredCache.filter((entry) => watchlist.includes(entry.noradId));
    }
    return filteredCache;
  };

  const paintList = () => {
    const filtered = currentFiltered();
    const batch = catalog.entries.length > 2500 ? ` · ${translate(lang, 'batching')}` : '';
    const pending = catalog.pendingLive ? ' · CelesTrak…' : '';
    els.listMeta.textContent = `${filtered.length} ${translate(lang, 'shown')} / ${catalog.entries.length} ${translate(lang, 'satellites')}${pending}${batch}`;
    const rowH = 34;
    const scroll = els.listScroll.scrollTop;
    const viewH = els.listScroll.clientHeight || 400;
    const start = Math.max(0, Math.floor(scroll / rowH) - 3);
    const end = Math.min(filtered.length, Math.ceil((scroll + viewH) / rowH) + 3);
    els.listSpacer.style.height = `${filtered.length * rowH}px`;
    els.listRows.style.transform = `translateY(${start * rowH}px)`;
    els.listRows.replaceChildren();
    for (let i = start; i < end; i += 1) {
      const entry = filtered[i];
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `row${entry.noradId === selectedId ? ' selected' : ''}`;
      button.dataset.norad = String(entry.noradId);
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = entry.name;
      const id = document.createElement('span');
      id.className = 'id num';
      id.textContent = String(entry.noradId);
      const star = document.createElement('span');
      star.className = 'star';
      star.dataset.star = String(entry.noradId);
      star.title = lang === 'zh' ? '收藏/取消收藏' : 'Watch/unwatch';
      star.textContent = watchlist.includes(entry.noradId) ? '★' : '☆';
      button.append(name, id, star);
      els.listRows.append(button);
    }
  };

  const paintGroups = () => {
    const groups = [...new Set(catalog.entries.map((entry) => entry.group))].sort();
    const sig = groups.join('|');
    for (const group of groups) {
      if (!enabled.has(group) && !disabled.has(group)) enabled.add(group);
    }
    if (sig === groupSig) {
      els.groups.querySelectorAll<HTMLInputElement>('input').forEach((input) => {
        const group = input.parentElement?.dataset.group;
        if (group) input.checked = enabled.has(group);
      });
      return;
    }
    groupSig = sig;
    els.groups.replaceChildren();
    for (const group of groups) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = enabled.has(group);
      input.addEventListener('change', () => {
        if (input.checked) {
          enabled.add(group);
          disabled.delete(group);
        } else {
          enabled.delete(group);
          disabled.add(group);
        }
        covered = false;
        paintList();
      });
      label.dataset.group = group;
      label.append(input, document.createTextNode(` ${group}`));
      els.groups.append(label);
    }
  };

  const paintMetrics = (date: Date) => {
    const entry = catalog.byId.get(selectedId);
    const state = states.get(selectedId);
    if (!entry) {
      els.satName.textContent = translate(lang, 'selectPrompt');
      els.satId.textContent = '';
      return;
    }
    els.satName.textContent = entry.name;
    els.satId.textContent = `${entry.objectId} · NORAD ${entry.noradId} · ${entry.group} · ${entry.origin}`;
    const meanMotion = asNumber(entry.omm.MEAN_MOTION);
    const ecc = asNumber(entry.omm.ECCENTRICITY);
    const incl = asNumber(entry.omm.INCLINATION);
    const mean = meanElements(meanMotion, ecc);
    els.alt.textContent = state ? `${formatNumber(state.altKm, 1)} km` : translate(lang, 'decayed');
    els.spd.textContent = state ? `${formatNumber(state.speedKms, 3)} km/s` : '—';
    els.inc.textContent = `${formatNumber(incl, 3)}°`;
    els.per.textContent = `${formatNumber(periodMinutes(meanMotion), 2)} min`;
    els.lat.textContent = state ? `${formatNumber(state.latDeg, 3)}°` : '—';
    els.lon.textContent = state ? `${formatNumber(state.lonDeg, 3)}°` : '—';
    els.apo.textContent = `${formatNumber(mean.apoKm, 1)} km`;
    const risk = decayRisk(mean.periKm);
    els.peri.textContent = `${formatNumber(mean.periKm, 1)} km${risk === 'low' ? '' : ` · ${translate(lang, risk === 'high' ? 'decayHigh' : 'decayElevated')}`}`;
    els.ecc.textContent = formatNumber(ecc, 7);
    const sunSatrec = catalog.satrecFor(selectedId);
    const sunPv = sunSatrec ? propagate(sunSatrec, date) : null;
    els.sun.textContent = sunPv && typeof sunPv.position === 'object'
      ? isSunlit(sunPv.position, sunDirectionEci(date))
        ? translate(lang, 'sunlitNow')
        : translate(lang, 'eclipsed')
      : '—';
    els.epoch.textContent = formatUtc(entry.epochMs);
    const ageH = (Date.now() - entry.epochMs) / 3_600_000;
    els.age.textContent = formatAge(ageH, lang);
    const view = placeOf();
    const satrec = catalog.satrecFor(selectedId);
    if (view && satrec) {
      const look = lookAt(satrec, date, { latDeg: view.lat, lonDeg: view.lon, heightKm: view.heightKm });
      if (look) {
        const mask = Number(els.minEl.value);
        const above = look.elDeg >= mask;
        els.look.textContent = `${above ? translate(lang, 'inView') : translate(lang, 'below')} · ${translate(lang, 'elevation')} ${formatNumber(look.elDeg, 1)}° · ${translate(lang, 'azimuth')} ${formatNumber(look.azDeg, 0)}° · ${translate(lang, 'range')} ${formatNumber(look.rangeKm, 0)} km · ${translate(lang, 'ground')} ${formatNumber(look.groundKm, 0)} km`;
      } else els.look.textContent = translate(lang, 'decayed');
    } else els.look.textContent = '';
  };

  const updateTracks = (date: Date) => {
    if (!earth) return;
    const entry = catalog.byId.get(selectedId);
    const satrec = entry ? catalog.satrecFor(selectedId) : null;
    if (!entry || !satrec) {
      earth.setTracks(null);
      earth.setGroundProjection([], null);
      earth.setCompareTracks([]);
      trackKey = '';
      return;
    }
    const key = `${selectedId}:${Math.round(simMs / 1000)}`;
    const now = performance.now();
    if (key === trackKey) return;
    if (trackKey.startsWith(`${selectedId}:`) && now - trackAt < 350) return;
    const period = periodMinutes(asNumber(entry.omm.MEAN_MOTION));
    const paths = sampleOrbit(satrec, date, Number.isFinite(period) ? period : 90);
    earth.setTracks(paths);
    const projection = groundProjection(satrec, date, 20, 70);
    earth.setGroundProjection(projection.segments, projection.nadir);
    const extra = pinned
      .filter((id) => id !== selectedId)
      .map((id, index) => {
        const pinnedEntry = catalog.byId.get(id);
        if (!pinnedEntry) return null;
        const track = groundProjection(satrecFromOmm(pinnedEntry.omm), date, 15, 50);
        return { color: compareColors[index % compareColors.length], segments: track.segments };
      })
      .filter((track): track is { color: number; segments: typeof projection.segments } => !!track);
    earth.setCompareTracks(extra);
    trackKey = key;
    trackAt = now;
  };

  const labels = (date: Date) => {
    if (!earth) return;
    const iss = states.get(25544);
    const issEntry = catalog.byId.get(25544);
    if (iss && issEntry) {
      const age = formatAge((Date.now() - issEntry.epochMs) / 3_600_000, lang);
      earth.setLabel(
        'iss',
        `${issEntry.name}\n${issEntry.noradId}\n${formatUtc(date.getTime())}\n${issEntry.origin.toUpperCase()} · ${age}`,
        iss.latDeg,
        iss.lonDeg,
        iss.altKm,
      );
    } else earth.setLabel('iss', null);
    if (selectedId !== 25544) {
      const state = states.get(selectedId);
      const entry = catalog.byId.get(selectedId);
      if (state && entry) {
        earth.setLabel('selected', `${entry.name}\n${entry.noradId}\n${formatUtc(date.getTime())}`, state.latDeg, state.lonDeg, state.altKm);
      } else earth.setLabel('selected', null);
    } else earth.setLabel('selected', null);
  };

  const ensureSpan = () => {
    const maxSpan = 14 * 24 * 3600 * 1000;
    while ((simMs < centerMs - spanMs || simMs > centerMs + spanMs) && spanMs < maxSpan) spanMs *= 1.6;
    if (simMs < centerMs - spanMs || simMs > centerMs + spanMs) centerMs = simMs;
  };
  const timeToSlider = (t: number) => {
    const p = (t - (centerMs - spanMs)) / (2 * spanMs);
    return Math.min(10000, Math.max(0, Math.round(p * 10000)));
  };

  const showSuggestions = (items: Suggestion[]) => {
    suggestions = items;
    highlight = 0;
    els.suggest.replaceChildren();
    if (!items.length) {
      els.suggest.hidden = true;
      return;
    }
    items.forEach((item, index) => {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = index === 0 ? 'active' : '';
      if (item.kind === 'city') {
        button.textContent = `${item.city.name} · ${item.city.country} · ${item.city.lat.toFixed(2)}, ${item.city.lon.toFixed(2)}`;
      } else {
        button.textContent = `${item.place.label} · OSM`;
      }
      button.addEventListener('click', () => chooseSuggestion(item));
      li.append(button);
      els.suggest.append(li);
    });
    els.suggest.hidden = false;
  };

  // Searching alone is not a selection. A GPS request or a confirmed choice
  // supersedes both older lookups, even if a new GPS request later fails.
  let gpsRequest = 0;
  let cityRequest = 0;
  const startSiteChoice = () => {
    ++cityRequest;
    els.cityNote.textContent = '';
    return ++gpsRequest;
  };

  const chooseSuggestion = (item: Suggestion) => {
    startSiteChoice();
    els.suggest.hidden = true;
    if (item.kind === 'city') {
      observer = { kind: 'city', city: item.city };
      els.city.value = item.city.name;
    } else {
      let tz: string | null = null;
      let tzNote = translate(lang, 'noTz');
      if (cityIndex) {
        const near = nearestCity(cityIndex, item.place.lat, item.place.lon, 400);
        if (near) {
          tz = near.city.tz;
          tzNote = `${translate(lang, 'tzFrom')} ${near.city.name} (${near.km.toFixed(0)} ${translate(lang, 'kmAway')})`;
        }
      }
      observer = {
        kind: 'osm',
        label: item.place.label,
        lat: item.place.lat,
        lon: item.place.lon,
        osmId: item.place.osmId,
        tz,
        tzNote,
      };
      els.city.value = item.place.label;
    }
    paintResolved();
    schedulePasses();
  };

  const tonight = createLazyTonight({
    language: () => lang,
    place: placeOf,
    weatherCity: () => observer?.kind === 'city'
      ? { lat: observer.city.lat, lon: observer.city.lon, tz: observer.city.tz }
      : null,
    search: (query) => {
      if (!cityIndex) return null;
      const match = resolveLocal(cityIndex, query);
      if (match.chosen) return [match.chosen];
      if (match.options.length) return match.options.slice(0, 8);
      return suggestCities(cityIndex, query, 8);
    },
    choose: (city) => chooseSuggestion({ kind: 'city', city }),
    entries: () => catalog.entries,
    current: () => selectedId,
    forecast: async (item, options) => {
      try {
        return (await (await ensureScreeningClient()).forecast(item, options)).forecast;
      } catch {
        const { runForecast } = await loadPlanRunModule();
        return runForecast(item, options);
      }
    },
    track: (row, place, window) => {
      const satellite = catalog.byId.get(row.noradId);
      // Do not combine a cached forecast with a newer element set that
      // may have different pass times after a background catalog refresh.
      if (!satellite || satellite.epochMs !== row.epochMs) return null;
      const satrec = catalog.satrecFor(row.noradId);
      return satrec ? sampleSkyTrack(satrec, { latDeg: place.lat, lonDeg: place.lon, heightKm: place.heightKm }, row.pass, window) : null;
    },
    point: (row, place, at) => {
      const entry = catalog.byId.get(row.noradId);
      if (!entry || entry.epochMs !== row.epochMs) return null;
      const satrec = catalog.satrecFor(row.noradId);
      const current = satrec ? lookAt(satrec, new Date(at), { latDeg: place.lat, lonDeg: place.lon, heightKm: place.heightKm }) : null;
      return current ? { tMs: current.tMs, azDeg: current.azDeg, elDeg: current.elDeg, favorable: current.sunlit && current.observerSunElDeg < -6 } : null;
    },
    preview: (id, peak, place) => {
      selectedId = id;
      playing = false;
      followNow = false;
      simMs = peak;
      trackKey = '';
      lastHistoryKey = '';
      covered = false;
      ensureSpan();
      els.viewGlobe.click();
      earth?.focus(place.lat, place.lon);
      propOne(id, new Date(peak));
      paintList();
      paintChrome();
      paintMetrics(new Date(peak));
      ensureSatcat();
      schedulePasses();
      const stage = must('stage');
      stage.scrollIntoView({ block: 'center' });
      els.viewGlobe.focus({ preventScroll: true });
    },
  });

  const commitCity = async (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    const request = ++cityRequest;
    const readyIndex = cityIndex ?? (await ensureCities());
    if (request !== cityRequest) return;
    if (!readyIndex) {
      return;
    }
    const local = resolveLocal(readyIndex, trimmed);
    if (local.status === 'unique' && local.chosen) {
      observer = { kind: 'city', city: local.chosen };
      els.suggest.hidden = true;
      startSiteChoice();
      paintResolved();
      schedulePasses();
      return;
    }
    if (local.status === 'ambiguous') {
      showSuggestions(local.options.map((city) => ({ kind: 'city', city })));
      els.cityNote.textContent = translate(lang, 'ambiguous');
      return;
    }
    const localSuggestions = suggestCities(readyIndex, trimmed, 6);
    if (localSuggestions.length === 1) {
      observer = { kind: 'city', city: localSuggestions[0] };
      els.suggest.hidden = true;
      startSiteChoice();
      paintResolved();
      schedulePasses();
      return;
    }
    if (localSuggestions.length > 1) {
      showSuggestions(localSuggestions.map((city) => ({ kind: 'city', city })));
      els.cityNote.textContent = translate(lang, 'chooseList');
      return;
    }
    try {
      const places = await searchNominatim(trimmed);
      if (request !== cityRequest) return;
      if (!places.length) {
        els.cityNote.textContent = observer
          ? `${translate(lang, 'unresolved')} ${translate(lang, 'keptPrevious')}`
          : `${translate(lang, 'unresolved')} ${translate(lang, 'onlineEmpty')}`;
        els.suggest.hidden = true;
        return;
      }
      if (places.length === 1) {
        chooseSuggestion({ kind: 'osm', place: places[0] });
        return;
      }
      showSuggestions(places.map((place) => ({ kind: 'osm', place })));
      els.cityNote.textContent = translate(lang, 'ambiguous');
    } catch (error) {
      if (request !== cityRequest) return;
      els.cityNote.textContent = `${translate(lang, 'onlineFail')}: ${error instanceof Error ? error.message : 'error'}. ${translate(lang, 'unresolved')}`;
    }
  };

  const timezoneFor = (lat: number, lon: number): { tz: string | null; tzNote: string } => {
    if (!cityIndex) return { tz: null, tzNote: translate(lang, 'noTz') };
    const near = nearestCity(cityIndex, lat, lon, 400);
    if (!near) return { tz: null, tzNote: translate(lang, 'noTz') };
    return {
      tz: near.city.tz,
      tzNote: `${translate(lang, 'tzFrom')} ${near.city.name} (${near.km.toFixed(0)} ${translate(lang, 'kmAway')})`,
    };
  };

  els.listScroll.addEventListener('scroll', () => paintList());
  els.listRows.addEventListener('click', (event) => {
    const star = (event.target as HTMLElement).closest<HTMLElement>('[data-star]');
    if (star?.dataset.star) {
      watchlist = toggleWatchlist(watchlist, Number(star.dataset.star));
      savePrefs();
      paintList();
      return;
    }
    const row = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-norad]');
    if (!row?.dataset.norad) return;
    selectedId = Number(row.dataset.norad);
    trackKey = '';
    lastHistoryKey = '';
    paintList();
    ensureSatcat();
    schedulePasses();
  });
  els.search.addEventListener('input', () => paintList());
  els.watchOnly.addEventListener('change', () => paintList());
  els.sortBy.addEventListener('change', () => paintList());
  els.regime.addEventListener('change', () => paintList());
  els.catalogCsv.addEventListener('click', async () => {
    try {
      const { catalogToCsv } = await loadCsvModule();
      const blob = new Blob([catalogToCsv(currentFiltered())], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'orbit-watch-catalog.csv';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      els.layerNote.textContent = lang === 'zh' ? 'CSV 导出模块加载失败，请重试。' : 'CSV export module failed to load. Click again to retry.';
    }
  });
  let lastIp: IpLocation | null | undefined;
  const paintIp = async () => {
    const loc = await fetchIpLocation();
    lastIp = loc;
    if (!loc) {
      els.ipInfo.textContent = translate(lang, 'ipFailed');
      return;
    }
    const place = [loc.city, loc.region, loc.country].filter(Boolean).join(', ');
    els.ipInfo.textContent = `${loc.ip} · ${place} · ${loc.lat.toFixed(4)}, ${loc.lon.toFixed(4)}`;
    els.ipInfo.title = lang === 'zh'
      ? '当前出口 IP 及其大致位置（开代理/VPN 时为节点位置，非 GPS）；点击设为观测点并刷新'
      : 'Current exit IP and approximate location (proxy/VPN node when active, not GPS); click to set as observer and refresh';
  };
  els.ipInfo.addEventListener('click', () => {
    if (lastIp) {
      els.coordLat.value = lastIp.lat.toFixed(4);
      els.coordLon.value = lastIp.lon.toFixed(4);
      els.coordGo.click();
    }
    void paintIp();
  });
  let clockDateKey = '';
  let clockDateText = '';
  let clockDateFmt: Intl.DateTimeFormat | null = null;
  let clockFmtLocale = '';
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const paintClock = () => {
    const now = new Date();
    const locale = lang === 'zh' ? 'zh-CN' : lang;
    const dateKey = `${locale}:${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
    if (dateKey !== clockDateKey) {
      if (locale !== clockFmtLocale || !clockDateFmt) {
        clockFmtLocale = locale;
        clockDateFmt = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', weekday: 'short' });
      }
      clockDateKey = dateKey;
      clockDateText = clockDateFmt.format(now);
    }
    els.wallClock.textContent = `${clockDateText} ${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())} · UTC ${pad2(now.getUTCHours())}:${pad2(now.getUTCMinutes())}:${pad2(now.getUTCSeconds())}`;
  };
  paintClock();
  const clockTimer = window.setInterval(paintClock, 1000);
  void paintIp();
  const ipTimer = window.setInterval(() => void paintIp(), 60_000);
  let highQuality = false;
  let modelOn = true;
  let cloudsOn = true;
  let labelsOn = true;
  const loadKp = async () => {
    try {
      const response = await fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json', {
        signal: AbortSignal.timeout(15_000),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
      if (!response.ok) throw Error(`Kp HTTP ${response.status}`);
      const rows: unknown = await response.json();
      if (!Array.isArray(rows) || rows.length === 0) throw Error('Invalid Kp rows');
      const last = rows[rows.length - 1];
      const kp = Number(last?.Kp);
      if (last?.Kp == null || !Number.isFinite(kp) || kp < 0 || kp > 9) throw Error('Invalid Kp');
      // NOAA geomagnetic storm levels. Keep the combined G3+ display.
      const level = kp >= 7 ? 'G3+ storm' : kp >= 6 ? 'G2 storm' : kp >= 5 ? 'G1 storm' : kp >= 4 ? 'active' : 'quiet';
      els.kpInfo.textContent = `Kp ${kp.toFixed(1)} · ${level}`;
    } catch { els.kpInfo.textContent = 'Kp —'; }
  };
  void loadKp();
  const kpTimer = window.setInterval(() => void loadKp(), 30 * 60 * 1000);
  let radarOn = false;
  const radarPanel = must<HTMLElement>('radar-note');
  const radarRetry = must<HTMLButtonElement>('radar-retry');
  let radarRequest: AbortController | undefined;
  let radarState = '';
  let radarTime = 0;
  let radarTimer = 0;
  const paintRadar = () => {
    radarPanel.hidden = !radarOn;
    if (!radarOn) return;
    const zh = lang === 'zh';
    const stale = radarTime && Date.now() - radarTime >= RADAR_STALE_MS;
    const text = radarState === 'globe' ? (zh ? '请切回三维地球查看雷达' : 'Switch to Globe for radar')
      : radarState === 'unsupported' ? (zh ? '雷达需要 WebGL' : 'Radar requires WebGL')
      : radarState === 'failed' ? (zh ? '雷达或覆盖图不可用' : 'Radar or coverage unavailable')
      : !radarTime ? (zh ? '正在加载雷达…' : 'Loading radar…')
      : (zh ? '雷达合成帧 ' : 'Radar frame ') + formatUtc(radarTime) + (stale ? (zh ? ' · 已过时' : ' · Stale') : '');
    must('radar-status').textContent = text;
    must('radar-key').textContent = !radarTime ? '' : zh
      ? '彩色为降水回波，斜纹为常规覆盖外，其余未报回波。仅供学习，非预报或安全指引。'
      : 'Color shows echoes. Stripes mark areas outside typical coverage. Elsewhere no echo reported. No forecast or safety use.';
    must('radar-credit').textContent = zh ? '天气数据来自 RainViewer' : 'Weather data by RainViewer';
    radarRetry.hidden = radarState !== 'failed' && !stale;
    radarRetry.textContent = zh ? (stale ? '刷新' : '重试') : stale ? 'Refresh' : 'Retry';
  };
  const syncRadar = (retry = false) => {
    const mode = !radarOn ? '' : !earth ? 'unsupported' : mapOn || lunarMode() !== 'globe' ? 'globe' : 'load';
    if (!retry && (mode === radarState || (mode === 'load' && radarState === 'failed'))) return;
    radarState = mode;
    radarTime = 0;
    clearTimeout(radarTimer);
    radarRequest?.abort();
    radarRequest = undefined;
    earth?.setRadar();
    paintRadar();
    if (mode !== 'load') return;
    const request = radarRequest = new AbortController();
    radarTimer = window.setTimeout(() => request.abort(), 25_000);
    void loadRadarModule().then(({ loadRadar }) => loadRadar(request.signal)).then(layer => {
      if (disposed || request !== radarRequest) return layer.dispose();
      clearTimeout(radarTimer);
      earth!.setRadar(layer);
      radarTime = layer.time;
      paintRadar();
      const delay = radarTime + RADAR_STALE_MS - Date.now();
      if (delay > 0) radarTimer = window.setTimeout(paintRadar, delay + 100);
    }).catch(() => {
      if (disposed || request !== radarRequest) return;
      clearTimeout(radarTimer);
      request.abort();
      radarState = 'failed';
      paintRadar();
    });
  };
  radarRetry.addEventListener('click', () => {
    document.querySelector<HTMLButtonElement>('[data-layer=radar]')!.focus({ preventScroll: true });
    syncRadar(true);
  });
  let contextLost = false;
  function pointFeed(key: Feed) {
    const note = must<HTMLElement>(key + '-note');
    let mode = '';
    let request: AbortController | undefined;
    let timer = 0;
    let staleTimer = 0;
    let failure = '';
    let snapshot: { time?: number; valid?: number; staleAt: number; count: number } | undefined;
    const paint = () => {
      note.hidden = !mode;
      if (!mode) { note.textContent = ''; return; }
      const zh = lang === 'zh';
      const title = key === 'quakes' ? (zh ? 'USGS 近7天 M4.5+' : 'USGS · 7 days M4.5+')
        : key === 'flights' ? (zh ? 'OpenSky 空中航班' : 'OpenSky · Airborne')
        : zh ? 'NOAA SWPC · OVATION 预报 ≥12' : 'NOAA SWPC · OVATION forecast ≥12';
      let detail = mode === 'unsupported' ? (zh ? '需要 WebGL' : 'Requires WebGL')
        : mode === 'globe' ? (zh ? '请切回三维地球' : 'Switch to Globe')
        : failure ? (failure === 'unknown' ? '' : failure + ' · ')
          + (zh ? '不可用，关闭再开启可重试' : 'Unavailable · Toggle off and on to retry')
        : zh ? '加载中…' : 'Loading…';
      const stale = snapshot && Date.now() >= snapshot.staleAt;
      if (snapshot) {
        const stamp = (ms?: number) => ms ? formatUtc(ms) : zh ? '时间未知' : 'time unknown';
        const { time, valid, count } = snapshot;
        detail = count ? (zh ? `已绘制 ${count} 点` : `${count} plotted`) : zh ? '本层无可绘制点' : 'No matching points';
        if (stale) detail += zh ? ' · 已过时' : ' · Stale';
        if (key === 'quakes') detail += (zh ? ' · 数据生成 ' : ' · Feed generated ') + stamp(time);
        if (key === 'flights') detail += (zh ? ' · 快照 ' : ' · Snapshot ') + stamp(time)
          + (zh ? '（位置可能更早）' : ' (positions may be older)');
        if (key === 'aurora') detail += (zh ? ' · 输入观测 ' : ' · Input observed ') + stamp(time)
          + (zh ? ' · 预报有效 ' : ' · Forecast valid ') + stamp(valid);
      }
      note.classList.toggle('warn', !!failure || !!stale);
      note.textContent = title + ' · ' + detail;
    };
    const sync = (refresh = false) => {
      const next = !feed.on ? '' : !earth || contextLost ? 'unsupported'
        : mapOn || lunarMode() !== 'globe' ? 'globe' : 'load';
      if (!refresh && mode === next) return;
      // Defer polling behind opaque views. Return via the normal layer paint.
      if (next === 'load' && (document.hidden || solarViewer.isOpen() || modelViewer.isOpen() ||
          surfaceImagery.isOpen() || tonight.isOpen() || tonight.isStandaloneListOpen())) {
        mode = 'paused';
        return;
      }
      mode = next;
      clearTimeout(staleTimer);
      clearTimeout(timer);
      request?.abort();
      request = undefined;
      snapshot = undefined;
      failure = '';
      earth?.setFeedPoints(key);
      paint();
      if (mode !== 'load') return;
      const current = request = new AbortController();
      const fail = (error?: unknown) => {
        if (current !== request) return;
        clearTimeout(timer);
        request = undefined;
        current.abort();
        // Only expose HTTP status when the browser actually supplied one.
        failure = error instanceof Error && /^HTTP \d{3}$/.test(error.message) ? error.message : 'unknown';
        paint();
      };
      timer = window.setTimeout(fail, 15000);
      void loadPointFeedsModule().then(({ loadFeed }) => loadFeed(key, current.signal)).then(({ points, ...times }: { points: FeedPoint[]; time?: number; valid?: number; staleAt: number }) => {
        // A previous on/off cycle must never write into a newer one.
        if (disposed || current !== request) return;
        clearTimeout(timer);
        earth!.setFeedPoints(key, points);
        request = undefined;
        snapshot = { ...times, count: points.length };
        paint();
        const delay = times.staleAt - Date.now();
        const interval = key === 'flights' ? 60000 : 600000;
        if (delay > 0 && delay < interval) staleTimer = window.setTimeout(paint, delay + 50);
        timer = window.setTimeout(() => sync(true), interval);
      }).catch(fail);
    };
    const dispose = () => {
      clearTimeout(staleTimer);
      clearTimeout(timer);
      request?.abort();
      request = undefined;
    };
    const feed = { on: false, paint, sync, dispose };
    return feed;
  }
  const pointLayers = {
    quakes: pointFeed('quakes'), flights: pointFeed('flights'), aurora: pointFeed('aurora'),
  };
  const feedList = Object.values(pointLayers);
  const syncFeeds = () => feedList.forEach(feed => { if (feed.on) feed.sync(); });
  must('globe').addEventListener('webglcontextlost', () => { contextLost = true; syncFeeds(); });
  must('globe').addEventListener('webglcontextrestored', () => { contextLost = false; syncFeeds(); });
  let graticuleOn = true;
  let starsOn = true;
  let atmosOn = true;
  let moonOn = true;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const applyRotation = (on: boolean) => {
    els.autoRotate.checked = on;
    earth?.setAutoRotate(on);
  };
  let savedRotation = false;
  try {
    if (localStorage.getItem('orbit-watch-model') === 'off') {
      modelOn = false;
      earth?.setModelVisible(false);
    }
    if (localStorage.getItem('orbit-watch-clouds') === 'off') {
      cloudsOn = false;
      earth?.setCloudsVisible(false);
    }
    if (localStorage.getItem('orbit-watch-atmos') === 'off') {
      atmosOn = false;
      earth?.setAtmosVisible(false);
    }
    if (localStorage.getItem('orbit-watch-stars') === 'off') {
      starsOn = false;
      earth?.setStarsVisible(false);
    }
    if (localStorage.getItem('orbit-watch-graticule') === 'off') {
      graticuleOn = false;
      earth?.setGraticuleVisible(false);
    }
    if (localStorage.getItem('orbit-watch-moon') === 'off') {
      moonOn = false;
      earth?.setMoonVisible(false);
    }
    savedRotation = localStorage.getItem('orbit-watch-rotate') === 'on';
  } catch {
    // storage unavailable
  }
  applyRotation(savedRotation && !reducedMotion.matches);
  // Only an explicit choice can start motion again or change the saved preference.
  reducedMotion.addEventListener('change', ({ matches }) => {
    if (matches) applyRotation(false);
  });
  els.autoRotate.addEventListener('change', () => {
    const on = els.autoRotate.checked;
    applyRotation(on);
    try { localStorage.setItem('orbit-watch-rotate', on ? 'on' : 'off'); } catch { /* storage unavailable */ }
  });
  const syncLayers = () => {
    const state: Record<string, boolean> = {
      labels: labelsOn, radar: radarOn, quakes: pointLayers.quakes.on, flights: pointLayers.flights.on,
      aurora: pointLayers.aurora.on, clouds: cloudsOn, stars: starsOn, graticule: graticuleOn,
    };
    document.querySelectorAll<HTMLButtonElement>('.layer-btn[data-layer]').forEach((btn) => {
      const active = Boolean(state[btn.dataset.layer ?? '']);
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  };
  const toggleLayer = (name: string) => {
    if (name === 'labels') { labelsOn = !labelsOn; earth?.setLabelsVisible(labelsOn); }
    if (name === 'radar') { radarOn = !radarOn; syncRadar(); }
    if (name === 'quakes' || name === 'flights' || name === 'aurora') {
      const feed = pointLayers[name];
      feed.on = !feed.on;
      feed.sync();
    }
    if (name === 'clouds') { cloudsOn = !cloudsOn; earth?.setCloudsVisible(cloudsOn); }
    if (name === 'stars') { starsOn = !starsOn; earth?.setStarsVisible(starsOn); }
    if (name === 'graticule') { graticuleOn = !graticuleOn; earth?.setGraticuleVisible(graticuleOn); }
    syncLayers();
  };
  document.querySelectorAll<HTMLButtonElement>('.layer-btn[data-layer]').forEach((btn) => {
    btn.addEventListener('click', () => toggleLayer(btn.dataset.layer ?? ''));
  });
  syncLayers();
  const applyQuality = () => {
    earth?.setQuality(highQuality);
    els.qualityToggle.textContent = highQuality ? '4K ✓' : '4K';
    els.qualityToggle.classList.toggle('ok', highQuality);
    try {
      localStorage.setItem('orbit-watch-quality', highQuality ? '4k' : 'auto');
    } catch {
      // storage unavailable
    }
  };
  els.qualityToggle.addEventListener('click', () => {
    highQuality = !highQuality;
    applyQuality();
  });
  try {
    if (localStorage.getItem('orbit-watch-quality') === '4k') {
      highQuality = true;
      applyQuality();
    }
  } catch {
    // storage unavailable
  }
  els.themeToggle.addEventListener('click', () => {
    theme = theme === 'glass' ? 'solid' : 'glass';
    applyTheme();
    savePrefs();
  });
  applyTheme();
  els.prefsExport.addEventListener('click', () => {
    const coords = observer?.kind === 'coords'
      ? { lat: observer.lat, lon: observer.lon, heightM: observer.heightM }
      : null;
    const blob = new Blob(
      [serializePrefs({ watchlist, pinned, coords, visibleOnly: els.visibleOnly.checked, theme })],
      { type: 'application/json;charset=utf-8' },
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'orbit-watch-settings.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  let prefsImportToken = 0;
  els.prefsImport.addEventListener('click', () => els.prefsFile.click());
  els.prefsFile.addEventListener('change', () => {
    const file = els.prefsFile.files?.[0];
    els.prefsFile.value = '';
    if (!file) return;
    const token = ++prefsImportToken;
    void file.text().then((text) => {
      if (token !== prefsImportToken) return;
      const prefs = parsePrefs(text, reason => {
        els.listMeta.textContent = reason === 'version'
          ? (lang === 'zh' ? '导入失败：设置文件版本无效或不受支持。' : 'Import failed: invalid or unsupported settings version.')
          : (lang === 'zh' ? '导入失败：不是 ORBIT WATCH 设置文件。' : 'Import failed: not an ORBIT WATCH settings file.');
      });
      if (!prefs) return;
      watchlist = prefs.watchlist;
      pinned = prefs.pinned;
      els.visibleOnly.checked = prefs.visibleOnly;
      theme = prefs.theme;
      applyTheme();
      if (prefs.coords) {
        startSiteChoice();
        els.coordLat.value = String(prefs.coords.lat);
        els.coordLon.value = String(prefs.coords.lon);
        els.coordH.value = String(prefs.coords.heightM);
        observer = { kind: 'coords', lat: prefs.coords.lat, lon: prefs.coords.lon, heightM: prefs.coords.heightM, tz: null, tzNote: '' };
      }
      savePrefs();
      paintList();
      paintResolved();
      schedulePasses();
    }, () => {
      if (token !== prefsImportToken) return;
      els.listMeta.textContent = lang === 'zh' ? '导入失败：无法读取设置文件。' : 'Import failed: could not read the settings file.';
    });
  });
  for (const input of [els.altMin, els.altMax, els.incMin, els.incMax]) {
    input.addEventListener('input', () => paintList());
  }
  els.searchRemote.addEventListener('click', async () => {
    const query = els.search.value.trim();
    if (!query) return;
    els.loadNote.textContent = translate(lang, 'loadingGroup');
    try {
      const count = await catalog.searchRemote(query);
      els.loadNote.textContent = count ? '' : translate(lang, 'remoteEmpty');
      if (/^\d+$/.test(query) && catalog.byId.has(Number(query)) && selectedId !== Number(query)) {
        selectedId = Number(query);
        paintList();
        schedulePasses();
      }
    } catch (error) {
      els.loadNote.textContent = `${translate(lang, 'remoteFail')}: ${error instanceof Error ? error.message : 'error'}`;
    }
  });
  els.refresh.addEventListener('click', () => {
    void catalog.refresh();
  });
  els.addGroup.addEventListener('change', async () => {
    const group = els.addGroup.value;
    els.addGroup.value = '';
    if (!group) return;
    if (group === 'starlink' || group === 'active') els.loadNote.textContent = translate(lang, 'batching');
    else els.loadNote.textContent = translate(lang, 'loadingGroup');
    try {
      await catalog.addGroup(group);
      els.loadNote.textContent = group === 'starlink' || group === 'active' ? translate(lang, 'batching') : '';
    } catch (error) {
      els.loadNote.textContent = `${translate(lang, 'groupFail')}: ${error instanceof Error ? error.message : 'error'}`;
    }
  });
  els.focusSat.addEventListener('click', () => {
    const state = states.get(selectedId);
    if (state) earth?.focus(state.latDeg, state.lonDeg);
    paintLunar();
  });
  els.focusCity.addEventListener('click', () => {
    const view = placeOf();
    if (view) earth?.focus(view.lat, view.lon, 1.05);
    paintLunar();
  });
  els.city.addEventListener('input', () => {
    if (!cityIndex) {
      const typed = els.city.value;
      void ensureCities().then((loaded) => {
        if (loaded && els.city.value === typed && typed.trim()) {
          showSuggestions(suggestCities(loaded, typed, 8).map((city) => ({ kind: 'city', city })));
        }
      });
      return;
    }
    showSuggestions(suggestCities(cityIndex, els.city.value, 8).map((city) => ({ kind: 'city', city })));
  });
  els.city.addEventListener('focus', () => { void ensureCities(); }, { once: true });
  document.getElementById('tonight-open')?.addEventListener('click', () => { void ensureCities(); });
  els.city.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!suggestions.length) return;
      highlight = (highlight + (event.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length;
      [...els.suggest.querySelectorAll('button')].forEach((button, index) => button.classList.toggle('active', index === highlight));
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!els.suggest.hidden && suggestions[highlight]) chooseSuggestion(suggestions[highlight]);
      else void commitCity(els.city.value);
    }
    if (event.key === 'Escape') els.suggest.hidden = true;
  });
  els.cityGo.addEventListener('click', () => {
    void commitCity(els.city.value);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-city]').forEach((button) => {
    button.addEventListener('click', () => {
      const name = button.dataset.city ?? '';
      els.city.value = name;
      void commitCity(name);
    });
  });
  exportPasses.addEventListener('click', async () => {
    const result = currentPrediction();
    if (!result) return;
    const { entry, view, forecast } = result;
    try {
      const { passesToIcs } = await loadIcsModule();
      const ics = passesToIcs({
        satelliteName: entry.name,
        noradId: entry.noradId,
        site: view,
        lang,
        passes: shown(forecast),
        nowMs: Date.now(),
      });
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `orbit-watch-passes-${entry.noradId}.ics`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      els.passMeta.textContent = lang === 'zh' ? '日历导出模块加载失败，请重试。' : 'Calendar export module failed to load. Click again to retry.';
    }
  });
  remindPass.addEventListener('click', async () => {
    const result = currentPrediction();
    if (!result) return;
    const now = Date.now();
    const rise = shown(result.forecast).find(pass => pass.riseMs != null && pass.riseMs > now);
    const noRise = lang === 'zh' ? '没有未来的过境可提醒。' : 'No future pass to remind about.';
    if (!rise || rise.riseMs == null) {
      els.passMeta.textContent = noRise;
      return;
    }
    if (!('Notification' in window)) {
      els.passMeta.textContent = lang === 'zh' ? '此浏览器不支持通知。' : 'Notifications are not supported here.';
      return;
    }
    const request = ++reminderRequest;
    const permission = await Notification.requestPermission().catch(() => 'denied');
    if (request !== reminderRequest || result !== currentPrediction()) return;
    if (permission !== 'granted') {
      els.passMeta.textContent = lang === 'zh' ? '通知权限未授予。' : 'Notification permission not granted.';
      return;
    }
    const delay = reminderDelayMs([rise], Date.now());
    if (delay == null) {
      els.passMeta.textContent = noRise;
      return;
    }
    if (remindTimer != null) window.clearTimeout(remindTimer);
    const riseMs = rise.riseMs;
    remindTimer = window.setTimeout(() => {
      if (result !== currentPrediction() || Date.now() >= riseMs) return;
      new Notification(`ORBIT WATCH · ${result.entry.name}`, {
        body: lang === 'zh' ? '约 5 分钟后过境，抬头看。' : 'Pass in about 5 minutes. Look up.',
      });
    }, Math.min(delay, 2_147_000_000));
    els.passMeta.textContent = lang === 'zh'
      ? `已设置提醒：${formatUtc(riseMs)} 过境前 5 分钟。页面需保持打开。`
      : `Reminder set for 5 minutes before the ${formatUtc(riseMs)} pass. Keep this page open.`;
  });
  els.visibleOnly.addEventListener('change', () => { cancelReminder(); savePrefs(); paintPasses(); });
  const passInputs = [els.modeSky, els.modeRegion, els.minEl, els.radius, els.window];
  for (const input of passInputs) {
    input.addEventListener('input', () => {
      paintChrome();
      paintResolved();
      schedulePasses();
    });
  }
  must<HTMLButtonElement>('geo-go').addEventListener('click', () => {
    const request = startSiteChoice();
    const failed = () => {
      if (request === gpsRequest) els.cityNote.textContent = translate(lang, 'locationFailed');
    };
    if (!navigator.geolocation) return failed();
    els.cityNote.textContent = translate(lang, 'locating');
    const located = ({ coords }: GeolocationPosition) => {
      if (request !== gpsRequest) return;
      const { latitude, longitude, altitude } = coords;
      // Check the original fix before rounding or touching any of the fields.
      if (!Number.isFinite(latitude) || Math.abs(latitude) > 90
        || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return failed();
      els.coordLat.value = latitude.toFixed(4);
      els.coordLon.value = longitude.toFixed(4);
      els.coordH.value = String(Number.isFinite(altitude) ? altitude : 0);
      applyCoordinates('gps');
    };
    try {
      navigator.geolocation.getCurrentPosition(located, failed, { timeout: 10_000, maximumAge: 300_000 });
    } catch {
      failed();
    }
  });
  const coordFields = [els.coordLat, els.coordLon];
  const validateCoordinates = () => {
    // The spinner step is a convenience, not a precision limit.
    const invalid = coordFields.filter(field => !field.value.trim() || !Number.isFinite(field.valueAsNumber)
      || field.validity.rangeUnderflow || field.validity.rangeOverflow);
    for (const field of coordFields) {
      if (invalid.includes(field)) {
        field.setAttribute('aria-invalid', 'true');
        field.setAttribute('aria-describedby', els.coordError.id);
      } else {
        field.removeAttribute('aria-invalid');
        field.removeAttribute('aria-describedby');
      }
    }
    const message = invalid.map(field => translate(lang, field === els.coordLat ? 'invalidLat' : 'invalidLon')).join(' ');
    if (els.coordError.textContent !== message) els.coordError.textContent = message;
    return invalid[0];
  };
  for (const field of coordFields) {
    field.addEventListener('input', () => {
      if (els.coordError.textContent) validateCoordinates();
    });
  }
  const applyCoordinates = (source: 'manual' | 'gps') => {
    const invalid = validateCoordinates();
    if (invalid) {
      invalid.focus();
      return;
    }
    if (source === 'manual') startSiteChoice();
    const lat = els.coordLat.valueAsNumber;
    const lon = els.coordLon.valueAsNumber;
    const heightM = Number(els.coordH.value);
    const zone = timezoneFor(lat, lon);
    observer = { kind: 'coords', lat, lon, heightM: Number.isFinite(heightM) ? heightM : 0, ...zone };
    savePrefs();
    els.cityNote.textContent = '';
    paintResolved();
    schedulePasses();
  };
  els.coordGo.addEventListener('click', () => applyCoordinates('manual'));
  els.play.addEventListener('click', () => {
    playing = !playing;
    if (!playing) schedulePasses();
    speed = Number(els.speed.value) || 60;
    if (playing && speed !== 1) followNow = false;
    paintChrome();
  });
  els.speed.addEventListener('change', () => {
    speed = Number(els.speed.value) || 1;
    if (playing && speed !== 1) followNow = false;
  });
  els.now.addEventListener('click', () => {
    playing = false;
    followNow = true;
    simMs = Date.now();
    centerMs = simMs;
    spanMs = 36 * 3600 * 1000;
    paintChrome();
    schedulePasses();
  });
  document.querySelectorAll<HTMLButtonElement>('.step').forEach((button) => {
    button.addEventListener('click', () => {
      playing = false;
      followNow = false;
      simMs += Number(button.dataset.ms) || 0;
      ensureSpan();
      paintChrome();
      schedulePasses();
    });
  });
  els.scrub.addEventListener('pointerdown', () => {
    scrubbing = true;
    playing = false;
    followNow = false;
    paintChrome();
  });
  const finishScrub = () => {
    if (!scrubbing) return;
    scrubbing = false;
    schedulePasses();
  };
  window.addEventListener('pointerup', finishScrub, { signal: lifeSignal });
  window.addEventListener('pointercancel', finishScrub, { signal: lifeSignal });
  els.scrub.addEventListener('input', () => {
    playing = false;
    followNow = false;
    simMs = centerMs - spanMs + (Number(els.scrub.value) / 10000) * 2 * spanMs;
    paintChrome();
    schedulePasses();
  });
  const more = must<HTMLDetailsElement>('top-more');
  const display = must('display-actions');
  const wide = matchMedia('(min-width: 1280px)');
  const placeDisplay = () => {
    const focus = document.activeElement;
    if (wide.matches) more.before(display);
    else must('top-panel').prepend(display);
    if (focus instanceof HTMLElement && display.contains(focus)) {
      more.open = !wide.matches;
      focus.focus({ preventScroll: true });
    }
  };
  placeDisplay();
  wide.addEventListener('change', placeDisplay, { signal: lifeSignal });
  const dismiss = (event: Event) => {
    if (more.open && !more.contains(event.target as Node)) more.open = false;
  };
  document.addEventListener('pointerdown', dismiss, { signal: lifeSignal });
  document.addEventListener('focusin', dismiss, { signal: lifeSignal });
  more.addEventListener('keydown', event => {
    if (event.key === 'Escape' && more.open) {
      event.preventDefault();
      more.open = false;
      more.querySelector('summary')!.focus({ preventScroll: true });
    }
  });

  els.fullscreen.addEventListener('click', async () => {
    const root = document.getElementById('app');
    if (!root) return;
    try {
      if (!document.fullscreenElement) await root.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      // Fullscreen may be denied or unsupported in embedded webviews.
    }
    paintChrome();
  });
  document.addEventListener('fullscreenchange', () => paintChrome(), { signal: lifeSignal });
  els.lang.value = lang;
  const repaintLanguage = () => {
    applyLanguage(lang);
    if (els.coordError.textContent) validateCoordinates();
    applyTheme();
    paintClock();
    if (lastIp === null) els.ipInfo.textContent = translate(lang, 'ipFailed');
    paintRadar();
    feedList.forEach(feed => feed.paint());
    modelViewer.translate();
    surfaceImagery.localize();
    solarViewer.localize();
    tonight.localize();
    paintLunar();
    renderConsole();
    paintChrome();
    paintBanner();
    paintResolved();
    paintPasses();
    paintList();
  };
  if (!isLanguageLoaded(lang)) {
    const bootLang = lang;
    void ensureLanguage(bootLang).then((ok) => {
      if (ok && lang === bootLang) repaintLanguage();
    });
  }
  els.lang.addEventListener('change', async () => {
    const nextLang = els.lang.value as Lang;
    lang = nextLang;
    if (!isLanguageLoaded(nextLang)) {
      await ensureLanguage(nextLang);
      if (lang !== nextLang) return;
    }
    repaintLanguage();
  });
  window.addEventListener('hashchange', () => {
    const state = parseUrlState(window.location.hash);
    const previousId = selectedId;
    if (state.satId && state.satId !== selectedId) {
      selectedId = state.satId;
      trackKey = '';
      lastHistoryKey = '';
      paintList();
      ensureSatcat();
    }
    if (state.timeMs != null) {
      simMs = state.timeMs;
      followNow = false;
      playing = false;
      ensureSpan();
      paintChrome();
    }
    if (selectedId !== previousId || state.timeMs != null) schedulePasses();
    if (state.solarBody) {
      historyEnd = historyAnchor = null;
      lastHash = '';
      solarViewer.show(state.solarBody);
    } else if (state.satId && solarViewer.isOpen()) solarViewer.close();
  }, { signal: lifeSignal });
  const lunar = {
    stage: must<HTMLElement>('stage'),
    open: must<HTMLButtonElement>('lunar-open'),
    exit: must<HTMLButtonElement>('lunar-exit'),
    pair: must<HTMLButtonElement>('lunar-pair'),
    orbit: must<HTMLButtonElement>('lunar-orbit'),
    moon: must<HTMLButtonElement>('lunar-moon'),
    earlier: must<HTMLButtonElement>('lunar-earlier'),
    later: must<HTMLButtonElement>('lunar-later'),
    panel: must<HTMLElement>('lunar-panel'),
    title: must<HTMLElement>('lunar-title'),
    note: must<HTMLElement>('lunar-note'),
    readout: must<HTMLElement>('lunar-readout'),
    compact: must<HTMLElement>('moon-info'),
  };
  // Lunar Module positions, planetocentric degrees north and east (LRO, ME/DE421).
  // https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html
  const sites = [
    [11, .67416, 23.47314], [12, -3.0128, -23.4219], [14, -3.64589, -17.47194],
    [15, 26.13239, 3.63330], [16, -8.9734, 15.5011], [17, 20.1911, 30.7723],
  ] as const;
  const siteToggle = must<HTMLButtonElement>('lunar-sites');
  const guide = must<HTMLElement>('lunar-guide');
  const missions = must<HTMLElement>('lunar-missions');
  let landing: typeof sites[number] | undefined;
  for (const site of sites) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ghost';
    button.textContent = String(site[0]);
    button.addEventListener('click', () => {
      if (!earth || guide.hidden) return;
      landing = site;
      earth.centerMoonSite(site[1], site[2]);
      paintLunar();
      lunar.stage.scrollIntoView({ block: 'nearest' });
    });
    missions.append(button);
  }
  const lunarMedia = window.matchMedia('(max-width: 540px)');
  const lunarApp = must<HTMLElement>('app');
  const dockLunarPanel = (open: boolean) => {
    const docked = lunarMedia.matches && open;
    if (docked && lunar.panel.parentElement !== lunarApp) lunar.stage.after(lunar.panel);
    else if (!docked && lunar.panel.parentElement !== lunar.stage) lunar.stage.append(lunar.panel);
    lunarApp.classList.toggle('lunar-docked', docked);
  };
  let lastLunarMs = Infinity;
  let lastLunarOrbit = Infinity;
  let currentLunar: LunarSystem | null = null;
  const lunarMode = (): LunarView => (lunar.stage.dataset.lunarView as LunarView | undefined) ?? 'globe';
  const paintLunar = () => {
    const zh = lang === 'zh';
    const mode = lunarMode();
    lunar.panel.hidden = mode === 'globe' || mapOn;
    dockLunarPanel(!lunar.panel.hidden);
    lunar.open.setAttribute('aria-pressed', String(!lunar.panel.hidden));
    lunar.open.textContent = zh ? '地月系统' : 'Earth–Moon';
    siteToggle.hidden = mode !== 'moon' || !earth?.moonReady || mapOn;
    if (siteToggle.hidden) guide.hidden = true;
    if (guide.hidden) landing = undefined;
    siteToggle.setAttribute('aria-expanded', String(!guide.hidden));
    siteToggle.textContent = guide.hidden ? (zh ? '阿波罗着陆点' : 'Apollo sites') : (zh ? '返回' : 'Back');
    lunar.title.textContent = guide.hidden ? (zh ? '地月系统' : 'Earth–Moon system') : (zh ? '阿波罗着陆点' : 'Apollo sites');
    if (!guide.hidden) {
      sites.forEach((site, i) => {
        const button = missions.children[i];
        button.setAttribute('aria-label', zh ? `居中查看阿波罗${site[0]}号着陆点` : `Center Apollo ${site[0]} landing site`);
        button.setAttribute('aria-pressed', String(site === landing));
      });
      const location = must<HTMLElement>('lunar-location');
      const text = landing ? `${zh ? '阿波罗' : 'Apollo '}${landing[0]} · `
        + `${Math.abs(landing[1])}°${landing[1] < 0 ? 'S' : 'N'} ${Math.abs(landing[2])}°${landing[2] < 0 ? 'W' : 'E'}`
        : (zh ? '选择任务，居中查看着陆区域' : 'Choose a mission to center its site');
      if (location.textContent !== text) location.textContent = text;
      must('lunar-source').textContent = zh ? 'NASA LRO 定位 · 影像无法分辨登月舱' : 'NASA LRO positions · Landers too small to see';
    }
    lunar.exit.textContent = zh ? '回到地球' : 'Globe';
    lunar.pair.textContent = zh ? '真实比例' : 'True scale';
    lunar.orbit.textContent = zh ? '完整轨道' : 'Whole orbit';
    lunar.moon.textContent = zh ? '月球近景' : 'Moon close-up';
    lunar.earlier.setAttribute('aria-label', zh ? '后退一天' : 'Back one day');
    lunar.later.setAttribute('aria-label', zh ? '前进一天' : 'Forward one day');
    for (const key of ['pair', 'orbit', 'moon'] as const) lunar[key].setAttribute('aria-pressed', String(mode === key));
    lunar.note.textContent = zh
      ? '地月大小和中心距离同尺度；地形增强显示。月相为地球中心所见，未模拟日食或月食。'
      : 'Earth, Moon and centre distance share one scale; terrain is enhanced. Illumination is as seen from Earth’s centre and does not simulate eclipses.';
    if (currentLunar) {
      const phase = Math.floor((currentLunar.elongationDeg + 22.5) / 45) % 8;
      const name = (zh ? ['新月', '娥眉月', '上弦月', '盈凸月', '满月', '亏凸月', '下弦月', '残月']
        : ['New Moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full Moon', 'Waning gibbous', 'Third quarter', 'Waning crescent'])[phase];
      const distance = Math.round(currentLunar.moonDistanceKm).toLocaleString(zh ? 'zh-CN' : 'en');
      const illumination = Math.round(currentLunar.illumination * 100);
      lunar.readout.textContent = zh
        ? `地月中心距离 ${distance} 公里 · ${name} · ${illumination}% 受照`
        : `${distance} km centre to centre · ${name} · ${illumination}% illuminated`;
      lunar.compact.textContent = zh ? `${name} · ${illumination}% 受照` : `${name} · ${illumination}% lit`;
    }
  };
  if (earth) earth.onMoonReady = paintLunar;
  siteToggle.addEventListener('click', () => {
    guide.hidden = !guide.hidden;
    if (guide.hidden) earth?.clearMoonSite();
    paintLunar();
  });
  const updateLunar = (date: Date, needOrbit = false) => {
    const ms = date.getTime();
    if (Math.abs(ms - lastLunarMs) >= 3000) {
      currentLunar = lunarSystemAt(date);
      lastLunarMs = ms;
      earth?.setLunarSystem(currentLunar, date);
      paintLunar();
    }
    if (earth && (needOrbit || lunarMode() === 'orbit' || lunarMode() === 'pair')
      && Math.abs(ms - lastLunarOrbit) >= 900_000) {
      earth.setLunarOrbit(lunarOrbitAt(date), date);
      lastLunarOrbit = ms;
    }
  };
  const showLunar = (mode: LunarView) => {
    if (!earth) return;
    if (mode !== 'globe') {
      mapOn = trackOn = densityOn = false;
      els.distro.hidden = true;
      updateLunar(new Date(simMs), mode !== 'moon');
    }
    dockLunarPanel(mode !== 'globe' && !mapOn);
    earth.resize();
    guide.hidden = true;
    earth.setLunarView(mode);
    paintLayers();
    paintLunar();
  };
  lunarMedia.addEventListener('change', () => {
    const mode = lunarMode();
    if (!mapOn && mode !== 'globe') showLunar(mode);
    else paintLunar();
  });
  lunar.open.disabled = !earth;
  lunar.open.addEventListener('click', () => showLunar(lunarMode() === 'globe' || mapOn ? 'pair' : 'globe'));
  lunar.exit.addEventListener('click', () => showLunar('globe'));
  for (const mode of ['pair', 'orbit', 'moon'] as const) lunar[mode].addEventListener('click', () => showLunar(mode));
  const setAtlasTime = (timeMs: number) => {
    playing = false;
    followNow = false;
    historyEnd = historyAnchor = null;
    simMs = timeMs;
    ensureSpan();
    updateLunar(new Date(simMs));
    paintChrome();
    schedulePasses();
  };
  const stepLunarDay = (days: number) => setAtlasTime(simMs + days * 86_400_000);
  lunar.earlier.addEventListener('click', () => stepLunarDay(-1));
  lunar.later.addEventListener('click', () => stepLunarDay(1));
  paintLunar();
  const solarViewer = createLazySolarView({
    dayPreview: earth?.dayPreview,
    language: () => lang,
    time: () => simMs,
    step: stepLunarDay,
    jump: setAtlasTime,
    now: () => els.now.click(),
    earthMoon: () => showLunar('pair'),
  });
  if (urlState.solarBody) solarViewer.show(urlState.solarBody);

  const helpOverlay = must<HTMLDivElement>('help-overlay');
  const toggleHelp = (force?: boolean) => {
    helpOverlay.hidden = force == null ? !helpOverlay.hidden : !force;
  };
  must<HTMLButtonElement>('help-btn').addEventListener('click', () => toggleHelp());
  must<HTMLButtonElement>('help-close').addEventListener('click', () => toggleHelp(false));
  helpOverlay.addEventListener('click', (event) => {
    if (event.target === helpOverlay) toggleHelp(false);
  });
  const snapshotBtn = must<HTMLButtonElement>('snapshot');
  snapshotBtn.addEventListener('click', () => {
    const canvas = must<HTMLCanvasElement>('globe');
    earth?.render();
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const stamp = new Date(simMs).toISOString().slice(0, 19).replace(/[:T]/g, '-');
      link.href = url;
      link.download = `orbit-watch-${selectedId}-${stamp}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  });
  const shareBtn = must<HTMLButtonElement>('share');
  shareBtn.addEventListener('click', async () => {
    const url = `${window.location.origin}${window.location.pathname}${formatUrlState(selectedId, simMs)}`;
    try {
      await navigator.clipboard.writeText(url);
      shareBtn.textContent = translate(lang, 'copied');
    } catch {
      window.history.replaceState(null, '', formatUrlState(selectedId, simMs));
      shareBtn.textContent = url;
    }
    window.setTimeout(() => {
      shareBtn.textContent = translate(lang, 'share');
    }, 2000);
  });

  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || modelViewer.isOpen() || surfaceImagery.isOpen() || solarViewer.isOpen() || tonight.isOpen()) return;
    const target = event.target as HTMLElement | null;
    if (event.key === ' ' && target?.closest('button, #top-more > summary, a[href]')) return;
    const rotateKey = event.key === 'o' || event.key === 'O';
    if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
      if (target !== els.autoRotate || !rotateKey) return;
    }
    if (event.key === ' ') {
      event.preventDefault();
      playing = !playing;
      if (!playing) schedulePasses();
      speed = Number(els.speed.value) || speed;
      if (playing && speed !== 1) followNow = false;
      paintChrome();
    }
    if (event.key === 'f' || event.key === 'F') {
      els.fullscreen.click();
    }
    if (event.key === 't' || event.key === 'T') {
      els.themeToggle.click();
    }
    if (event.key === 'q' || event.key === 'Q') {
      els.qualityToggle.click();
    }
    if (event.key === 'm' || event.key === 'M') {
      modelOn = !modelOn;
      earth?.setModelVisible(modelOn);
      try { localStorage.setItem('orbit-watch-model', modelOn ? 'on' : 'off'); } catch { /* ignore */ }
    }
    if (event.key === 'l' || event.key === 'L') {
      showLunar('moon');
    }
    if (event.key === 'p' || event.key === 'P') {
      must<HTMLButtonElement>('snapshot').click();
    }
    if (rotateKey && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) {
      els.autoRotate.click();
    }
    if (event.key === 'r' || event.key === 'R') {
      showLunar('globe');
    }
    if (event.key === 'n' || event.key === 'N') {
      moonOn = !moonOn;
      earth?.setMoonVisible(moonOn);
      try { localStorage.setItem('orbit-watch-moon', moonOn ? 'on' : 'off'); } catch { /* ignore */ }
    }
    if (event.key === 'a' || event.key === 'A') {
      atmosOn = !atmosOn;
      earth?.setAtmosVisible(atmosOn);
      try { localStorage.setItem('orbit-watch-atmos', atmosOn ? 'on' : 'off'); } catch { /* ignore */ }
    }
    if (event.key === 's' || event.key === 'S') {
      starsOn = !starsOn;
      earth?.setStarsVisible(starsOn);
      try { localStorage.setItem('orbit-watch-stars', starsOn ? 'on' : 'off'); } catch { /* ignore */ }
    }
    if (event.key === 'g' || event.key === 'G') {
      graticuleOn = !graticuleOn;
      earth?.setGraticuleVisible(graticuleOn);
      try { localStorage.setItem('orbit-watch-graticule', graticuleOn ? 'on' : 'off'); } catch { /* ignore */ }
    }
    if (!event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === 'u') toggleLayer('aurora');
      if (key === 'j') toggleLayer('flights');
      if (key === 'e') toggleLayer('quakes');
      if (key === 'v') toggleLayer('radar');
    }
    if (/^[1-9]$/.test(event.key) && earth) {
      const slot = `orbit-watch-view-${event.key}`;
      if (event.shiftKey) {
        try { localStorage.setItem(slot, JSON.stringify(earth.getView())); } catch { /* ignore */ }
      } else {
        try {
          const saved = JSON.parse(localStorage.getItem(slot) ?? 'null');
          if (saved) earth.focus(saved.lat, saved.lon, saved.dist);
        } catch { /* ignore */ }
      }
    }
    if (event.key === 'b' || event.key === 'B') {
      labelsOn = !labelsOn;
      earth?.setLabelsVisible(labelsOn);
      try { localStorage.setItem('orbit-watch-labels', labelsOn ? 'on' : 'off'); } catch { /* ignore */ }
    }
    if (event.key === 'c' || event.key === 'C') {
      cloudsOn = !cloudsOn;
      earth?.setCloudsVisible(cloudsOn);
      try { localStorage.setItem('orbit-watch-clouds', cloudsOn ? 'on' : 'off'); } catch { /* ignore */ }
    }
    syncLayers();
    if ((event.key === 'w' || event.key === 'W') && selectedId) {
      watchlist = toggleWatchlist(watchlist, selectedId);
      savePrefs();
      paintList();
    }
    if (event.key === '?') {
      toggleHelp();
    }
    if (event.key === 'Escape') {
      toggleHelp(false);
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      playing = false;
      followNow = false;
      const stepMs = (event.shiftKey ? 600 : 60) * 1000;
      simMs += event.key === 'ArrowRight' ? stepMs : -stepMs;
      ensureSpan();
      paintChrome();
      schedulePasses();
    }
  }, { signal: lifeSignal });
  let downX = 0;
  let downY = 0;
  must<HTMLCanvasElement>('globe').addEventListener('pointerdown', (event) => {
    downX = event.clientX;
    downY = event.clientY;
  });
  must<HTMLCanvasElement>('globe').addEventListener('pointerup', (event) => {
    if (lunarMode() !== 'globe' || Math.hypot(event.clientX - downX, event.clientY - downY) > 5) return;
    const stationId = stationsOn ? earth?.pickStation(event.clientX, event.clientY) : null;
    if (stationId != null) {
      showStation(stationId);
      return;
    }
    const id = earth?.pick(event.clientX, event.clientY);
    if (id == null) return;
    selectedId = id;
    trackKey = '';
    lastHistoryKey = '';
    paintList();
    ensureSatcat();
    schedulePasses();
  });

  els.viewGlobe.addEventListener('click', () => {
    if (lunarMode() !== 'globe') earth?.setLunarView('globe');
    mapOn = false;
    densityOn = false;
    trackOn = false;
    els.distro.hidden = true;
    paintLayers();
    paintLunar();
  });
  els.viewDistro.addEventListener('click', () => {
    mapOn = true;
    densityOn = false;
    trackOn = false;
    els.distro.hidden = false;
    drawMap();
    paintLayers();
    paintLunar();
  });
  els.viewDensity.addEventListener('click', () => {
    mapOn = true;
    densityOn = true;
    trackOn = false;
    els.distro.hidden = false;
    drawMap();
    paintLayers();
    paintLunar();
  });
  els.viewTrack.addEventListener('click', () => {
    mapOn = true;
    densityOn = false;
    trackOn = true;
    els.distro.hidden = false;
    drawMap();
    paintLayers();
    paintLunar();
  });
  const moduleNodes: Record<ConsoleModule, HTMLElement> = {
    metrics: must<HTMLElement>('module-metrics'),
    passes: must<HTMLElement>('module-passes'),
    library: must<HTMLElement>('library'),
    screening: must<HTMLElement>('module-screening'),
    compare: must<HTMLElement>('module-compare'),
    plan: must<HTMLElement>('module-plan'),
    history: must<HTMLElement>('module-history'),
    left: must<HTMLElement>('left'),
    timebar: must<HTMLElement>('timebar'),
  };
  const applyConsole = () => {
    const root = document.getElementById('app');
    root?.classList.toggle('console-hide-left', !consoleState.left);
    root?.classList.toggle('console-hide-time', !consoleState.timebar);
    for (const key of CONSOLE_MODULES) {
      if (key === 'left' || key === 'timebar') continue;
      moduleNodes[key].hidden = !consoleState[key];
    }
    try {
      localStorage.setItem(CONSOLE_KEY, saveConsole(consoleState));
    } catch {
      /* private mode */
    }
    earth?.resize();
  };
  const renderConsole = () => {
    const names: Record<ConsoleModule, string> = {
      metrics: translate(lang, 'altitude'),
      passes: translate(lang, 'passTitle'),
      library: translate(lang, 'libraryTitle'),
      screening: translate(lang, 'screenTitle'),
      compare: translate(lang, 'compareTitle'),
      plan: translate(lang, 'planTitle'),
      history: translate(lang, 'historyTitle'),
      left: lang === 'zh' ? '卫星列表' : 'Satellite list',
      timebar: lang === 'zh' ? '时间轴' : 'Timeline',
    };
    els.consoleOptions.replaceChildren();
    for (const key of CONSOLE_MODULES) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = consoleState[key];
      input.addEventListener('change', () => {
        consoleState = { ...consoleState, [key]: input.checked };
        applyConsole();
      });
      label.append(input, document.createTextNode(names[key]));
      els.consoleOptions.append(label);
    }
  };
  els.consoleBtn.addEventListener('click', () => {
    renderConsole();
    els.consolePanel.hidden = !els.consolePanel.hidden;
  });
  els.consoleClose.addEventListener('click', () => {
    els.consolePanel.hidden = true;
  });
  applyConsole();
  const paintCompare = () => {
    const rows = pinned.map((id) => snapshotOf(id)).filter((row): row is OrbitSnapshot => !!row);
    const compared = compareOrbits(rows);
    const lines = compared.rows.map(
      (row) =>
        `${row.name} · ${row.id} · ${row.origin} · epoch ${formatUtc(row.epochMs)} · inc ${formatNumber(row.inclinationDeg, 2)}° · period ${formatNumber(row.periodMin, 2)} min · alt ${row.altKm == null ? '—' : `${formatNumber(row.altKm, 1)} km`}`,
    );
    const diffs = compared.pairs.map(
      (pair) =>
        `${pair.aId} − ${pair.bId}: Δinc ${formatNumber(pair.dInclinationDeg, 2)}° · Δperiod ${formatNumber(pair.dPeriodMin, 2)} min · Δalt ${pair.dAltKm == null ? '—' : `${formatNumber(pair.dAltKm, 1)} km`}`,
    );
    els.compareBody.textContent = rows.length
      ? [...lines, ...diffs].join('\n')
      : lang === 'zh'
        ? '还没有钉住的卫星。'
        : 'No satellites are pinned.';
    drawCompareChart(compared.rows);
  };
  const drawCompareChart = (rows: OrbitSnapshot[]) => {
    const canvas = els.compareChart;
    const ctx = canvas.getContext('2d');
    const usable = rows.filter((row) => row.altKm != null);
    if (!ctx || usable.length < 2) {
      canvas.hidden = true;
      els.compareLegend.textContent = '';
      return;
    }
    const { width, height } = canvas;
    const pad = 34;
    const alts = usable.map((row) => row.altKm as number);
    const incs = usable.map((row) => row.inclinationDeg);
    const altMin = Math.min(...alts);
    const altMax = Math.max(...alts);
    const incMin = Math.min(...incs);
    const incMax = Math.max(...incs);
    const norm = (value: number, min: number, max: number) =>
      max - min < 1e-9 ? 0.5 : (value - min) / (max - min);
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.strokeRect(pad, 10, width - pad * 1.4, height - 44);
    const slot = (width - pad * 1.4) / usable.length;
    usable.forEach((row, index) => {
      const cx = pad + slot * (index + 0.5);
      const altY = 10 + (1 - norm(row.altKm as number, altMin, altMax)) * (height - 44);
      ctx.fillStyle = '#6fd3ff';
      ctx.fillRect(cx - Math.min(26, slot / 3), altY, Math.min(52, slot / 1.5), height - 34 - altY);
      const incY = 10 + (1 - norm(row.inclinationDeg, incMin, incMax)) * (height - 44);
      ctx.fillStyle = '#ffb86b';
      ctx.beginPath();
      ctx.arc(cx, incY, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = '11px system-ui, sans-serif';
      const label = row.name.length > 14 ? `${row.name.slice(0, 13)}…` : row.name;
      ctx.fillText(label, cx - ctx.measureText(label).width / 2, height - 18);
      const altLabel = `${formatNumber(row.altKm as number, 0)} km`;
      ctx.fillText(altLabel, cx - ctx.measureText(altLabel).width / 2, Math.max(12, altY - 4));
    });
    canvas.hidden = false;
    els.compareLegend.textContent = lang === 'zh'
      ? `对比图：蓝柱当前高度（${formatNumber(altMin, 0)}–${formatNumber(altMax, 0)} km），橙点倾角（${formatNumber(incMin, 2)}°–${formatNumber(incMax, 2)}°），各自归一化。`
      : `Comparison chart: blue bars current altitude (${formatNumber(altMin, 0)}–${formatNumber(altMax, 0)} km), orange dots inclination (${formatNumber(incMin, 2)}°–${formatNumber(incMax, 2)}°), each normalized.`;
  };
  const snapshotOf = (id: number): OrbitSnapshot | null => {
    const entry = catalog.byId.get(id);
    if (!entry) return null;
    const state = states.get(id) ?? null;
    const motion = asNumber(entry.omm.MEAN_MOTION);
    const ecc = asNumber(entry.omm.ECCENTRICITY);
    const mean = meanElements(motion, ecc);
    return {
      id,
      name: entry.name,
      inclinationDeg: asNumber(entry.omm.INCLINATION),
      periodMin: periodMinutes(motion),
      apoKm: mean.apoKm,
      periKm: mean.periKm,
      eccentricity: ecc,
      altKm: state?.altKm ?? null,
      latDeg: state?.latDeg ?? null,
      lonDeg: state?.lonDeg ?? null,
      epochMs: entry.epochMs,
      origin: entry.origin,
    };
  };
  const downloadText = (kind: string, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const stamp = new Date(simMs).toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const blob = new Blob([`${trimmed}\n`], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `orbit-watch-${kind}-${selectedId}-${stamp}.txt`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  els.screenExport.addEventListener('click', () => downloadText('screening', els.screenList.textContent ?? ''));
  let lastScreenEvents: ApproachEvent[] = [];
  els.screenCsv.addEventListener('click', async () => {
    if (!lastScreenEvents.length) return;
    try {
      const { screeningToCsv } = await loadCsvModule();
      const blob = new Blob([screeningToCsv(lastScreenEvents)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `orbit-watch-screening-${selectedId}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      els.screenLegend.textContent = lang === 'zh' ? 'CSV 导出模块加载失败，请重试。' : 'CSV export module failed to load. Click again to retry.';
    }
  });
  els.planExport.addEventListener('click', () => downloadText('plan', els.planBody.textContent ?? ''));
  let lastPlanRows: ObservationPlan['rows'] = [];
  els.planCsv.addEventListener('click', async () => {
    if (!lastPlanRows.length) return;
    try {
      const { planToCsv } = await loadCsvModule();
      const blob = new Blob([planToCsv(lastPlanRows)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `orbit-watch-plan-${selectedId}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      els.planBody.textContent = lang === 'zh' ? 'CSV 导出模块加载失败，请重试。' : 'CSV export module failed to load. Click again to retry.';
    }
  });
  els.historyExport.addEventListener('click', () => downloadText('history', els.historyBody.textContent ?? ''));
  els.comparePin.addEventListener('click', () => {
    if (!selectedId || pinned.includes(selectedId)) {
      paintCompare();
      return;
    }
    pinned = [...pinned, selectedId].slice(-4);
    savePrefs();
    trackKey = '';
    paintCompare();
  });
  els.compareCsv.addEventListener('click', async () => {
    const rows = pinned.map((id) => snapshotOf(id)).filter((row): row is OrbitSnapshot => !!row);
    if (!rows.length) return;
    try {
      const { compareToCsv } = await loadCsvModule();
      const blob = new Blob([compareToCsv(rows)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'orbit-watch-compare.csv';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      els.compareBody.textContent = lang === 'zh' ? 'CSV 导出模块加载失败，请重试。' : 'CSV export module failed to load. Click again to retry.';
    }
  });
  els.compareClear.addEventListener('click', () => {
    pinned = [];
    savePrefs();
    trackKey = '';
    earth?.setCompareTracks([]);
    paintCompare();
  });
  document.querySelectorAll<HTMLButtonElement>('.screen-preset').forEach((button) => {
    button.addEventListener('click', () => {
      els.screenKm.value = button.dataset.km ?? '50';
      els.screenHours.value = button.dataset.hours ?? '3';
      els.screenGo.click();
    });
  });
  const drawScreenChart = async (
    event: { bId: number; bName: string; missKm: number; tMs: number } | null,
    primaryId: number,
    startMs: number,
    windowMinutes: number,
    thresholdKm: number,
  ) => {
    const canvas = els.screenChart;
    const ctx = canvas.getContext('2d');
    const a = catalog.satrecFor(primaryId);
    const b = event ? catalog.satrecFor(event.bId) : null;
    if (!ctx || !event || !a || !b) {
      canvas.hidden = true;
      els.screenLegend.textContent = '';
      return;
    }
    let series: { tMs: number; km: number }[];
    try {
      const { separationSeries } = await loadScreeningModule();
      series = separationSeries(a, b, startMs, windowMinutes);
    } catch {
      canvas.hidden = true;
      els.screenLegend.textContent = lang === 'zh' ? '距离曲线模块加载失败。' : 'Separation chart module failed to load.';
      return;
    }
    if (series.length < 2) {
      canvas.hidden = true;
      els.screenLegend.textContent = '';
      return;
    }
    const { width, height } = canvas;
    const pad = 44;
    const cap = Math.max(thresholdKm * 4, event.missKm * 2, 10);
    const x = (tMs: number) => pad + ((tMs - startMs) / (windowMinutes * 60_000)) * (width - pad * 1.3);
    const y = (km: number) => 12 + (1 - Math.min(km, cap) / cap) * (height - 44);
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.strokeRect(pad, 12, width - pad * 1.3, height - 44);
    ctx.strokeStyle = 'rgba(255,107,107,0.8)';
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(pad, y(thresholdKm));
    ctx.lineTo(width - pad * 0.3, y(thresholdKm));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    series.forEach((point, index) => {
      if (index === 0) ctx.moveTo(x(point.tMs), y(point.km));
      else ctx.lineTo(x(point.tMs), y(point.km));
    });
    ctx.strokeStyle = '#6fd3ff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.fillStyle = '#ff6eb4';
    ctx.beginPath();
    ctx.arc(x(event.tMs), y(event.missKm), 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText(`${formatNumber(cap, 0)} km`, 4, 22);
    ctx.fillText(`${formatNumber(thresholdKm, 0)} km`, 4, y(thresholdKm) + 3);
    ctx.fillText(formatUtc(startMs).slice(11, 16), pad, height - 8);
    const endLabel = formatUtc(startMs + windowMinutes * 60_000).slice(11, 16);
    ctx.fillText(endLabel, width - pad * 0.3 - ctx.measureText(endLabel).width, height - 8);
    canvas.hidden = false;
    els.screenLegend.textContent = lang === 'zh'
      ? `距离时间线：与最近目标 ${event.bName} 的 ECI 间距（纵轴截断在 ${formatNumber(cap, 0)} km，红虚线为阈值，粉点为最近点 ${formatNumber(event.missKm, 2)} km）。`
      : `Separation timeline vs closest object ${event.bName}: ECI distance capped at ${formatNumber(cap, 0)} km, red dashed line is the threshold, pink dot is the closest approach ${formatNumber(event.missKm, 2)} km.`;
  };
  els.screenGo.addEventListener('click', () => {
    const entry = catalog.byId.get(selectedId);
    if (!entry) {
      els.screenList.textContent = lang === 'zh' ? '没有选中的卫星。' : 'No satellite is selected.';
      return;
    }
    const thresholdKm = Number(els.screenKm.value) || 50;
    const hours = Number(els.screenHours.value) || 3;
    const pool = catalog.entries.filter((item) => item.group !== 'starlink' && item.noradId !== entry.noradId);
    els.screenList.textContent = lang === 'zh' ? '正在筛选…' : 'Screening…';
    void (async () => {
      const primary = { id: entry.noradId, name: entry.name, omm: entry.omm, epochMs: entry.epochMs };
      const poolObjects = pool.map((item) => ({ id: item.noradId, name: item.name, omm: item.omm, epochMs: item.epochMs }));
      const coarseStepSec = Math.max(600, Math.ceil((hours * 3600) / 60));
      const options = { startMs: simMs, windowMinutes: hours * 60, coarseStepSec, thresholdKm, limit: 40, lang };
      let result: Awaited<ReturnType<ScreeningClient['request']>>;
      try {
        result = await (await ensureScreeningClient()).request(primary, poolObjects, options);
      } catch {
        const { runScreening } = await loadScreeningModule();
        const started = performance.now();
        const fallback = runScreening(primary, poolObjects, options);
        result = { ...fallback, elapsedMs: performance.now() - started, viaWorker: false };
      }
      const report = result.report;
      const coarseMin = Math.round(coarseStepSec / 60);
      const head = [
        ...report.notes,
        lang === 'zh'
          ? `比较了 ${result.poolLength} 个非 Starlink 目标中最接近的 ${report.compared} 个（先按窗口内 ${coarseMin} 分钟粗采样的最小间距排序，再细筛查）。Starlink 不在此筛查内。这不是精确碰撞预警。`
          : `Compared the ${report.compared} closest of ${result.poolLength} non-Starlink objects, ranked by their smallest sampled separation over the window (${coarseMin} min coarse samples) before the detailed screen. Starlink is not included in this screen.`,
      ];
      head.push(lang === 'zh'
        ? `计算耗时 ${formatNumber(result.elapsedMs, 0)} ms（${result.viaWorker ? 'Worker' : '主线程回退'}）。`
        : `Computed in ${formatNumber(result.elapsedMs, 0)} ms (${result.viaWorker ? 'worker' : 'main-thread fallback'}).`);
      if (report.events.length > 12) {
        head.push(lang === 'zh' ? `共 ${report.events.length} 条接近记录，下面只显示最近的 12 条。` : `${report.events.length} approaches found; showing the 12 closest.`);
      }
      lastScreenEvents = report.events;
      const shown = report.events.slice(0, 12);
      els.screenList.replaceChildren();
      const headDiv = document.createElement('div');
      headDiv.textContent = head.join('\n');
      els.screenList.append(headDiv);
      if (!shown.length) {
        const empty = document.createElement('div');
        empty.textContent = lang === 'zh' ? '这个阈值内没有接近。' : 'No approach inside this threshold.';
        els.screenList.append(empty);
      }
      for (const event of shown) {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'screen-event';
        row.dataset.norad = String(event.bId);
        row.dataset.t = String(event.tMs);
        row.title = lang === 'zh' ? '点击选中该目标并跳到最近点时刻' : 'Select this object and jump to closest approach';
        row.textContent = `${event.bName} · ${event.bId} · miss ${formatNumber(event.missKm, 2)} km at ${formatUtc(event.tMs)} · epochs ${formatUtc(event.aEpochMs)} (${formatNumber(event.aAgeHours, 1)} h) and ${formatUtc(event.bEpochMs)} (${formatNumber(event.bAgeHours, 1)} h) · sample ${event.stepSec}s`;
        els.screenList.append(row, document.createTextNode('\n'));
      }
      void drawScreenChart(report.events[0] ?? null, entry.noradId, simMs, hours * 60, thresholdKm);
    })();
  });
  els.screenList.addEventListener('click', (event) => {
    const row = (event.target as HTMLElement).closest<HTMLButtonElement>('.screen-event');
    if (!row?.dataset.norad) return;
    selectedId = Number(row.dataset.norad);
    simMs = Number(row.dataset.t) || simMs;
    followNow = false;
    playing = false;
    trackKey = '';
    lastHistoryKey = '';
    paintList();
    ensureSatcat();
    ensureSpan();
    paintChrome();
    schedulePasses();
  });
  const buildPlanFor = (requestedIds: number[]) => {
    const view = placeOf();
    const ids = requestedIds.slice(0, 20);
    els.planBody.textContent = lang === 'zh' ? '正在计算计划…' : 'Building the plan…';
    void (async () => {
      const items = ids.flatMap((id) => {
        const entry = catalog.byId.get(id);
        if (!entry || !view) return [];
        return [{
          noradId: entry.noradId,
          name: entry.name,
          origin: entry.origin,
          epochMs: entry.epochMs,
          omm: entry.omm,
        }];
      });
      const options = {
        observer: view ? { latDeg: view.lat, lonDeg: view.lon, heightKm: view.heightKm } : { latDeg: 0, lonDeg: 0, heightKm: 0 },
        observerLabel: view?.label ?? null,
        startMs: simMs,
        windowHours: Number(els.window.value) || 24,
        mode: els.modeRegion.checked ? 'region' as const : 'sky' as const,
        minElevationDeg: Number(els.minEl.value),
        radiusKm: Number(els.radius.value),
        lang,
      };
      let result: Awaited<ReturnType<ScreeningClient['plan']>>;
      try {
        result = await (await ensureScreeningClient()).plan(items, options);
      } catch {
        const { runPlan } = await loadPlanRunModule();
        const started = performance.now();
        result = { plan: runPlan(items, options), elapsedMs: performance.now() - started, viaWorker: false };
      }
      const plan = result.plan;
      const planRows = els.visibleOnly.checked ? plan.rows.filter((row) => row.visibleLikely) : plan.rows;
      lastPlanRows = planRows;
      const rows = planRows.slice(0, 12).map((row) => {
        const when = row.riseMs == null ? '—' : formatInstant(row.riseMs, view?.tz ?? null).local ?? formatUtc(row.riseMs);
        const vis = row.visibleLikely
          ? translate(lang, 'visibleLikely')
          : !row.sunlit
            ? translate(lang, 'eclipsed')
            : translate(lang, 'daylight');
        return `${row.name} · ${row.noradId} · ${row.origin} · epoch ${formatUtc(row.epochMs)} · rise ${when} · max el ${formatNumber(row.maxElevationDeg, 1)}° · ${row.durationSec == null ? '—' : formatDuration(row.durationSec, lang)} · ${vis}`;
      });
      const planHead = [...plan.assumptions];
      planHead.push(lang === 'zh'
        ? `计算耗时 ${formatNumber(result.elapsedMs, 0)} ms（${result.viaWorker ? 'Worker' : '主线程回退'}）。`
        : `Computed in ${formatNumber(result.elapsedMs, 0)} ms (${result.viaWorker ? 'worker' : 'main-thread fallback'}).`);
      if (els.visibleOnly.checked) {
        planHead.push(lang === 'zh' ? `只显示可能可见：${planRows.length}/${plan.rows.length} 次。` : `Likely visible only: ${planRows.length} of ${plan.rows.length} passes.`);
      }
      if (planRows.length > 12) {
        planHead.push(lang === 'zh' ? `共 ${planRows.length} 次过境，下面只显示最早的 12 次。` : `${planRows.length} passes found; showing the first 12.`);
      }
      if (requestedIds.length > ids.length) {
        planHead.push(lang === 'zh' ? `收藏共 ${requestedIds.length} 颗，只计算前 20 颗。` : `${requestedIds.length} watched; computing the first 20.`);
      }
      els.planBody.textContent = [...planHead, rows.length ? rows.join('\n') : lang === 'zh' ? '这个窗口里没有过境。' : 'No pass in this window.'].join('\n');
    })();
  };
  els.planGo.addEventListener('click', () => {
    buildPlanFor(pinned.length ? pinned : selectedId ? [selectedId] : []);
  });
  els.planWatch.addEventListener('click', () => {
    if (!watchlist.length) {
      els.planBody.textContent = lang === 'zh' ? '收藏名单是空的，先在目录里点星标收藏卫星。' : 'Watchlist is empty; star satellites in the catalog first.';
      return;
    }
    buildPlanFor(watchlist);
  });
  let historyChartPoints: TleSet[] = [];
  let historyLegendBase = '';
  const drawHistoryChart = (
    ordered: TleSet[],
    legacy: Pick<typeof import('../orbit/legacy'), 'downsampleSets' | 'summarizeLegacySets'>,
  ) => {
    const canvas = els.historyChart;
    const ctx = canvas.getContext('2d');
    if (!ctx || ordered.length < 2) {
      canvas.hidden = true;
      els.historyLegend.textContent = '';
      return;
    }
    const points = legacy.downsampleSets(ordered, 400);
    const summary = legacy.summarizeLegacySets(ordered);
    if (!summary) return;
    const { width, height } = canvas;
    const pad = 28;
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.strokeRect(pad, pad / 2, width - pad * 1.4, height - pad * 1.4);
    const t0 = ordered[0].epochMs;
    const t1 = ordered[ordered.length - 1].epochMs;
    const series = [
      { values: points.map((set) => set.inclinationDeg), range: summary.inclinationDeg, color: '#6fd3ff' },
      { values: points.map((set) => set.meanMotion), range: summary.meanMotion, color: '#ffb86b' },
    ];
    for (const line of series) {
      const span = line.range.max - line.range.min || 1;
      ctx.beginPath();
      points.forEach((set, index) => {
        const x = pad + ((set.epochMs - t0) / Math.max(1, t1 - t0)) * (width - pad * 1.4);
        const y = pad / 2 + (1 - (line.values[index] - line.range.min) / span) * (height - pad * 1.4);
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = line.color;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(String(new Date(t0).getUTCFullYear()), pad, height - 6);
    const lastYear = String(new Date(t1).getUTCFullYear());
    ctx.fillText(lastYear, width - pad - ctx.measureText(lastYear).width, height - 6);
    canvas.hidden = false;
    historyChartPoints = points;
    els.historyLegend.textContent = lang === 'zh'
      ? `演化图（${points.length} 个采样点）：蓝线倾角 ${formatNumber(summary.inclinationDeg.min, 3)}°–${formatNumber(summary.inclinationDeg.max, 3)}°，橙线平均运动 ${formatNumber(summary.meanMotion.min, 4)}–${formatNumber(summary.meanMotion.max, 4)} rev/day，各自按全档案范围归一化。`
      : `Evolution chart (${points.length} sampled sets): blue inclination ${formatNumber(summary.inclinationDeg.min, 3)}°–${formatNumber(summary.inclinationDeg.max, 3)}°, orange mean motion ${formatNumber(summary.meanMotion.min, 4)}–${formatNumber(summary.meanMotion.max, 4)} rev/day, each normalized to its archive range.`;
    els.historyLegend.textContent += lang === 'zh' ? '悬停看读数，点击跳到该历元。' : ' Hover for values, click to jump to that epoch.';
    historyLegendBase = els.historyLegend.textContent;
  };
  const historyPointAt = (clientX: number): TleSet | null => {
    if (!historyChartPoints.length) return null;
    const rect = els.historyChart.getBoundingClientRect();
    const pad = 28;
    const plotWidth = els.historyChart.width - pad * 1.4;
    const x = ((clientX - rect.left) / rect.width) * els.historyChart.width;
    const t0 = historyChartPoints[0].epochMs;
    const t1 = historyChartPoints[historyChartPoints.length - 1].epochMs;
    const target = t0 + Math.min(1, Math.max(0, (x - pad) / plotWidth)) * (t1 - t0);
    let best = historyChartPoints[0];
    for (const set of historyChartPoints) {
      if (Math.abs(set.epochMs - target) < Math.abs(best.epochMs - target)) best = set;
    }
    return best;
  };
  els.historyChart.addEventListener('mousemove', (event) => {
    const set = historyPointAt(event.clientX);
    if (!set) return;
    els.historyLegend.textContent = `${historyLegendBase}\n${formatUtc(set.epochMs)} · ${lang === 'zh' ? '倾角' : 'inclination'} ${formatNumber(set.inclinationDeg, 4)}° · ${lang === 'zh' ? '平均运动' : 'mean motion'} ${formatNumber(set.meanMotion, 5)} rev/day`;
  });
  els.historyChart.addEventListener('mouseleave', () => {
    els.historyLegend.textContent = historyLegendBase;
  });
  els.historyChart.addEventListener('click', (event) => {
    const set = historyPointAt(event.clientX);
    if (!set) return;
    simMs = set.epochMs;
    followNow = false;
    playing = false;
    ensureSpan();
    paintChrome();
    schedulePasses();
  });
  els.historyCompare.addEventListener('click', async () => {
    const entry = catalog.byId.get(selectedId);
    if (!entry) {
      els.historyBody.textContent = lang === 'zh' ? '没有选中的卫星。' : 'No satellite is selected.';
      return;
    }
    els.historyBody.textContent = lang === 'zh' ? '正在读取历史根数…' : 'Loading historical elements…';
    let legacy: typeof import('../orbit/legacy');
    try {
      legacy = await loadLegacyModule();
    } catch (error) {
      els.historyChart.hidden = true;
      els.historyLegend.textContent = '';
      const detail = error instanceof Error ? error.message : String(error);
      els.historyBody.textContent = lang === 'zh'
        ? `历史档案模块加载失败，请重试。\nError: ${detail}`
        : `Failed to load the historical archive module. Click again to retry.\nError: ${detail}`;
      return;
    }
    const load = await legacy.loadLegacyArchive(entry.noradId);
    if (!load.available || load.sets.length < 2) {
      els.historyChart.hidden = true;
      els.historyLegend.textContent = '';
      els.historyBody.textContent = [load.note, load.url ?? '', load.error ? `Error: ${load.error}` : ''].filter(Boolean).join('\n');
      return;
    }
    const ordered = [...load.sets].sort((a, b) => a.epochMs - b.epochMs);
    const compared = legacy.compareLegacySets(ordered[0], ordered[ordered.length - 1]);
    const middle = ordered[Math.floor(ordered.length / 2)];
    const summary = legacy.summarizeLegacySets(ordered);
    const lines = [
      `${load.source}.`,
      load.note,
      lang === 'zh' ? `名称：${load.name}。来源：${load.url}。状态：${load.origin}。` : `Name: ${load.name}. Source: ${load.url}. Status: ${load.origin}.`,
      lang === 'zh' ? `共 ${ordered.length} 套根数。历元 ${formatUtc(ordered[0].epochMs)} 至 ${formatUtc(ordered[ordered.length - 1].epochMs)}。` : `${ordered.length} element sets. Epochs ${formatUtc(ordered[0].epochMs)} through ${formatUtc(ordered[ordered.length - 1].epochMs)}.`,
      lang === 'zh' ? '公开历史档案到 2004 年左右为止，当前根数不在档案内。' : 'The public legacy archive ends around 2004. The current element set is not part of this archive.',
      lang === 'zh' ? `最早一套 ${formatUtc(compared.older.epochMs)}：倾角 ${formatNumber(compared.older.inclinationDeg, 4)}°，偏心率 ${formatNumber(compared.older.eccentricity, 7)}，平均运动 ${formatNumber(compared.older.meanMotion, 8)} rev/day。` : `First set ${formatUtc(compared.older.epochMs)}: inclination ${formatNumber(compared.older.inclinationDeg, 4)}°, eccentricity ${formatNumber(compared.older.eccentricity, 7)}, mean motion ${formatNumber(compared.older.meanMotion, 8)} rev/day.`,
      lang === 'zh' ? `中间一套 ${formatUtc(middle.epochMs)}：倾角 ${formatNumber(middle.inclinationDeg, 4)}°，平均运动 ${formatNumber(middle.meanMotion, 8)} rev/day。` : `Middle set ${formatUtc(middle.epochMs)}: inclination ${formatNumber(middle.inclinationDeg, 4)}°, mean motion ${formatNumber(middle.meanMotion, 8)} rev/day.`,
      lang === 'zh' ? `最晚一套 ${formatUtc(compared.newer.epochMs)}：倾角 ${formatNumber(compared.newer.inclinationDeg, 4)}°，偏心率 ${formatNumber(compared.newer.eccentricity, 7)}，平均运动 ${formatNumber(compared.newer.meanMotion, 8)} rev/day。` : `Last set ${formatUtc(compared.newer.epochMs)}: inclination ${formatNumber(compared.newer.inclinationDeg, 4)}°, eccentricity ${formatNumber(compared.newer.eccentricity, 7)}, mean motion ${formatNumber(compared.newer.meanMotion, 8)} rev/day.`,
      lang === 'zh' ? `变化（最晚减最早）：倾角 ${formatNumber(compared.dInclinationDeg, 4)}°，偏心率 ${formatNumber(compared.dEccentricity, 7)}，平均运动 ${formatNumber(compared.dMeanMotion, 8)} rev/day。` : `Change, last minus first: inclination ${formatNumber(compared.dInclinationDeg, 4)}°, eccentricity ${formatNumber(compared.dEccentricity, 7)}, mean motion ${formatNumber(compared.dMeanMotion, 8)} rev/day.`,
      summary
        ? lang === 'zh'
          ? `全档案 ${summary.count} 套范围：倾角 ${formatNumber(summary.inclinationDeg.min, 4)}°–${formatNumber(summary.inclinationDeg.max, 4)}°，平均运动 ${formatNumber(summary.meanMotion.min, 8)}–${formatNumber(summary.meanMotion.max, 8)} rev/day，偏心率 ${formatNumber(summary.eccentricity.min, 7)}–${formatNumber(summary.eccentricity.max, 7)}。`
          : `Archive-wide ranges over ${summary.count} sets: inclination ${formatNumber(summary.inclinationDeg.min, 4)}°–${formatNumber(summary.inclinationDeg.max, 4)}°, mean motion ${formatNumber(summary.meanMotion.min, 8)}–${formatNumber(summary.meanMotion.max, 8)} rev/day, eccentricity ${formatNumber(summary.eccentricity.min, 7)}–${formatNumber(summary.eccentricity.max, 7)}.`
        : '',
      (lang === 'zh' ? '逐年首套（倾角 / 平均运动）：' : 'First set of each year (inclination / mean motion):'),
      ...legacy.yearlyFirstSets(ordered).map(({ year, set }) =>
        `${year}: ${formatNumber(set.inclinationDeg, 4)}° / ${formatNumber(set.meanMotion, 8)} rev/day (${formatUtc(set.epochMs)})`),
      compared.separationKm == null
        ? lang === 'zh'
          ? 'SGP4 无法把两套根数都推算到较晚历元，因此不显示位置差。'
          : 'SGP4 could not propagate both sets at the later epoch, so no position separation is shown.'
        : lang === 'zh'
          ? `SGP4 ECI 位置差（较晚历元 ${formatUtc(compared.comparedAtMs)}）：${formatNumber(compared.separationKm, 1)} km。较早一套向前推算到该历元，较晚一套取其自身历元。这是两套历史根数之间的距离，不是碰撞最近距离。`
          : `SGP4 ECI separation at the later epoch ${formatUtc(compared.comparedAtMs)}: ${formatNumber(compared.separationKm, 1)} km. The older set is propagated forward to that epoch; the newer set is at its own epoch. This is the distance between two historical element sets, not a collision miss distance.`,
      lang === 'zh'
        ? `当前 ${entry.origin} 根数历元 ${formatUtc(entry.epochMs)}，倾角 ${formatNumber(asNumber(entry.omm.INCLINATION), 4)}°。该套不在历史档案内，不用作替代历史。`
        : `Current ${entry.origin} set epoch ${formatUtc(entry.epochMs)}, inclination ${formatNumber(asNumber(entry.omm.INCLINATION), 4)}°. That set is outside the legacy archive and is not used as a substitute history.`,
    ];
    els.historyBody.textContent = lines.join('\n');
    drawHistoryChart(ordered, legacy);
  });
  let describeStationFn: typeof import('../data/stations')['describeStation'] | null = null;
  const showStation = (id: number) => {
    const station = stationLoad?.stations.find((item) => item.id === id);
    if (!station || !stationLoad || !describeStationFn) return;
    const detail = describeStationFn(station, {
      source: stationLoad.source,
      url: stationLoad.url,
      retrieved: stationLoad.retrieved,
    });
    els.stationCard.hidden = false;
    els.stationTitle.textContent = detail.name;
    els.stationBody.replaceChildren();
    for (const [label, value] of [
      ['Name', detail.name],
      ['ID', String(detail.id)],
      ['Latitude', detail.lat.toFixed(5)],
      ['Longitude', detail.lon.toFixed(5)],
      ['Status', detail.status],
    ] as const) {
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value;
      els.stationBody.append(dt, dd);
    }
    els.stationSource.textContent = `${detail.source} · ${detail.retrieved ? formatUtc(Date.parse(detail.retrieved)) : '—'} · ${detail.url}`;
  };
  const paintStationResults = () => {
    if (!stationLoad) return;
    const query = els.stationFilter.value.trim().toLowerCase();
    const rows = stationLoad.stations
      .filter((station) => !query || station.name.toLowerCase().includes(query) || String(station.id) === query)
      .slice(0, 40);
    els.stationResults.replaceChildren();
    for (const station of rows) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `${station.name || 'Unknown'} · ${station.id} · ${station.status || 'Unknown'}`;
      button.addEventListener('click', () => {
        showStation(station.id);
        earth?.focus(station.lat, station.lon);
      });
      els.stationResults.append(button);
    }
  };
  els.stationClose.addEventListener('click', () => {
    els.stationCard.hidden = true;
  });
  els.stationFilter.addEventListener('input', () => paintStationResults());
  els.starlinkBtn.addEventListener('click', async () => {
    if (starlinkPhase === 'loading') return;
    const have = catalog.entries.some((entry) => entry.group === 'starlink');
    if (have && starlinkPhase !== 'failure') {
      if (enabled.has('starlink')) {
        enabled.delete('starlink');
        disabled.add('starlink');
      } else {
        enabled.add('starlink');
        disabled.delete('starlink');
      }
    } else {
      starlinkPhase = 'loading';
      starlinkError = null;
      try {
        await catalog.addGroup('starlink', {
          onStatus: (status) => {
            starlinkStatusText = formatGroupLoadStatus(status, 'Starlink');
            els.layerNote.textContent = starlinkStatusText;
          },
        });
        enabled.add('starlink');
        disabled.delete('starlink');
        starlinkPhase = 'success';
        starlinkError = null;
      } catch (error) {
        const kept = catalog.entries.some((entry) => entry.group === 'starlink');
        const http = error instanceof Error ? Number(/HTTP (\d+)/.exec(error.message)?.[1]) : Number.NaN;
        starlinkPhase = kept ? 'cached' : 'failure';
        starlinkError = formatGroupLoadStatus(
          {
            phase: kept ? 'cached' : 'failure',
            attempt: 3,
            tries: 4,
            waitMs: 0,
            kind: http === 403 ? 'forbidden' : error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'other',
            status: Number.isFinite(http) ? http : null,
            keptPrevious: kept,
          },
          'Starlink',
        );
      }
    }
    catalogGen += 1;
    paintGroups();
    paintList();
    paintLayers();
  });
  els.stationsBtn.addEventListener('click', async () => {
    if (!stationLoad) {
      els.layerNote.textContent = 'SatNOGS…';
      try {
        const stationsMod = await loadStationsModule();
        describeStationFn = stationsMod.describeStation;
        stationLoad = await stationsMod.loadStations();
      } catch {
        els.layerNote.textContent = lang === 'zh' ? '地面站模块加载失败，请重试。' : 'Ground stations module failed to load. Click again to retry.';
        return;
      }
    }
    stationsOn = stationLoad.origin !== 'unavailable' && !stationsOn;
    earth?.setStations(
      stationsOn
        ? stationLoad.stations.map((station: GroundStation) => ({
            id: station.id,
            lat: station.lat,
            lon: station.lon,
            online: station.status === 'Online',
          }))
        : null,
    );
    els.stationCard.hidden = !stationsOn;
    if (stationsOn) paintStationResults();
    paintLayers();
    if (mapOn) drawMap();
  });
  els.historyPlay.addEventListener('click', () => {
    const minutes = Number(els.historyWindow.value) || 90;
    historyEnd = Date.now();
    historyAnchor = historyEnd - minutes * 60_000;
    simMs = historyAnchor;
    followNow = false;
    playing = true;
    speed = 300;
    els.speed.value = '300';
    ensureSpan();
    lastHistoryKey = '';
    paintChrome();
    schedulePasses();
  });
  els.historyWindow.addEventListener('change', () => {
    lastHistoryKey = '';
  });

  catalog.onChange(() => {
    catalogGen += 1;
    rebuildStarlink();
    if (!booted.value && !urlState.satId && catalog.byId.has(25544)) selectedId = 25544;
    booted.value = true;
    if (selectedId && !catalog.byId.has(selectedId) && catalog.byId.has(25544)) selectedId = 25544;
    paintGroups();
    const date = new Date(simMs);
    const ids = visibleIds();
    for (let i = 0; i < Math.min(ids.length, 250); i += 1) propOne(ids[i], date);
    cursor = Math.min(250, ids.length);
    covered = false;
    paintList();
    paintBanner();
    ensureSatcat();
    schedulePasses();
    tonight.catalogReady();
  });

  const invalidateShellMap = () => {
    densityJob = null;
    densityCache = null;
    lastMapAt = -Infinity;
  };

  const rebuildStarlink = () => {
    // A group load can finish under the list. Keep catalog entries available for pass checks.
    shellRebuildPending = tonight.isStandaloneListOpen();
    if (shellRebuildPending) return;
    const list = catalog.entries.filter((entry) => entry.group === 'starlink');
    if (list.length === starlinkIds.length && list.every((entry, index) => entry.noradId === starlinkIds[index])) return;
    starlinkIds = list.map((entry) => entry.noradId);
    starlinkIncl = new Float32Array(list.map((entry) => asNumber(entry.omm.INCLINATION)));
    starlinkLat = new Float32Array(list.length);
    starlinkLon = new Float32Array(list.length);
    starlinkAlt = new Float32Array(list.length);
    starlinkReady = new Uint8Array(list.length);
    starlinkCursor = 0;
    shellApplied = null;
    const initGen = ++shellInitGen;
    const initShell = (client: ShellClient) => {
      if (disposed || initGen !== shellInitGen) return;
      client.init(list.map((entry) => entry.omm));
    };
    if (shellClient) {
      initShell(shellClient);
      return;
    }
    if (shellClientLoading) return;
    shellClientLoading = true;
    void loadShellClientModule()
      .then(({ ShellClient: Client }) => {
        if (disposed) return;
        if (!shellClient) {
          shellClient = new Client(() => enabled.has('starlink') && !tonight.isStandaloneListOpen());
          shellClient.onPositions = (positions) => {
            starlinkLat = positions.lat;
            starlinkLon = positions.lon;
            starlinkAlt = positions.alt;
            starlinkReady = new Uint8Array(positions.count);
            let ready = 0;
            for (let i = 0; i < positions.count; i += 1) {
              if (Number.isFinite(positions.lat[i])) {
                starlinkReady[i] = 1;
                ready += 1;
              }
            }
            // Replace a catalog-only map promptly, even if its density job is still running.
            if (shellApplied === null && ready > 0) invalidateShellMap();
            shellApplied = positions.timeMs;
            shellUpdateMs = positions.elapsedMs;
            if (ready === 0) return;
            earth?.setShellPositions(positions.xyz, starlinkIncl);
            paintLayers();
          };
          shellClient.onError = (message) => {
            starlinkError = message;
            paintLayers();
          }
        }
        initShell(shellClient);
      })
      .catch(() => {
        if (!disposed) starlinkError = null;
      })
      .finally(() => {
        shellClientLoading = false;
      });
  };

  const paintCountdown = () => {
    if (!observer) {
      els.countdown.textContent = translate(lang, 'countdownNeedCity');
      return;
    }
    const result = currentPrediction();
    if (!result) {
      els.countdown.textContent = translate(lang, pendingPasses ? 'calculating' : 'propagationFailed');
      return;
    }
    const facts = elementFacts(result.entry, Date.now(), { pendingLive: catalog.pendingLive });
    const origin = facts.origin === 'live' ? 'LIVE' : facts.origin === 'cached' ? 'CACHED' : facts.origin === 'bundled' ? 'BUNDLED' : 'NO ELEMENTS';
    const countdown = nextPassCountdown(result.forecast.passes, simMs);
    const status = document.createElement('small');
    status.textContent = `${origin} · epoch ${facts.epochMs == null ? '—' : formatUtc(facts.epochMs)}`;
    els.countdown.replaceChildren();
    if (countdown.phase === 'none') {
      els.countdown.append(document.createTextNode(translate(lang, 'countdownNone')), status);
      return;
    }
    if (countdown.targetMs == null) {
      els.countdown.append(document.createTextNode(translate(lang, 'countdownOpen')), status);
      return;
    }
    const remain = Math.max(0, Math.round((countdown.targetMs - simMs) / 1000));
    const label = countdown.phase === 'upcoming' ? translate(lang, 'countdownRise') : translate(lang, 'countdownSet');
    const when = formatInstant(countdown.targetMs, result.view.tz);
    const line = `${label} ${formatDuration(remain, lang)} · ${when.local ?? when.utc}`;
    els.countdown.append(document.createTextNode(line), status);
  };

  const field = (name: string, value: string) => {
    const dt = document.createElement('dt');
    dt.textContent = name;
    const dd = document.createElement('dd');
    dd.textContent = value;
    els.libraryBody.append(dt, dd);
  };

  const paintLibrary = () => {
    const entry = catalog.byId.get(selectedId);
    els.libraryBody.replaceChildren();
    if (!entry) {
      els.libraryStatus.textContent = translate(lang, 'selectPrompt');
      return;
    }
    const unknown = translate(lang, 'unknown');
    const show = (value: string | number | null | undefined) =>
      value == null || value === '' ? unknown : String(value);
    field('OBJECT_NAME', entry.name);
    field('NORAD_CAT_ID', String(entry.noradId));
    field('OBJECT_ID', show(entry.objectId));
    field('GROUP', entry.group);
    field('EPOCH', formatUtc(entry.epochMs));
    field('INCLINATION', `${formatNumber(asNumber(entry.omm.INCLINATION), 4)}°`);
    field('ECCENTRICITY', formatNumber(asNumber(entry.omm.ECCENTRICITY), 7));
    field('MEAN_MOTION', `${formatNumber(asNumber(entry.omm.MEAN_MOTION), 8)} rev/day`);
    field('RA_OF_ASC_NODE', show(entry.omm.RA_OF_ASC_NODE));
    field('ARG_OF_PERICENTER', show(entry.omm.ARG_OF_PERICENTER));
    field('MEAN_ANOMALY', show(entry.omm.MEAN_ANOMALY));
    field('BSTAR', show(entry.omm.BSTAR));
    field('REV_AT_EPOCH', show(entry.omm.REV_AT_EPOCH));
    field('ELEMENT_SET_NO', show(entry.omm.ELEMENT_SET_NO));
    if (satcatFor !== entry.noradId || satcatState === 'idle') {
      els.libraryStatus.textContent = 'SATCAT…';
    } else if (satcatState === 'unavailable') {
      els.libraryStatus.textContent = `CelesTrak SATCAT unavailable. ${satcatError ?? ''} OMM fields above are from the element set.`;
    } else {
      els.libraryStatus.textContent = 'CelesTrak SATCAT · live';
    }
    const record = satcatFor === entry.noradId ? satcat : null;
    const site = record?.launchSite ? launchSites.get(record.launchSite) : undefined;
    field('OBJECT_TYPE', show(record?.objectType));
    field('OPS_STATUS_CODE', show(record?.opsStatus));
    field('OWNER', show(record?.owner));
    field('LAUNCH_DATE', show(record?.launchDate));
    field('LAUNCH_SITE', record?.launchSite ? (site ? `${record.launchSite} · ${site}` : record.launchSite) : unknown);
    field('DECAY_DATE', show(record?.decayDate));
    field('SATCAT_PERIOD', record?.periodMin == null ? unknown : `${formatNumber(record.periodMin, 2)} min`);
    field('APOGEE', record?.apogeeKm == null ? unknown : `${formatNumber(record.apogeeKm, 0)} km`);
    field('PERIGEE', record?.perigeeKm == null ? unknown : `${formatNumber(record.perigeeKm, 0)} km`);
    field('RCS', record?.rcsM2 == null ? unknown : `${formatNumber(record.rcsM2, 4)} m²`);
    field('ORBIT_CENTER', show(record?.orbitCenter));
    field('ORBIT_TYPE', show(record?.orbitType));
  };

  const ensureSatcat = () => {
    const id = selectedId;
    if (!id) return;
    if (satcatFor === id) {
      paintLibrary();
      return;
    }
    satcatFor = id;
    satcat = null;
    satcatState = 'idle';
    paintLibrary();
    void fetchSatcat(id).then((result) => {
      if (satcatFor !== id) return;
      satcat = result.record;
      satcatState = result.state;
      satcatError = result.error;
      paintLibrary();
    });
  };

  const shellCovered = () => starlinkIds.length > 0 && tonight.isStandaloneListOpen();
  const paintLayers = () => {
    if (radarOn) syncRadar();
    syncFeeds();
    if (shellCovered()) return;
    const parts: string[] = [];
    if (starlinkPhase === 'loading' && starlinkStatusText) parts.push(starlinkStatusText);
    else if (starlinkIds.length && enabled.has('starlink')) {
      let ready = 0;
      for (let i = 0; i < starlinkReady.length; i += 1) if (starlinkReady[i]) ready += 1;
      const entry = catalog.byId.get(starlinkIds[0]);
      const phase = starlinkPhase === 'cached' ? 'cached' : entry?.origin ?? 'live';
      parts.push(
        `Starlink ${ready}/${starlinkIds.length} · ${phase} · epoch ${entry ? formatUtc(entry.epochMs) : '—'} · update ${Math.round(shellUpdateMs)} ms`,
      );
    } else if (starlinkError) parts.push(starlinkError);
    if (stationsOn && stationLoad) {
      const when = stationLoad.retrieved ? formatUtc(Date.parse(stationLoad.retrieved)) : '—';
      parts.push(
        stationLoad.origin === 'unavailable'
          ? `${translate(lang, 'stationsFail')} ${stationLoad.error ?? ''}`
          : `${stationLoad.source} · ${stationLoad.origin} · ${stationLoad.stations.length} · ${when}${stationLoad.error ? ` · ${stationLoad.error}` : ''}`,
      );
    }
    els.layerNote.textContent = parts.join('  ·  ');
    els.starlinkBtn.classList.toggle('on', enabled.has('starlink') && starlinkIds.length > 0);
    els.stationsBtn.classList.toggle('on', stationsOn);
    els.viewDistro.classList.toggle('on', mapOn && !densityOn && !trackOn);
    els.viewTrack.classList.toggle('on', trackOn);
    els.viewDensity.classList.toggle('on', densityOn);
    els.viewGlobe.classList.toggle('on', !mapOn && lunarMode() === 'globe');
  };

  const drawTrackMap = () => {
    const canvas = els.distro;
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
    const top = 34;
    const plotH = height - top - 10;
    const px = (lon: number) => ((lon + 180) / 360) * width;
    const py = (lat: number) => top + ((90 - lat) / 180) * plotH;
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '11px system-ui, sans-serif';
    for (let lon = -180; lon <= 180; lon += 30) {
      ctx.beginPath(); ctx.moveTo(px(lon), top); ctx.lineTo(px(lon), top + plotH); ctx.stroke();
      ctx.fillText(`${lon}°`, px(lon) + 2, top + plotH - 4);
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      ctx.beginPath(); ctx.moveTo(0, py(lat)); ctx.lineTo(width, py(lat)); ctx.stroke();
      ctx.fillText(`${lat}°`, 4, py(lat) - 3);
    }
    const entry = catalog.byId.get(selectedId);
    const satrec = catalog.satrecFor(selectedId);
    ctx.fillStyle = '#d7f6ff';
    ctx.font = '13px system-ui, sans-serif';
    if (!entry || !satrec) {
      ctx.fillText(lang === 'zh' ? '没有选中的卫星。' : 'No satellite selected.', 12, 20);
      return;
    }
    const projection = groundProjection(satrec, new Date(simMs), 45, 90);
    ctx.strokeStyle = '#6fd3ff';
    ctx.lineWidth = 2;
    for (const segment of projection.segments) {
      ctx.beginPath();
      segment.forEach((point, index) => {
        if (index === 0) ctx.moveTo(px(point.lon), py(point.lat));
        else ctx.lineTo(px(point.lon), py(point.lat));
      });
      ctx.stroke();
    }
    ctx.lineWidth = 1;
    if (projection.nadir) {
      ctx.fillStyle = '#ffd76f';
      ctx.beginPath();
      ctx.arc(px(projection.nadir.lon), py(projection.nadir.lat), 5, 0, Math.PI * 2);
      ctx.fill();
    }
    const view = placeOf();
    if (view) {
      ctx.fillStyle = '#7dff9a';
      ctx.beginPath();
      ctx.arc(px(view.lon), py(view.lat), 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(view.label, px(view.lon) + 8, py(view.lat) + 4);
    }
    ctx.fillStyle = '#d7f6ff';
    ctx.fillText(
      lang === 'zh'
        ? `${entry.name} 地面轨迹（过去 45 分钟 → 未来 90 分钟，黄点为星下点）`
        : `${entry.name} ground track (past 45 min → next 90 min, yellow dot is the sub-satellite point)`,
      12,
      20,
    );
  };

  const drawMap = () => {
    if (!mapOn) return;
    if (trackOn) {
      drawTrackMap();
      return;
    }
    if (shellCovered()) return;
    const points: DistroPoint[] = [];
    for (const [id, state] of states) {
      const entry = catalog.byId.get(id);
      if (entry?.group === 'starlink') continue;
      points.push({ lat: state.latDeg, lon: state.lonDeg, kind: id === 25544 ? 'iss' : 'sat' });
    }
    if (enabled.has('starlink')) {
      for (let i = 0; i < starlinkReady.length; i += 1) {
        if (!starlinkReady[i]) continue;
        points.push({ lat: starlinkLat[i], lon: starlinkLon[i], kind: 'starlink' });
      }
    }
    if (stationsOn && stationLoad) {
      for (const station of stationLoad.stations) {
        points.push({ lat: station.lat, lon: station.lon, kind: 'station' });
      }
    }
    if (densityOn) {
      let readyKeyCount = 0;
      for (let i = 0; i < starlinkReady.length; i += 1) if (starlinkReady[i]) readyKeyCount += 1;
      const key = `${simMs}|${catalog.entries.length}|${readyKeyCount}|${starlinkIds.length}|${lang}`;
      // Reuse while the clock is paused (same key), and throttle while playing.
      if (densityCache && (key === densityKey || performance.now() - densityAt < 800)) {
        drawDensity(els.distro, densityCache.cells, densityCache.title, 10, 10, lang);
        return;
      }
      if (densityJob) {
        if (densityCache) drawDensity(els.distro, densityCache.cells, densityCache.title, 10, 10, lang);
        return;
      }
      const job = Symbol();
      densityJob = job;
      const obsolete = () => densityJob !== job || shellCovered();
      densityAt = performance.now();
      const requestKey = key;
      const requestMs = simMs;
      const loaded = catalog.entries.filter((entry) => entry.group !== 'starlink');
      const starlinkLatLon = new Float32Array(starlinkIds.length * 2);
      for (let i = 0; i < starlinkIds.length; i += 1) {
        starlinkLatLon[i * 2] = starlinkReady[i] ? starlinkLat[i] : Number.NaN;
        starlinkLatLon[i * 2 + 1] = starlinkReady[i] ? starlinkLon[i] : Number.NaN;
      }
      const finishDensity = (cells: DensityCell[], catalogCount: number, starlinkReadyCount: number) => {
        if (obsolete()) return;
        const title = lang === 'zh'
          ? `${catalogCount}/${loaded.length} 颗已加载目录卫星 · ${formatUtc(requestMs)}\n${starlinkIds.length ? `Starlink 已定位 ${starlinkReadyCount}/${starlinkIds.length}` : 'Starlink 未加载'}。观测站不计入。`
          : `${catalogCount}/${loaded.length} loaded catalog satellites at ${formatUtc(requestMs)}\n${starlinkIds.length ? `Starlink ${starlinkReadyCount}/${starlinkIds.length} positioned` : 'Starlink not loaded'}. Stations are not included.`;
        densityCache = { cells, title };
        densityKey = requestKey;
        densityAt = performance.now();
        if (densityOn) drawDensity(els.distro, cells, title, 10, 10, lang);
      };
      const omms = densityGenSent === catalogGen ? null : loaded.map((entry) => entry.omm);
      if (omms) densityGenSent = catalogGen;
      ensureScreeningClient()
        .then((client) => client.density(catalogGen, omms, requestMs, starlinkLatLon))
        .then((result) => finishDensity(result.cells, result.catalogCount, result.starlinkReadyCount))
        .catch(() => {
          densityGenSent = -1;
          if (obsolete()) return;
          const date = new Date(requestMs);
          const positions: { lat: number; lon: number }[] = [];
          for (const entry of loaded) {
            const satrec = catalog.satrecFor(entry.noradId);
            const state = satrec ? propagateState(satrec, date) : null;
            if (state) positions.push({ lat: state.latDeg, lon: state.lonDeg });
          }
          const catalogCount = positions.length;
          let starlinkReadyCount = 0;
          for (let i = 0; i + 1 < starlinkLatLon.length; i += 2) {
            if (!Number.isFinite(starlinkLatLon[i]) || !Number.isFinite(starlinkLatLon[i + 1])) continue;
            starlinkReadyCount += 1;
            positions.push({ lat: starlinkLatLon[i], lon: starlinkLatLon[i + 1] });
          }
          finishDensity(binDensity(positions), catalogCount, starlinkReadyCount);
        })
        .finally(() => {
          if (densityJob === job) densityJob = null;
        });
      if (densityCache) drawDensity(els.distro, densityCache.cells, densityCache.title, 10, 10, lang);
      return;
    }
    drawDistribution(els.distro, points, `${points.length} plotted · loaded catalog`);
  };

  paintChrome();
  exportPasses.disabled = remindPass.disabled = true;
  els.passMeta.textContent = translate(lang, 'noCity');
  els.countdown.textContent = translate(lang, 'countdownNeedCity');
  const cityLoader = createCityLoader(() => loadCityIndexInWorker(), {
    onReady: (index) => {
      cityIndex = index;
      tonight.citiesReady();
    },
    onError: () => {
      els.cityNote.textContent = translate(lang, 'citiesFail');
    },
  });
  const ensureCities = cityLoader.ensure;
  const scheduleIdle = (task: () => void, timeoutMs: number) => {
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number }).requestIdleCallback;
    if (typeof ric === 'function') ric(task, { timeout: timeoutMs });
    else window.setTimeout(task, Math.min(timeoutMs, 1500));
  };

  let lastPanel = 0;
  let fpsFrames = 0;
  let fpsSince = performance.now();
  let lastReal = performance.now();
  const renderGlobe = (now: number, date: Date, ids: readonly number[]) => {
    let markerCount = 0;
    for (const id of ids) {
      const state = states.get(id);
      if (!state) continue;
      const marker = markerPool[markerCount] ?? (markerPool[markerCount] = {
        id: 0, lat: 0, lon: 0, altKm: 0, role: 'sat', selected: false,
      });
      marker.id = id;
      marker.lat = state.latDeg;
      marker.lon = state.lonDeg;
      marker.altKm = state.altKm;
      marker.role = id === 25544 ? 'iss' : id === selectedId ? 'selected' : 'sat';
      marker.selected = id === selectedId;
      marker.name = catalog.byId.get(id)?.name ?? '';
      markerCount += 1;
    }
    updateLunar(date);
    earth?.syncMarkers(markerPool, markerCount);
    updateTracks(date);
    const historyMinutes = Number(els.historyWindow.value) || 90;
    const historyKey = `${selectedId}:${Math.round(simMs / 20000)}:${historyMinutes}:${historyAnchor ?? 0}`;
    if (historyKey !== lastHistoryKey && now - lastHistoryAt > 400) {
      lastHistoryKey = historyKey;
      lastHistoryAt = now;
      const satrec = catalog.satrecFor(selectedId);
      if (!satrec) earth?.setHistory(null);
      else {
        const start = historyAnchor ?? simMs - historyMinutes * 60_000;
        const minutes = Math.max(1, (simMs - start) / 60_000);
        earth?.setHistory(sampleHistory(satrec, date, minutes));
      }
    }
    labels(date);
    earth?.render();
    fpsFrames += 1;
    if (now - fpsSince >= 500) {
      const fps = Math.round((fpsFrames * 1000) / (now - fpsSince));
      els.fps.textContent = `${fps} FPS`;
      els.fps.className = `pill num ${fps >= 50 ? 'ok' : fps >= 25 ? 'warn' : 'bad'}`;
      fpsFrames = 0;
      fpsSince = now;
    }
  };

  const frame = (now: number) => {
    if (disposed) return;
    // The toolbar list stays open under its guide and offline card. Unlike
    // Tonight’s sky it leaves playback and individual satellite updates running.
    const pauseSimulation = modelViewer.isOpen() || surfaceImagery.isOpen() || tonight.isOpen();
    const globeCovered = pauseSimulation || tonight.isStandaloneListOpen();
    if (globeCovered) {
      fpsFrames = 0;
      fpsSince = now;
      earth?.resetFrameTiming();
    }
    if (pauseSimulation) {
      lastReal = now;
      rafId = requestAnimationFrame(frame);
      return;
    }
    const dt = Math.min(0.05, (now - lastReal) / 1000);
    lastReal = now;
    if (followNow && (!playing || speed === 1)) simMs = Date.now();
    else if (playing) {
      simMs += dt * speed * 1000;
      ensureSpan();
    }
    if (historyEnd != null && simMs >= historyEnd) {
      simMs = historyEnd;
      playing = false;
      historyAnchor = null;
      historyEnd = null;
      paintChrome();
      schedulePasses();
    }
    if (solarViewer.isOpen()) {
      solarViewer.refresh(simMs);
      rafId = requestAnimationFrame(frame);
      return;
    }
    const date = new Date(simMs);
    const ids = visibleIds();
    if (catalog.byId.has(25544)) propOne(25544, date);
    if (selectedId) propOne(selectedId, date);
    if (!playing && lastPausedSim !== simMs) {
      cursor = 0;
      covered = false;
      lastPausedSim = simMs;
    }
    if (playing || !covered) {
      const budget = ids.length > 2500 || Math.abs(speed) >= 120 ? 220 : 80;
      for (let i = 0; i < budget && ids.length; i += 1) {
        if (cursor >= ids.length) {
          cursor = 0;
          if (!playing) covered = true;
          break;
        }
        propOne(ids[cursor], date);
        cursor += 1;
      }
      if (!playing && cursor >= ids.length) {
        covered = true;
        cursor = 0;
      }
    }
    if (playing) covered = false;
    if (!globeCovered && shellRebuildPending) rebuildStarlink();
    const shellEnabled = enabled.has('starlink') && starlinkIds.length > 0;
    const updateShell = !globeCovered && shellEnabled;
    const resumeShell = updateShell && shellSuspended && simMs !== shellApplied;
    shellSuspended = globeCovered;
    if (!updateShell) shellClient?.cancel();
    if (resumeShell || (!globeCovered && !shellEnabled && shellApplied !== null)) {
      // Keep the catalog live while waiting for fresh shell coordinates.
      starlinkReady.fill(0);
      starlinkXyz.fill(0);
      invalidateShellMap();
      if (densityOn) els.distro.getContext('2d')?.clearRect(0, 0, els.distro.width, els.distro.height);
      shellApplied = null;
      // The CPU fallback replaces the points synchronously below.
      if (!shellEnabled || shellClient?.available) earth?.setShellPositions(new Float32Array(), new Float32Array());
    }
    if (updateShell && shellClient?.available && (shellApplied === null || Math.abs(simMs - shellApplied) > 200)) {
      shellClient.request(simMs);
    } else if (updateShell && !shellClientLoading && !shellClient?.available) {
      const budget = 240;
      for (let n = 0; n < budget; n += 1) {
        const index = starlinkCursor % starlinkIds.length;
        starlinkCursor += 1;
        const id = starlinkIds[index];
        propOne(id, date);
        const state = states.get(id);
        if (!state) continue;
        starlinkLat[index] = state.latDeg;
        starlinkLon[index] = state.lonDeg;
        starlinkAlt[index] = state.altKm;
        starlinkReady[index] = 1;
      }
      if (starlinkXyz.length !== starlinkIds.length * 3) starlinkXyz = new Float32Array(starlinkIds.length * 3);
      for (let i = 0; i < starlinkIds.length; i += 1) {
        if (!starlinkReady[i]) continue;
        const scene = latLonAltToScene(starlinkLat[i], starlinkLon[i], starlinkAlt[i]);
        starlinkXyz[i * 3] = scene.x;
        starlinkXyz[i * 3 + 1] = scene.y;
        starlinkXyz[i * 3 + 2] = scene.z;
      }
      earth?.setShellPositions(starlinkXyz, starlinkIncl);
      shellApplied = simMs;
    }
    if (now - lastCountAt > 200) {
      lastCountAt = now;
      paintCountdown();
      if (pinned.length) {
        if (globeCovered && shellEnabled && !shellClient?.available) {
          for (const id of pinned) if (id !== selectedId && catalog.byId.get(id)?.group === 'starlink') propOne(id, date);
        }
        paintCompare();
      }
      paintLayers();
    }
    if (mapOn && now - lastMapAt > 500) {
      lastMapAt = now;
      drawMap();
      paintLayers();
    }
    if (!scrubbing) {
      const slider = String(timeToSlider(simMs));
      if (els.scrub.value !== slider) els.scrub.value = slider;
    }
    const offset = simMs - Date.now();
    const realtime = followNow && (!playing || speed === 1);
    const clockText = formatUtc(simMs);
    if (els.clock.textContent !== clockText) els.clock.textContent = clockText;
    const modeText = realtime ? translate(lang, 'realtime') : `${translate(lang, 'simulated')} ${formatOffset(offset, lang)}`;
    if (els.clockMode.textContent !== modeText) els.clockMode.textContent = modeText;
    const modeClass = realtime ? 'live' : '';
    if (els.clockMode.className !== modeClass) els.clockMode.className = modeClass;
    if (now - lastPanel > 150) {
      paintMetrics(date);
      paintBanner();
      lastPanel = now;
    }
    if (!globeCovered) renderGlobe(now, date, ids);
    if (now - lastHashAt > 1000) {
      lastHashAt = now;
      const external = parseUrlState(window.location.hash);
      if (external.satId && external.satId !== selectedId && window.location.hash !== lastHash) {
        // A pasted/shared hash wins over our own periodic rewrite.
        selectedId = external.satId;
        trackKey = '';
        lastHistoryKey = '';
        paintList();
        ensureSatcat();
        if (external.timeMs) {
          simMs = external.timeMs;
          followNow = false;
          playing = false;
          ensureSpan();
        }
        lastHash = window.location.hash;
        paintChrome();
        schedulePasses();
      } else {
        const hash = formatUrlState(selectedId, simMs);
        if (hash !== lastHash && hash !== window.location.hash) {
          lastHash = hash;
          window.history.replaceState(null, '', hash);
        }
      }
    }
    rafId = requestAnimationFrame(frame);
  };
  rafId = requestAnimationFrame(frame);
  attachPageHideCleanup(window, () => {
    disposed = true;
    cancelAnimationFrame(rafId);
    window.clearInterval(passCountdownTimer);
    window.clearInterval(clockTimer);
    window.clearInterval(ipTimer);
    window.clearInterval(kpTimer);
    if (passTimer != null) window.clearTimeout(passTimer);
    window.clearTimeout(radarTimer);
    if (remindTimer != null) window.clearTimeout(remindTimer);
    radarRequest?.abort();
    feedList.forEach(feed => feed.dispose());
    disposeViewBar();
    lifecycle.abort();
    screeningClient?.dispose();
    shellClient?.dispose();
    earth?.dispose();
  }, lifeSignal);
  void loadLaunchSites().then((sites) => {
    launchSites = sites;
    paintLibrary();
  });
  await catalog.init();
  scheduleIdle(() => void ensureCities(), 2500);
  ensureSatcat();
}
