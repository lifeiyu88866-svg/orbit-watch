import type { City, Pass, SatEntry } from '../types';
import type { PassForecast } from '../orbit/passes';
import { lookAt, nextPassCountdown } from '../orbit/passes';
import { asNumber, decayRisk, meanElements, periodMinutes } from '../orbit/metrics';
import { latLonAltToScene } from '../orbit/geo';
import type { OrbitSnapshot } from '../orbit/compare';
import type { DensityCell } from '../orbit/density';
import { groundProjection } from '../orbit/groundtrack';
import type { TleSet } from '../orbit/legacy';
import type { sampleHistory as SampleHistoryFn } from '../orbit/history';
import type { RunPlanOptions } from '../orbit/plan-run';
import { isSunlit, sunDirectionEci } from '../orbit/visibility';
import { sampleSkyTrack } from '../orbit/sky';
import type { ApproachEvent } from '../orbit/screening';
import { sanitizeWatchlist, toggleWatchlist } from './watchlist';
import type { ObservationPlan } from '../orbit/plan';
import { gstime, propagate } from '../orbit/sgp4';
import type { ScreeningClient } from '../orbit/screening-client';
import type { ShellClient } from '../orbit/shell-client';
import { propagateState, sampleOrbit, satrecFromOmm, type StateVector } from '../orbit/propagate';
import type { LunarSystem } from '../orbit/lunar-system';
import { createCityLoader, loadCityIndexInWorker, nearestCity, resolveLocal, suggestCities, type CityIndex } from '../data/cities';
import { EXTRA_GROUPS, searchNominatim, type OsmPlace } from '../data/celestrak';
import { Catalog, filterSatellites, type CatalogSort, type OrbitRegime } from '../data/catalog';
import type { LibraryStatus, formatOmmFields as FormatOmmFieldsFn, formatSatcatFields as FormatSatcatFieldsFn, formatSatcatStatus as FormatSatcatStatusFn } from '../data/library';
import type { GroundStation, StationLoad } from '../data/stations';
import { formatGroupLoadStatus } from '../data/retry';
import { CONSOLE_KEY, CONSOLE_MODULES, loadConsole, saveConsole, type ConsoleModule, type ConsoleState } from './console';
import type { drawDensity as DrawDensityFn } from './density-view';
import type { drawDistribution as DrawDistributionFn, DistroPoint } from './distribution';
import { elementFacts, formatAge, formatElementBanner, formatUtc, headerPill } from '../data/status';
import { applyLanguage, detectLanguage, ensureLanguage, isLanguageLoaded, languageFailed, localeFallbackNotice, translate, type I18nKey, type Lang } from '../i18n';
import type { IpLocation } from '../data/ip-location';
import { createTogglePrefs, formatClockLine, formatDuration, formatInstant, formatNumber, formatOffset, nextPassInMs, readJsonStorage, readStorage, reminderDelayMs, resolveEscapePanel, resolveFocusTarget, runKeyAction, setExpanded, setPressed, syncToggleState, triggerBlobDownload, writeStorage } from './format';
import type { Feed, FeedPoint } from '../data/point-feeds';
import { EarthView, type LunarView, type Marker } from '../scene/earth';
import { formatUrlState, parseUrlState } from './url-state';
import {
  VIEW_BAR_EDGE_PX,
  computeRevealScrollLeft,
  computeViewBarClip,
  findPageTarget,
  itemEnd,
} from './view-bar-math';
import {
  buildOrbitSnapshot,
  hasCompareChartData,
} from './compare-panel';
import {
  APOLLO_SITES,
  createLunarSystemLoader,
} from './lunar-panel';
import {
  PREFS_KEY,
  invalidCoordKeys,
  parseStoredPrefs,
  serializePrefs,
} from './observer-prefs';
import { spacecraftModelFor } from '../scene/model-library';
import {
  createLazyModelViewer,
  createLazySolarView,
  createLazySurfaceImagery,
  createLazyTonight,
} from './lazy-modals';
import {
  RADAR_STALE_MS,
  createIdleScheduler,
  createLatestSlot,
  createRetryGate,
  loadChartsModule,
  loadCompareModule,
  loadCsvModule,
  loadDensityModule,
  loadDensityViewModule,
  loadDistributionModule,
  loadHistoryModule,
  loadIcsModule,
  loadIpLocationModule,
  loadLegacyModule,
  loadLibraryModule,
  loadLunarSystemModule,
  loadPlanRunModule,
  loadPointFeedsModule,
  loadPrefsIoModule,
  loadRadarModule,
  loadScreeningClientModule,
  loadScreeningModule,
  loadShellClientModule,
  loadStationsModule,
  attachPageHideCleanup,
} from './lazy-modules';
import {
  decideStarlinkClick,
  resolveShellReplay,
  resolveStarlinkFailure,
  shouldSkipShellRebuild,
} from './starlink-state';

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
  const update = () => {
    const clip = computeViewBarClip(bar.scrollLeft, bar.clientWidth, bar.scrollWidth, items, VIEW_BAR_EDGE_PX);
    prev.hidden = clip.hidePrev;
    next.hidden = clip.hideNext;
    bar.style.clipPath = `inset(0 ${clip.to}px 0 ${clip.from}px)`;
    return clip.firstVisibleIndex === -1 ? undefined : items[clip.firstVisibleIndex];
  };
  const reveal = (item: HTMLElement) => {
    bar.scrollLeft = computeRevealScrollLeft(bar.scrollLeft, bar.clientWidth, item, VIEW_BAR_EDGE_PX);
    update();
  };
  const page = (forward: boolean) => {
    const target = findPageTarget(bar.scrollLeft, bar.clientWidth, items, forward, VIEW_BAR_EDGE_PX);
    if (!target) return;
    const item = items[target.index];
    bar.scrollLeft = target.scrollLeft;
    update();
    if (forward ? next.hidden : prev.hidden) focusQuiet(item);
  };
  prev.onclick = () => page(false);
  next.onclick = () => page(true);
  on(bar, 'scroll', update);
  on(bar, 'scrollend', () => {
    // A swipe can stop between two long translations with neither fully visible.
    if (update()) return;
    const middle = items.find(b => itemEnd(b) >= bar.scrollLeft + bar.clientWidth / 2);
    if (middle) reveal(middle);
  });
  for (const item of items) {
    on(item, 'focus', () => reveal(item));
    onClick(item, () => reveal(item));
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

const focusQuiet = (el: HTMLElement | null | undefined) => el?.focus({ preventScroll: true });
const mk = <K extends keyof HTMLElementTagNameMap>(tag: K) => document.createElement(tag);
function on<K extends keyof MediaQueryListEventMap>(el: MediaQueryList, ev: K, fn: (event: MediaQueryListEventMap[K]) => void, opts?: AddEventListenerOptions): void;
function on<K extends keyof HTMLElementEventMap>(el: EventTarget, ev: K, fn: (event: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions): void;
function on(el: EventTarget, ev: string, fn: EventListenerOrEventListenerObject, opts?: AddEventListenerOptions): void;
function on(el: EventTarget, ev: string, fn: EventListenerOrEventListenerObject, opts?: AddEventListenerOptions): void { el.addEventListener(ev, fn, opts); }
const onClick = (el: EventTarget, fn: (event: MouseEvent) => void) => on(el, 'click', fn as EventListener);
const onChange = (el: EventTarget, fn: (event: Event) => void) => on(el, 'change', fn);
const setText = (el: { textContent: string | null }, text: string) => { el.textContent = text; };
const errMsg = (error: unknown, fallback = 'error') => error instanceof Error ? error.message : fallback;

export async function startApp(): Promise<void> {
  const elPill = must<HTMLButtonElement>('status-pill');
  const elIpInfo = must<HTMLButtonElement>('ip-info');
  const elWallClock = must<HTMLElement>('wall-clock');
  const elKpInfo = must<HTMLElement>('kp-info');
  const elFps = must<HTMLElement>('fps');
  const elLang = must<HTMLSelectElement>('lang-select');
  const elFullscreen = must<HTMLButtonElement>('fullscreen');
  const elThemeToggle = must<HTMLButtonElement>('theme-toggle');
  const elQualityToggle = must<HTMLButtonElement>('quality-toggle');
  const elRefresh = must<HTMLButtonElement>('refresh');
  const elSearch = must<HTMLInputElement>('search');
  const elWatchOnly = must<HTMLInputElement>('watch-only');
  const elSortBy = must<HTMLSelectElement>('sort-by');
  const elRegime = must<HTMLSelectElement>('regime');
  const elPrefsExport = must<HTMLButtonElement>('prefs-export');
  const elCatalogCsv = must<HTMLButtonElement>('catalog-csv');
  const elPrefsImport = must<HTMLButtonElement>('prefs-import');
  const elPrefsFile = must<HTMLInputElement>('prefs-file');
  const elAltMin = must<HTMLInputElement>('alt-min');
  const elAltMax = must<HTMLInputElement>('alt-max');
  const elIncMin = must<HTMLInputElement>('inc-min');
  const elIncMax = must<HTMLInputElement>('inc-max');
  const elSearchRemote = must<HTMLButtonElement>('search-remote');
  const elGroups = must<HTMLDivElement>('groups');
  const elListMeta = must<HTMLDivElement>('list-meta');
  const elListScroll = must<HTMLDivElement>('list-scroll');
  const elListSpacer = must<HTMLDivElement>('list-spacer');
  const elListRows = must<HTMLDivElement>('list-rows');
  const elAddGroup = must<HTMLSelectElement>('add-group');
  const elLoadNote = must<HTMLDivElement>('load-note');
  const elSatName = must<HTMLDivElement>('sat-name');
  const elSatId = must<HTMLDivElement>('sat-id');
  const elAlt = must<HTMLElement>('metric-alt');
  const elSpd = must<HTMLElement>('metric-spd');
  const elInc = must<HTMLElement>('metric-inc');
  const elPer = must<HTMLElement>('metric-per');
  const elLat = must<HTMLElement>('metric-lat');
  const elLon = must<HTMLElement>('metric-lon');
  const elApo = must<HTMLElement>('metric-apo');
  const elPeri = must<HTMLElement>('metric-peri');
  const elEcc = must<HTMLElement>('metric-ecc');
  const elSun = must<HTMLElement>('metric-sun');
  const elEpoch = must<HTMLElement>('metric-epoch');
  const elAge = must<HTMLElement>('metric-age');
  const elFocusSat = must<HTMLButtonElement>('focus-sat');
  const elBanner = must<HTMLDivElement>('banner');
  const elCity = must<HTMLInputElement>('city-input');
  const elCityGo = must<HTMLButtonElement>('city-go');
  const elSuggest = must<HTMLUListElement>('city-suggest');
  const elCityNote = must<HTMLDivElement>('city-note');
  const elResolved = must<HTMLDivElement>('resolved');
  const elModeSky = must<HTMLInputElement>('mode-sky');
  const elModeRegion = must<HTMLInputElement>('mode-region');
  const elVisibleOnly = must<HTMLInputElement>('visible-only');
  const elMinEl = must<HTMLInputElement>('min-el');
  const elRadius = must<HTMLInputElement>('radius');
  const elWindow = must<HTMLSelectElement>('window');
  const elCoordLat = must<HTMLInputElement>('coord-lat');
  const elCoordLon = must<HTMLInputElement>('coord-lon');
  const elCoordH = must<HTMLInputElement>('coord-h');
  const elCoordGo = must<HTMLButtonElement>('coord-go');
  const elCoordError = must<HTMLDivElement>('coord-error');
  const elFocusCity = must<HTMLButtonElement>('focus-city');
  const elLook = must<HTMLDivElement>('look-now');
  const elCountdown = must<HTMLDivElement>('countdown');
  const elHistoryWindow = must<HTMLSelectElement>('history-window');
  const elHistoryPlay = must<HTMLButtonElement>('history-play');
  const elLibraryStatus = must<HTMLDivElement>('library-status');
  const elLibraryBody = must<HTMLElement>('library-body');
  const elViewGlobe = must<HTMLButtonElement>('view-globe');
  const elViewDistro = must<HTMLButtonElement>('view-distro');
  const elDistro = must<HTMLCanvasElement>('distro');
  const elStarlinkBtn = must<HTMLButtonElement>('toggle-starlink');
  const elStationsBtn = must<HTMLButtonElement>('toggle-stations');
  const elLayerNote = must<HTMLDivElement>('layer-note');
  const elStationCard = must<HTMLDivElement>('station-card');
  const elStationTitle = must<HTMLElement>('station-title');
  const elStationBody = must<HTMLElement>('station-body');
  const elStationSource = must<HTMLElement>('station-source');
  const elStationClose = must<HTMLButtonElement>('station-close');
  const elStationFilter = must<HTMLInputElement>('station-filter');
  const elStationResults = must<HTMLDivElement>('station-results');
  const elViewDensity = must<HTMLButtonElement>('view-density');
  const elViewTrack = must<HTMLButtonElement>('view-track');
  const elConsoleBtn = must<HTMLButtonElement>('console-btn');
  const elConsolePanel = must<HTMLDivElement>('console-panel');
  const elConsoleClose = must<HTMLButtonElement>('console-close');
  const elConsoleOptions = must<HTMLDivElement>('console-options');
  const elScreenGo = must<HTMLButtonElement>('screen-go');
  const elScreenKm = must<HTMLInputElement>('screen-km');
  const elScreenHours = must<HTMLInputElement>('screen-hours');
  const elScreenList = must<HTMLDivElement>('screen-list');
  const elScreenChart = must<HTMLCanvasElement>('screen-chart');
  const elScreenLegend = must<HTMLDivElement>('screen-legend');
  const elScreenExport = must<HTMLButtonElement>('screen-export');
  const elScreenCsv = must<HTMLButtonElement>('screen-csv');
  const elComparePin = must<HTMLButtonElement>('compare-pin');
  const elCompareClear = must<HTMLButtonElement>('compare-clear');
  const elCompareCsv = must<HTMLButtonElement>('compare-csv');
  const elCompareBody = must<HTMLDivElement>('compare-body');
  const elCompareChart = must<HTMLCanvasElement>('compare-chart');
  const elCompareLegend = must<HTMLDivElement>('compare-legend');
  const elPlanGo = must<HTMLButtonElement>('plan-go');
  const elPlanWatch = must<HTMLButtonElement>('plan-watch');
  const elPlanBody = must<HTMLDivElement>('plan-body');
  const elPlanExport = must<HTMLButtonElement>('plan-export');
  const elPlanCsv = must<HTMLButtonElement>('plan-csv');
  const elHistoryCompare = must<HTMLButtonElement>('history-compare');
  const elHistoryBody = must<HTMLDivElement>('history-body');
  const elHistoryExport = must<HTMLButtonElement>('history-export');
  const elHistoryChart = must<HTMLCanvasElement>('history-chart');
  const elHistoryLegend = must<HTMLDivElement>('history-legend');
  const elPassMeta = must<HTMLDivElement>('pass-meta');
  const elPassCountdown = must<HTMLDivElement>('pass-countdown');
  const elPassList = must<HTMLDivElement>('pass-list');
  const elSkyChart = must<HTMLCanvasElement>('sky-chart');
  const elSkyLegend = must<HTMLDivElement>('sky-legend');
  const elPlay = must<HTMLButtonElement>('play');
  const elSpeed = must<HTMLSelectElement>('speed');
  const elScrub = must<HTMLInputElement>('scrub');
  const elNow = must<HTMLButtonElement>('now');
  const elClock = must<HTMLDivElement>('clock');
  const elClockMode = must<HTMLDivElement>('clock-mode');
  const elAutoRotate = must<HTMLInputElement>('auto-rotate');
  const elHud = must<HTMLDivElement>('hud');

  const disposeViewBar = mountViewBar();
  const lifecycle = new AbortController();
  const { signal: lifeSignal } = lifecycle;
  let disposed = false;
  let rafId = 0;
  let passTimer: number | null = null;
  let lang = detectLanguage();
  const tr = (key: I18nKey) => translate(lang, key);
  applyLanguage(lang);
  let earth: EarthView | null = null;
  try {
    earth = new EarthView(must<HTMLCanvasElement>('globe'), must<HTMLDivElement>('labels'));
  } catch (error) {
    // Keep the required child so the panel and radar fallback can still start.
    elHud.replaceChildren(`${tr('webgl')} ${errMsg(error, '')}`, must('moon-info'));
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
    setText(elThemeToggle, tr(theme === 'glass' ? 'themeGlass' : 'themeSolid'));
  };
  const savePrefs = () => {
    const coords = observer?.kind === 'coords'
      ? { lat: observer.lat, lon: observer.lon, heightM: observer.heightM }
      : null;
    writeStorage(PREFS_KEY, serializePrefs({ coords, visibleOnly: elVisibleOnly.checked, pinned, watchlist, theme }));
  };
  try {
    const prefs = parseStoredPrefs(readStorage(PREFS_KEY), sanitizeWatchlist);
    if (prefs.visibleOnly) elVisibleOnly.checked = true;
    theme = prefs.theme;
    watchlist = prefs.watchlist;
    pinned = prefs.pinned;
    const c = prefs.coords;
    if (c) {
      elCoordLat.value = String(c.lat);
      elCoordLon.value = String(c.lon);
      elCoordH.value = String(c.heightM);
      observer = { kind: 'coords', lat: c.lat, lon: c.lon, heightM: c.heightM, tz: null, tzNote: '' };
    }
  } catch {
    // storage unavailable; defaults apply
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
    if (remindTimer != null) clearTimeout(remindTimer);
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
  let satcatFor = 0;
  let satcatRes: LibraryStatus | null = null;
  let satcatFailed = false;
  const liveMsgs = new Map<HTMLElement, { text: string; render: () => string }>();
  const showMsg = (el: HTMLElement, render: () => string) => {
    const text = render();
    setText(el, text);
    liveMsgs.set(el, { text, render });
  };
  const moduleFail = (key: I18nKey) => tr('moduleLoadFail').replace('{name}', tr(key));
  const lazyOnce = <T>(
    gate: ReturnType<typeof createRetryGate>,
    load: () => Promise<T>,
    onOk: (mod: T) => void,
    onFail?: () => void,
  ) => {
    let busy = false;
    return () => {
      if (busy || gate.skip()) return;
      busy = true;
      void load()
        .then((mod) => { gate.ok(); onOk(mod); })
        .catch(() => { gate.fail(); onFail?.(); })
        .finally(() => { busy = false; });
    };
  };
  let formatOmmFieldsFn: typeof FormatOmmFieldsFn | null = null;
  let formatSatcatFieldsFn: typeof FormatSatcatFieldsFn | null = null;
  let formatSatcatStatusFn: typeof FormatSatcatStatusFn | null = null;
  let stationLoad: StationLoad | null = null;
  let stationsFailed = false;
  let stationsOn = false;
  let mapOn = false;
  let densityOn = false;
  let trackOn = false;
  let densityAt = 0;
  let densityCache: { cells: DensityCell[]; title: string } | null = null;
  let densityKey = '';
  let densityJob: symbol | null = null;
  let densityGenSent = -1;
  let consoleState: ConsoleState = loadConsole(readStorage(CONSOLE_KEY));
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
  const pendingShellOmm = createLatestSlot<Parameters<ShellClient['init']>[0]>();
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
  const clearTrack = (withTrack = true) => { if (withTrack) trackKey = ''; lastHistoryKey = ''; };
  let lastHistoryAt = 0;
  let lastMapAt = 0;
  let lastCountAt = 0;
  let filterKey = '';
  let filteredCache: ReturnType<typeof filterSatellites> = [];
  let catalogGen = 0;

  for (const group of EXTRA_GROUPS) {
    const option = mk('option');
    option.value = group;
    setText(option, group);
    elAddGroup.append(option);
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
        detail: `${tr('geonames')} ${city.id} · ${city.lat.toFixed(5)}, ${city.lon.toFixed(5)} · ${city.tz} · ${tr('population')} ${city.pop.toLocaleString()}`,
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
        detail: `${tr('osm')} ${observer.osmId} · ${observer.lat.toFixed(5)}, ${observer.lon.toFixed(5)}\n${observer.tzNote}`,
      };
    }
    return {
      kind: observer.kind,
      lat: observer.lat,
      lon: observer.lon,
      heightKm: observer.heightM / 1000,
      tz: observer.tz,
      label: `${observer.lat.toFixed(4)}, ${observer.lon.toFixed(4)}`,
      detail: `${tr('userCoords')}\n${observer.tzNote}`,
    };
  };

  const surfaceImagery = createLazySurfaceImagery({ language: () => lang, start: placeOf, onLocaleState: () => paintLocaleNotice() });

  const paintChrome = () => {
    setText(elPlay, playing ? tr('pause') : tr('play'));
    setText(elFullscreen, document.fullscreenElement
      ? tr('exitFullscreen')
      : tr('fullscreen'));
    elLang.value = lang;
    document.body.classList.toggle('region', elModeRegion.checked);
  };

  const paintBanner = () => {
    const entry = catalog.byId.get(selectedId) ?? null;
    const facts = elementFacts(entry, Date.now(), {
      liveError: catalog.groupErrors.length ? catalog.groupErrors.join('; ') : null,
      pendingLive: catalog.pendingLive,
    });
    const banner = formatElementBanner(facts, lang);
    setText(elBanner, banner.text);
    elBanner.className = `banner ${banner.level}`;
    const pill = headerPill(facts, lang, catalog.groupErrors.length > 0);
    setText(elPill, pill.text);
    elPill.className = `pill ${pill.level}`;
    elPill.title = banner.text;
  };

  const paintResolved = () => {
    const view = placeOf();
    setText(elResolved, view ? `${tr('resolved')}: ${view.label}\n${view.detail}` : '');
    const radius = elModeRegion.checked ? Number(elRadius.value) : null;
    earth?.setObserver(view ? { lat: view.lat, lon: view.lon, label: view.label } : null, radius);
  };

  const drawSkyChart = (pass: Pass | null, view: PlaceView, skyMode: boolean) => {
    const canvas = elSkyChart;
    const satrec = catalog.satrecFor(selectedId);
    if (!pass || !skyMode || !satrec || pass.riseMs == null || pass.setMs == null) {
      canvas.hidden = true;
      setText(elSkyLegend, '');
      return;
    }
    void loadChartsModule()
      .then((mod) => {
        if (disposed) return;
        mod.renderSkyChart(canvas, elSkyLegend, pass, satrec, view, skyMode, lang);
        syncChartsLang(mod);
      })
      .catch(() => {});
  };

  // A forecast keeps its displayed reference time as the clock ticks. Explicit jumps reschedule it.
  const currentPrediction = () => {
    if (!prediction || prediction.entry !== catalog.byId.get(selectedId) || prediction.site !== observer) return null;
    const { options } = prediction;
    return options.mode === (elModeRegion.checked ? 'region' : 'sky')
      && options.minElevationDeg === Number(elMinEl.value) && options.radiusKm === Number(elRadius.value)
      && options.windowHours === Number(elWindow.value) ? prediction : null;
  };
  const shown = (forecast: PassForecast) => elVisibleOnly.checked
    ? forecast.passes.filter(pass => pass.visibleLikely) : forecast.passes;

  const paintPassCountdown = () => {
    const result = currentPrediction();
    if (!result) {
      setText(elPassCountdown, '');
      return;
    }
    const inMs = nextPassInMs(shown(result.forecast), Date.now());
    setText(elPassCountdown, inMs == null
      ? ''
      : tr('nextPassIn').replace('{time}', formatDuration(inMs / 1000, lang)));
  };
  const passCountdownTimer = window.setInterval(paintPassCountdown, 1000);
  const paintPasses = () => {
    const result = currentPrediction();
    exportPasses.disabled = remindPass.disabled = !result;
    paintPassCountdown();
    elPassList.replaceChildren();
    elSkyChart.hidden = true;
    setText(elSkyLegend, '');
    if (!result) {
      setText(elPassMeta, tr(!observer ? 'noCity' : pendingPasses ? 'calculating' : 'propagationFailed'));
      return;
    }
    const { entry, view, forecast } = result;
    const facts = elementFacts(entry, Date.now(), {
      liveError: catalog.groupErrors.length ? catalog.groupErrors.join('; ') : null,
      pendingLive: catalog.pendingLive,
    });
    const originWord =
      facts.origin === 'live' ? 'LIVE' : facts.origin === 'cached' ? 'CACHED' : facts.origin === 'bundled' ? 'BUNDLED' : 'NO ELEMENTS';
    const head = `${entry.name} · ${originWord} · epoch ${facts.epochMs == null ? '—' : formatUtc(facts.epochMs)} · ${tr('passAfter')} ${formatUtc(forecast.referenceMs)} · ${forecast.windowHours} h · ${tr('geometric')}`;
    if (!forecast.passes.length) {
      setText(elPassMeta, `${head}\n${tr('noPass')}`);
      return;
    }
    const shownPasses = shown(forecast);
    setText(elPassMeta, elVisibleOnly.checked
      ? `${head}\n${tr('visibleFilter').replace('{shown}', String(shownPasses.length)).replace('{total}', String(forecast.passes.length))}`
      : head);
    const sky = forecast.mode === 'sky';
    shownPasses.forEach((pass, index) => {
      const card = mk('article');
      card.className = 'pass';
      const title = mk('h3');
      const flags = [
        pass.inProgress ? tr('inProgress') : '',
        pass.kind === 'continuous' ? tr(sky ? 'continuous' : 'continuousRegion') : '',
        pass.kind === 'clipped' && !pass.riseExact ? tr(sky ? 'noRise' : 'noEnter') : '',
        pass.kind === 'clipped' && !pass.setExact ? tr(sky ? 'noSet' : 'noLeave') : '',
      ].filter(Boolean);
      setText(title, `${tr('next')} ${index + 1}${flags.length ? ` · ${flags.join(' · ')}` : ''}`);
      card.append(title);
      const addRow = (name: string, text: string) => {
        const row = mk('div');
        row.className = 'pass-row';
        const label = mk('span');
        setText(label, name);
        const value = mk('span');
        setText(value, text);
        row.append(label, value);
        card.append(row);
      };
      const add = (name: string, ms: number | null) => {
        if (ms == null) addRow(name, '—');
        else {
          const formatted = formatInstant(ms, view.tz);
          addRow(name, view.tz && formatted.local ? `${formatted.local} · ${formatted.utc}` : formatted.utc);
        }
      };
      add(sky ? tr('rise') : tr('enters'), pass.riseMs);
      add(sky ? tr('culmination') : tr('closest'), pass.culminationMs);
      add(sky ? tr('set') : tr('leaves'), pass.setMs);
      addRow(tr('duration'), pass.durationSec == null ? '—' : formatDuration(pass.durationSec, lang));
      addRow(tr('maxEl'), `${formatNumber(pass.maxElevationDeg, 1)}° · ${tr('azimuth')} ${formatNumber(pass.azimuthDeg, 0)}°`);
      const visText = pass.visibleLikely
        ? tr('visibleLikely')
        : !pass.sunlit
          ? tr('eclipsed')
          : tr('daylight');
      addRow(tr('visibility'), `${visText} · ${tr('sunEl')} ${formatNumber(pass.observerSunElDeg, 1)}°`);
      if (!sky) addRow(tr('minRange'), `${formatNumber(pass.minGroundKm, 0)} km`);
      elPassList.append(card);
    });
    drawSkyChart(shownPasses[0] ?? null, view, sky);
  };

  const schedulePasses = () => {
    const token = ++passToken;
    prediction = null;
    cancelReminder();
    setText(elCountdown, '');
    const site = observer;
    const view = placeOf();
    const entry = catalog.byId.get(selectedId);
    pendingPasses = !!(site && entry && catalog.satrecFor(entry.noradId));
    paintPasses();
    if (!site || !view || !entry || !pendingPasses || scrubbing) return;
    if (passTimer != null) clearTimeout(passTimer);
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
        windowHours: Number(elWindow.value) || 24,
        mode: elModeRegion.checked ? 'region' as const : 'sky' as const,
        minElevationDeg: Number(elMinEl.value),
        radiusKm: Number(elRadius.value),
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
      altMinKm: rangeValue(elAltMin),
      altMaxKm: rangeValue(elAltMax),
      incMinDeg: rangeValue(elIncMin),
      incMaxDeg: rangeValue(elIncMax),
    };
    const key = `${catalogGen}|${elSearch.value}|${[...enabled].sort().join(',')}|${JSON.stringify(ranges)}|${elWatchOnly.checked ? watchlist.join(',') : ''}|${elSortBy.value}|${elRegime.value}`;
    if (key !== filterKey) {
      filterKey = key;
      filteredCache = filterSatellites(catalog.entries, elSearch.value, enabled, ranges, elSortBy.value as CatalogSort, elRegime.value as OrbitRegime);
      if (!elSearch.value.trim()) filteredCache = filteredCache.filter((entry) => entry.group !== 'starlink');
      if (elWatchOnly.checked) filteredCache = filteredCache.filter((entry) => watchlist.includes(entry.noradId));
    }
    return filteredCache;
  };

  const paintList = () => {
    const filtered = currentFiltered();
    const batch = catalog.entries.length > 2500 ? ` · ${tr('batching')}` : '';
    const pending = catalog.pendingLive ? ' · CelesTrak…' : '';
    setText(elListMeta, `${filtered.length} ${tr('shown')} / ${catalog.entries.length} ${tr('satellites')}${pending}${batch}`);
    const rowH = 34;
    const scroll = elListScroll.scrollTop;
    const viewH = elListScroll.clientHeight || 400;
    const start = Math.max(0, Math.floor(scroll / rowH) - 3);
    const end = Math.min(filtered.length, Math.ceil((scroll + viewH) / rowH) + 3);
    elListSpacer.style.height = `${filtered.length * rowH}px`;
    elListRows.style.transform = `translateY(${start * rowH}px)`;
    elListRows.replaceChildren();
    for (let i = start; i < end; i += 1) {
      const entry = filtered[i];
      const button = mk('button');
      button.type = 'button';
      button.className = `row${entry.noradId === selectedId ? ' selected' : ''}`;
      button.dataset.norad = String(entry.noradId);
      const name = mk('span');
      name.className = 'name';
      setText(name, entry.name);
      const id = mk('span');
      id.className = 'id num';
      setText(id, String(entry.noradId));
      const star = mk('span');
      star.className = 'star';
      star.dataset.star = String(entry.noradId);
      star.title = tr('watchToggle');
      setText(star, watchlist.includes(entry.noradId) ? '★' : '☆');
      button.append(name, id, star);
      elListRows.append(button);
    }
  };

  const paintGroups = () => {
    const groups = [...new Set(catalog.entries.map((entry) => entry.group))].sort();
    const sig = groups.join('|');
    for (const group of groups) {
      if (!enabled.has(group) && !disabled.has(group)) enabled.add(group);
    }
    if (sig === groupSig) {
      elGroups.querySelectorAll<HTMLInputElement>('input').forEach((input) => {
        const group = input.parentElement?.dataset.group;
        if (group) input.checked = enabled.has(group);
      });
      return;
    }
    groupSig = sig;
    elGroups.replaceChildren();
    for (const group of groups) {
      const label = mk('label');
      const input = mk('input');
      input.type = 'checkbox';
      input.checked = enabled.has(group);
      onChange(input, () => {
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
      elGroups.append(label);
    }
  };

  const paintMetrics = (date: Date) => {
    const entry = catalog.byId.get(selectedId);
    const state = states.get(selectedId);
    if (!entry) {
      setText(elSatName, tr('selectPrompt'));
      setText(elSatId, '');
      return;
    }
    setText(elSatName, entry.name);
    setText(elSatId, `${entry.objectId} · NORAD ${entry.noradId} · ${entry.group} · ${entry.origin}`);
    const meanMotion = asNumber(entry.omm.MEAN_MOTION);
    const ecc = asNumber(entry.omm.ECCENTRICITY);
    const incl = asNumber(entry.omm.INCLINATION);
    const mean = meanElements(meanMotion, ecc);
    setText(elAlt, state ? `${formatNumber(state.altKm, 1)} km` : tr('decayed'));
    setText(elSpd, state ? `${formatNumber(state.speedKms, 3)} km/s` : '—');
    setText(elInc, `${formatNumber(incl, 3)}°`);
    setText(elPer, `${formatNumber(periodMinutes(meanMotion), 2)} min`);
    setText(elLat, state ? `${formatNumber(state.latDeg, 3)}°` : '—');
    setText(elLon, state ? `${formatNumber(state.lonDeg, 3)}°` : '—');
    setText(elApo, `${formatNumber(mean.apoKm, 1)} km`);
    const risk = decayRisk(mean.periKm);
    setText(elPeri, `${formatNumber(mean.periKm, 1)} km${risk === 'low' ? '' : ` · ${tr(risk === 'high' ? 'decayHigh' : 'decayElevated')}`}`);
    setText(elEcc, formatNumber(ecc, 7));
    const sunSatrec = catalog.satrecFor(selectedId);
    const sunPv = sunSatrec ? propagate(sunSatrec, date) : null;
    setText(elSun, sunPv && typeof sunPv.position === 'object'
      ? isSunlit(sunPv.position, sunDirectionEci(date))
        ? tr('sunlitNow')
        : tr('eclipsed')
      : '—');
    setText(elEpoch, formatUtc(entry.epochMs));
    const ageH = (Date.now() - entry.epochMs) / 3_600_000;
    setText(elAge, formatAge(ageH, lang));
    const view = placeOf();
    const satrec = catalog.satrecFor(selectedId);
    if (view && satrec) {
      const look = lookAt(satrec, date, { latDeg: view.lat, lonDeg: view.lon, heightKm: view.heightKm });
      if (look) {
        const mask = Number(elMinEl.value);
        const above = look.elDeg >= mask;
        setText(elLook, `${above ? tr('inView') : tr('below')} · ${tr('elevation')} ${formatNumber(look.elDeg, 1)}° · ${tr('azimuth')} ${formatNumber(look.azDeg, 0)}° · ${tr('range')} ${formatNumber(look.rangeKm, 0)} km · ${tr('ground')} ${formatNumber(look.groundKm, 0)} km`);
      } else setText(elLook, tr('decayed'));
    } else setText(elLook, '');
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
    elSuggest.replaceChildren();
    if (!items.length) {
      elSuggest.hidden = true;
      return;
    }
    items.forEach((item, index) => {
      const li = mk('li');
      const button = mk('button');
      button.type = 'button';
      button.className = index === 0 ? 'active' : '';
      if (item.kind === 'city') {
        setText(button, `${item.city.name} · ${item.city.country} · ${item.city.lat.toFixed(2)}, ${item.city.lon.toFixed(2)}`);
      } else {
        setText(button, `${item.place.label} · OSM`);
      }
      onClick(button, () => chooseSuggestion(item));
      li.append(button);
      elSuggest.append(li);
    });
    elSuggest.hidden = false;
  };

  // Searching alone is not a selection. A GPS request or a confirmed choice
  // supersedes both older lookups, even if a new GPS request later fails.
  let gpsRequest = 0;
  let cityRequest = 0;
  const startSiteChoice = () => {
    ++cityRequest;
    setText(elCityNote, '');
    return ++gpsRequest;
  };

  const chooseSuggestion = (item: Suggestion) => {
    startSiteChoice();
    elSuggest.hidden = true;
    if (item.kind === 'city') {
      observer = { kind: 'city', city: item.city };
      elCity.value = item.city.name;
    } else {
      let tz: string | null = null;
      let tzNote = tr('noTz');
      if (cityIndex) {
        const near = nearestCity(cityIndex, item.place.lat, item.place.lon, 400);
        if (near) {
          tz = near.city.tz;
          tzNote = `${tr('tzFrom')} ${near.city.name} (${near.km.toFixed(0)} ${tr('kmAway')})`;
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
      elCity.value = item.place.label;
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
      clearTrack();
      covered = false;
      ensureSpan();
      elViewGlobe.click();
      earth?.focus(place.lat, place.lon);
      propOne(id, new Date(peak));
      paintList();
      paintChrome();
      paintMetrics(new Date(peak));
      ensureSatcat();
      schedulePasses();
      const stage = must('stage');
      stage.scrollIntoView({ block: 'center' });
      focusQuiet(elViewGlobe);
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
      elSuggest.hidden = true;
      startSiteChoice();
      paintResolved();
      schedulePasses();
      return;
    }
    if (local.status === 'ambiguous') {
      showSuggestions(local.options.map((city) => ({ kind: 'city', city })));
      setText(elCityNote, tr('ambiguous'));
      return;
    }
    const localSuggestions = suggestCities(readyIndex, trimmed, 6);
    if (localSuggestions.length === 1) {
      observer = { kind: 'city', city: localSuggestions[0] };
      elSuggest.hidden = true;
      startSiteChoice();
      paintResolved();
      schedulePasses();
      return;
    }
    if (localSuggestions.length > 1) {
      showSuggestions(localSuggestions.map((city) => ({ kind: 'city', city })));
      setText(elCityNote, tr('chooseList'));
      return;
    }
    try {
      const places = await searchNominatim(trimmed);
      if (request !== cityRequest) return;
      if (!places.length) {
        setText(elCityNote, observer
          ? `${tr('unresolved')} ${tr('keptPrevious')}`
          : `${tr('unresolved')} ${tr('onlineEmpty')}`);
        elSuggest.hidden = true;
        return;
      }
      if (places.length === 1) {
        chooseSuggestion({ kind: 'osm', place: places[0] });
        return;
      }
      showSuggestions(places.map((place) => ({ kind: 'osm', place })));
      setText(elCityNote, tr('ambiguous'));
    } catch (error) {
      if (request !== cityRequest) return;
      setText(elCityNote, `${tr('onlineFail')}: ${errMsg(error)}. ${tr('unresolved')}`);
    }
  };

  const timezoneFor = (lat: number, lon: number): { tz: string | null; tzNote: string } => {
    if (!cityIndex) return { tz: null, tzNote: tr('noTz') };
    const near = nearestCity(cityIndex, lat, lon, 400);
    if (!near) return { tz: null, tzNote: tr('noTz') };
    return {
      tz: near.city.tz,
      tzNote: `${tr('tzFrom')} ${near.city.name} (${near.km.toFixed(0)} ${tr('kmAway')})`,
    };
  };

  on(elListScroll, 'scroll', () => paintList());
  onClick(elListRows, (event) => {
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
    clearTrack();
    paintList();
    ensureSatcat();
    schedulePasses();
  });
  on(elSearch, 'input', () => paintList());
  onChange(elWatchOnly, () => paintList());
  onChange(elSortBy, () => paintList());
  onChange(elRegime, () => paintList());
  const exportCsv = async (
    statusEl: HTMLElement,
    build: (csv: Awaited<ReturnType<typeof loadCsvModule>>) => [string, string],
  ) => {
    try {
      const mod = await loadCsvModule();
      const [body, name] = build(mod);
      mod.triggerFileDownload(body, name, 'text/csv;charset=utf-8');
    } catch {
      showMsg(statusEl, () => moduleFail('exportCsv'));
    }
  };
  onClick(elCatalogCsv, () => void exportCsv(elLayerNote, (m) => [m.catalogToCsv(currentFiltered()), 'orbit-watch-catalog.csv']));
  let lastIp: IpLocation | null | undefined;
  let ipPending: Promise<void> | null = null;
  const paintIp = (): Promise<void> => {
    if (ipPending) return ipPending;
    ipPending = loadIpLocationModule()
      .then((m) => m.fetchIpLocation())
      .catch(() => null)
      .then((loc) => {
        if (disposed) return;
        lastIp = loc;
        if (!loc) {
          setText(elIpInfo, tr('ipFailed'));
          return;
        }
        const place = [loc.city, loc.region, loc.country].filter(Boolean).join(', ');
        setText(elIpInfo, `${loc.ip} · ${place} · ${loc.lat.toFixed(4)}, ${loc.lon.toFixed(4)}`);
        elIpInfo.title = tr('ipInfoTip');
      })
      .finally(() => {
        ipPending = null;
      });
    return ipPending;
  };
  onClick(elIpInfo, () => {
    if (lastIp) {
      elCoordLat.value = lastIp.lat.toFixed(4);
      elCoordLon.value = lastIp.lon.toFixed(4);
      elCoordGo.click();
    }
    void paintIp();
  });
  let clockDateKey = '';
  let clockDateText = '';
  let clockDateFmt: Intl.DateTimeFormat | null = null;
  let clockFmtLocale = '';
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
    setText(elWallClock, formatClockLine(now, clockDateText));
  };
  paintClock();
  const clockTimer = window.setInterval(paintClock, 1000);
  const ipTimer = window.setInterval(() => void paintIp(), 60_000);
  let highQuality = false;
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
      setText(elKpInfo, `Kp ${kp.toFixed(1)} · ${level}`);
    } catch { setText(elKpInfo, 'Kp —'); }
  };
  void loadKp();
  const kpTimer = window.setInterval(() => void loadKp(), 30 * 60 * 1000);
  let radarOn = false;
  const radarBtn = document.querySelector<HTMLButtonElement>('[data-layer=radar]');
  const radarPanel = must<HTMLElement>('radar-note');
  const radarStatus = must('radar-status');
  const radarKey = must('radar-key');
  const radarCredit = must('radar-credit');
  const radarRetry = must<HTMLButtonElement>('radar-retry');
  let radarRequest: AbortController | undefined;
  let radarState = '';
  let radarTime = 0;
  let radarTimer = 0;
  let radarCopy: typeof import('../scene/radar').formatRadarCopy | undefined;
  const radarCopyGate = createRetryGate();
  const ensureRadarCopy = lazyOnce(
    radarCopyGate,
    loadRadarModule,
    ({ formatRadarCopy }) => {
      radarCopy = formatRadarCopy;
      if (!disposed && radarOn) paintRadar();
    },
    () => { if (!disposed && radarOn) paintRadar(); },
  );
  const paintRadar = () => {
    radarPanel.hidden = !radarOn;
    if (!radarOn) return;
    const stale = Boolean(radarTime && Date.now() - radarTime >= RADAR_STALE_MS);
    radarRetry.hidden = radarState !== 'failed' && !stale;
    if (!radarCopy) {
      if (radarCopyGate.failed) {
        const label = (radarBtn?.textContent?.trim() || 'Radar').replace(/\s+[A-Z]$/, '');
        setText(radarStatus, tr('moduleLoadFail').replace('{name}', label));
        setText(radarRetry, `${label} ↻`);
      } else {
        setText(radarStatus, '');
      }
      setText(radarKey, '');
      setText(radarCredit, '');
      ensureRadarCopy();
      return;
    }
    const copy = radarCopy({ mode: radarState, time: radarTime, stale, utc: radarTime ? formatUtc(radarTime) : '' }, lang);
    setText(radarStatus, copy.status);
    setText(radarKey, copy.key);
    setText(radarCredit, copy.credit);
    setText(radarRetry, copy.retry);
  };
  const syncRadar = (retry = false) => {
    const mode = !radarOn ? '' : !earth ? 'unsupported' : mapOn || lunarMode() !== 'globe' ? 'globe' : 'load';
    if (!retry && (mode === radarState || (mode === 'load' && radarState === 'failed'))) return;
    if (retry) radarCopyGate.ok();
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
    void loadRadarModule().then(({ loadRadar, formatRadarCopy }) => {
      radarCopy = formatRadarCopy;
      radarCopyGate.ok();
      if (!disposed && radarOn) paintRadar();
      return loadRadar(request.signal);
    }).then(layer => {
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
      if (!radarCopy) radarCopyGate.fail();
      radarState = 'failed';
      paintRadar();
    });
  };
  onClick(radarRetry, () => {
    focusQuiet(radarBtn);
    syncRadar(true);
  });
  let contextLost = false;
  let feedCopyFn: typeof import('../data/point-feeds')['formatFeedCopy'] | null = null;
  const feedCopyGate = createRetryGate();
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
      if (!mode) { setText(note, ''); return; }
      if (feedCopyFn) {
        const { text, warn } = feedCopyFn({ key, mode, failure, snapshot, now: Date.now(), formatUtc }, lang);
        note.classList.toggle('warn', warn);
        setText(note, text);
        return;
      }
      note.classList.toggle('warn', !!failure);
      setText(note, failure ? `${key} · ${failure === 'unknown' ? '' : `${failure} · `}Unavailable` : `${key} · …`);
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
      if (mode !== 'load') {
        if (mode && !feedCopyFn && !feedCopyGate.skip()) {
          void loadPointFeedsModule().then((mod) => {
            feedCopyFn = mod.formatFeedCopy;
            feedCopyGate.ok();
            if (!disposed) paint();
          }).catch(() => {
            feedCopyGate.fail();
          });
        }
        return;
      }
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
      void loadPointFeedsModule().then((mod) => {
        feedCopyFn = mod.formatFeedCopy;
        feedCopyGate.ok();
        if (!disposed && current === request) paint();
        return mod.loadFeed(key, current.signal);
      }).then(({ points, ...times }: { points: FeedPoint[]; time?: number; valid?: number; staleAt: number }) => {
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
      }).catch((err) => {
        if (!feedCopyFn) feedCopyGate.fail();
        fail(err);
      });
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
  on(must('globe'), 'webglcontextlost', () => { contextLost = true; syncFeeds(); });
  on(must('globe'), 'webglcontextrestored', () => { contextLost = false; syncFeeds(); });
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const applyRotation = (on: boolean) => {
    elAutoRotate.checked = on;
    earth?.setAutoRotate(on);
  };
  const sceneToggles = createTogglePrefs([
    { id: 'model', key: 'orbit-watch-model', apply: (on) => earth?.setModelVisible(on) },
    { id: 'clouds', key: 'orbit-watch-clouds', apply: (on) => earth?.setCloudsVisible(on) },
    { id: 'atmos', key: 'orbit-watch-atmos', apply: (on) => earth?.setAtmosVisible(on) },
    { id: 'stars', key: 'orbit-watch-stars', apply: (on) => earth?.setStarsVisible(on) },
    { id: 'graticule', key: 'orbit-watch-graticule', apply: (on) => earth?.setGraticuleVisible(on) },
    { id: 'moon', key: 'orbit-watch-moon', apply: (on) => earth?.setMoonVisible(on) },
    { id: 'labels', key: 'orbit-watch-labels', restore: false, apply: (on) => earth?.setLabelsVisible(on) },
  ]);
  const SCENE_HOTKEYS: Record<string, Parameters<typeof sceneToggles.toggle>[0]> = {
    m: 'model', n: 'moon', a: 'atmos', s: 'stars', g: 'graticule', b: 'labels', c: 'clouds',
  };
  const savedRotation = readStorage('orbit-watch-rotate') === 'on';
  applyRotation(savedRotation && !reducedMotion.matches);
  // Only an explicit choice can start motion again or change the saved preference.
  on(reducedMotion, 'change', ({ matches }) => {
    if (matches) applyRotation(false);
  });
  onChange(elAutoRotate, () => {
    const on = elAutoRotate.checked;
    applyRotation(on);
    writeStorage('orbit-watch-rotate', on ? 'on' : 'off');
  });
  const syncLayers = () => {
    const state: Record<string, boolean> = {
      labels: sceneToggles.get('labels'), radar: radarOn, quakes: pointLayers.quakes.on, flights: pointLayers.flights.on,
      aurora: pointLayers.aurora.on, clouds: sceneToggles.get('clouds'), stars: sceneToggles.get('stars'), graticule: sceneToggles.get('graticule'),
    };
    document.querySelectorAll<HTMLButtonElement>('.layer-btn[data-layer]').forEach((btn) => {
      const active = Boolean(state[btn.dataset.layer ?? '']);
      syncToggleState(btn, active, 'active');
    });
  };
  const toggleLayer = (name: string) => {
    if (name === 'labels' || name === 'clouds' || name === 'stars' || name === 'graticule') sceneToggles.toggle(name, false);
    if (name === 'radar') { radarOn = !radarOn; if (radarOn) radarCopyGate.ok(); syncRadar(); }
    if (name === 'quakes' || name === 'flights' || name === 'aurora') {
      const feed = pointLayers[name];
      feed.on = !feed.on;
      if (feed.on) feedCopyGate.ok();
      feed.sync();
    }
    syncLayers();
  };
  document.querySelectorAll<HTMLButtonElement>('.layer-btn[data-layer]').forEach((btn) => {
    onClick(btn, () => toggleLayer(btn.dataset.layer ?? ''));
  });
  syncLayers();
  const applyQuality = () => {
    earth?.setQuality(highQuality);
    setText(elQualityToggle, highQuality ? '4K ✓' : '4K');
    syncToggleState(elQualityToggle, highQuality, 'ok');
    writeStorage('orbit-watch-quality', highQuality ? '4k' : 'auto');
  };
  onClick(elQualityToggle, () => {
    highQuality = !highQuality;
    applyQuality();
  });
  if (readStorage('orbit-watch-quality') === '4k') {
    highQuality = true;
    applyQuality();
  }
  onClick(elThemeToggle, () => {
    theme = theme === 'glass' ? 'solid' : 'glass';
    applyTheme();
    savePrefs();
  });
  applyTheme();
  onClick(elPrefsExport, () => {
    const coords = observer?.kind === 'coords'
      ? { lat: observer.lat, lon: observer.lon, heightM: observer.heightM }
      : null;
    void loadPrefsIoModule()
      .then(({ serializePrefs }) => {
        triggerBlobDownload(
          new Blob(
            [serializePrefs({ watchlist, pinned, coords, visibleOnly: elVisibleOnly.checked, theme })],
            { type: 'application/json;charset=utf-8' },
          ),
          'orbit-watch-settings.json',
        );
      })
      .catch(() => {
        showMsg(elListMeta, () => moduleFail('prefsExport'));
      });
  });
  let prefsImportToken = 0;
  onClick(elPrefsImport, () => elPrefsFile.click());
  onChange(elPrefsFile, () => {
    const file = elPrefsFile.files?.[0];
    elPrefsFile.value = '';
    if (!file) return;
    const token = ++prefsImportToken;
    void Promise.all([file.text(), loadPrefsIoModule()]).then(([text, { parsePrefs, formatPrefsError }]) => {
      if (token !== prefsImportToken) return;
      const prefs = parsePrefs(text, reason => {
        setText(elListMeta, formatPrefsError(reason, lang));
      });
      if (!prefs) return;
      watchlist = prefs.watchlist;
      pinned = prefs.pinned;
      elVisibleOnly.checked = prefs.visibleOnly;
      theme = prefs.theme;
      applyTheme();
      if (prefs.coords) {
        startSiteChoice();
        elCoordLat.value = String(prefs.coords.lat);
        elCoordLon.value = String(prefs.coords.lon);
        elCoordH.value = String(prefs.coords.heightM);
        observer = { kind: 'coords', lat: prefs.coords.lat, lon: prefs.coords.lon, heightM: prefs.coords.heightM, tz: null, tzNote: '' };
      }
      savePrefs();
      paintList();
      paintResolved();
      schedulePasses();
    }, () => {
      if (token !== prefsImportToken) return;
      void loadPrefsIoModule().then(({ formatPrefsError }) => {
        if (token === prefsImportToken) setText(elListMeta, formatPrefsError('read', lang));
      }, () => {});
    });
  });
  for (const input of [elAltMin, elAltMax, elIncMin, elIncMax]) {
    on(input, 'input', () => paintList());
  }
  onClick(elSearchRemote, async () => {
    const query = elSearch.value.trim();
    if (!query) return;
    setText(elLoadNote, tr('loadingGroup'));
    try {
      const count = await catalog.searchRemote(query);
      setText(elLoadNote, count ? '' : tr('remoteEmpty'));
      if (/^\d+$/.test(query) && catalog.byId.has(Number(query)) && selectedId !== Number(query)) {
        selectedId = Number(query);
        paintList();
        schedulePasses();
      }
    } catch (error) {
      setText(elLoadNote, `${tr('remoteFail')}: ${errMsg(error)}`);
    }
  });
  onClick(elRefresh, () => {
    void catalog.refresh();
  });
  onChange(elAddGroup, async () => {
    const group = elAddGroup.value;
    elAddGroup.value = '';
    if (!group) return;
    if (group === 'starlink' || group === 'active') setText(elLoadNote, tr('batching'));
    else setText(elLoadNote, tr('loadingGroup'));
    try {
      await catalog.addGroup(group);
      setText(elLoadNote, group === 'starlink' || group === 'active' ? tr('batching') : '');
    } catch (error) {
      setText(elLoadNote, `${tr('groupFail')}: ${errMsg(error)}`);
    }
  });
  onClick(elFocusSat, () => {
    const state = states.get(selectedId);
    if (state) earth?.focus(state.latDeg, state.lonDeg);
    paintLunar();
  });
  onClick(elFocusCity, () => {
    const view = placeOf();
    if (view) earth?.focus(view.lat, view.lon, 1.05);
    paintLunar();
  });
  on(elCity, 'input', () => {
    if (!cityIndex) {
      const typed = elCity.value;
      void ensureCities().then((loaded) => {
        if (loaded && elCity.value === typed && typed.trim()) {
          showSuggestions(suggestCities(loaded, typed, 8).map((city) => ({ kind: 'city', city })));
        }
      });
      return;
    }
    showSuggestions(suggestCities(cityIndex, elCity.value, 8).map((city) => ({ kind: 'city', city })));
  });
  on(elCity, 'focus', () => { void ensureCities(); }, { once: true });
  document.getElementById('tonight-open')?.addEventListener('click', () => { void ensureCities(); });
  on(elCity, 'keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!suggestions.length) return;
      highlight = (highlight + (event.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length;
      [...elSuggest.querySelectorAll('button')].forEach((button, index) => button.classList.toggle('active', index === highlight));
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!elSuggest.hidden && suggestions[highlight]) chooseSuggestion(suggestions[highlight]);
      else void commitCity(elCity.value);
    }
    if (event.key === 'Escape') elSuggest.hidden = true;
  });
  onClick(elCityGo, () => {
    void commitCity(elCity.value);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-city]').forEach((button) => {
    onClick(button, () => {
      const name = button.dataset.city ?? '';
      elCity.value = name;
      void commitCity(name);
    });
  });
  onClick(exportPasses, async () => {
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
      triggerBlobDownload(
        new Blob([ics], { type: 'text/calendar;charset=utf-8' }),
        `orbit-watch-passes-${entry.noradId}.ics`,
      );
    } catch {
      showMsg(elPassMeta, () => moduleFail('exportIcs'));
    }
  });
  onClick(remindPass, async () => {
    const result = currentPrediction();
    if (!result) return;
    const now = Date.now();
    const rise = shown(result.forecast).find(pass => pass.riseMs != null && pass.riseMs > now);
    const noRise = tr('remindNoPass');
    if (!rise || rise.riseMs == null) {
      setText(elPassMeta, noRise);
      return;
    }
    if (!('Notification' in window)) {
      setText(elPassMeta, tr('remindUnsupported'));
      return;
    }
    const request = ++reminderRequest;
    const permission = await Notification.requestPermission().catch(() => 'denied');
    if (request !== reminderRequest || result !== currentPrediction()) return;
    if (permission !== 'granted') {
      setText(elPassMeta, tr('remindDenied'));
      return;
    }
    const delay = reminderDelayMs([rise], Date.now());
    if (delay == null) {
      setText(elPassMeta, noRise);
      return;
    }
    if (remindTimer != null) clearTimeout(remindTimer);
    const riseMs = rise.riseMs;
    remindTimer = window.setTimeout(() => {
      if (result !== currentPrediction() || Date.now() >= riseMs) return;
      new Notification(`ORBIT WATCH · ${result.entry.name}`, {
        body: tr('remindBody'),
      });
    }, Math.min(delay, 2_147_000_000));
    setText(elPassMeta, tr('remindSet').replace('{time}', formatUtc(riseMs)));
  });
  onChange(elVisibleOnly, () => { cancelReminder(); savePrefs(); paintPasses(); });
  const passInputs = [elModeSky, elModeRegion, elMinEl, elRadius, elWindow];
  for (const input of passInputs) {
    on(input, 'input', () => {
      paintChrome();
      paintResolved();
      schedulePasses();
    });
  }
  onClick(must<HTMLButtonElement>('geo-go'), () => {
    const request = startSiteChoice();
    const failed = () => {
      if (request === gpsRequest) setText(elCityNote, tr('locationFailed'));
    };
    if (!navigator.geolocation) return failed();
    setText(elCityNote, tr('locating'));
    const located = ({ coords }: GeolocationPosition) => {
      if (request !== gpsRequest) return;
      const { latitude, longitude, altitude } = coords;
      // Check the original fix before rounding or touching any of the fields.
      if (!Number.isFinite(latitude) || Math.abs(latitude) > 90
        || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return failed();
      elCoordLat.value = latitude.toFixed(4);
      elCoordLon.value = longitude.toFixed(4);
      elCoordH.value = String(Number.isFinite(altitude) ? altitude : 0);
      applyCoordinates('gps');
    };
    try {
      navigator.geolocation.getCurrentPosition(located, failed, { timeout: 10_000, maximumAge: 300_000 });
    } catch {
      failed();
    }
  });
  const coordFields = [elCoordLat, elCoordLon];
  const validateCoordinates = () => {
    // The spinner step is a convenience, not a precision limit.
    const badKeys = invalidCoordKeys(coordFields.map((field) => ({
      key: field === elCoordLat ? 'invalidLat' : 'invalidLon',
      rawValue: field.value,
      valueAsNumber: field.valueAsNumber,
      outOfRange: field.validity.rangeUnderflow || field.validity.rangeOverflow,
    })));
    const invalid = coordFields.filter((field) =>
      badKeys.includes(field === elCoordLat ? 'invalidLat' : 'invalidLon'),
    );
    for (const field of coordFields) {
      if (invalid.includes(field)) {
        field.setAttribute('aria-invalid', 'true');
        field.setAttribute('aria-describedby', elCoordError.id);
      } else {
        field.removeAttribute('aria-invalid');
        field.removeAttribute('aria-describedby');
      }
    }
    const message = badKeys.map((key) => tr(key)).join(' ');
    if (elCoordError.textContent !== message) setText(elCoordError, message);
    return invalid[0];
  };
  for (const field of coordFields) {
    on(field, 'input', () => {
      if (elCoordError.textContent) validateCoordinates();
    });
  }
  const applyCoordinates = (source: 'manual' | 'gps') => {
    const invalid = validateCoordinates();
    if (invalid) {
      invalid.focus();
      return;
    }
    if (source === 'manual') startSiteChoice();
    const lat = elCoordLat.valueAsNumber;
    const lon = elCoordLon.valueAsNumber;
    const heightM = Number(elCoordH.value);
    const zone = timezoneFor(lat, lon);
    observer = { kind: 'coords', lat, lon, heightM: Number.isFinite(heightM) ? heightM : 0, ...zone };
    savePrefs();
    setText(elCityNote, '');
    paintResolved();
    schedulePasses();
  };
  onClick(elCoordGo, () => applyCoordinates('manual'));
  onClick(elPlay, () => {
    playing = !playing;
    if (!playing) schedulePasses();
    speed = Number(elSpeed.value) || 60;
    if (playing && speed !== 1) followNow = false;
    paintChrome();
  });
  onChange(elSpeed, () => {
    speed = Number(elSpeed.value) || 1;
    if (playing && speed !== 1) followNow = false;
  });
  onClick(elNow, () => {
    playing = false;
    followNow = true;
    simMs = Date.now();
    centerMs = simMs;
    spanMs = 36 * 3600 * 1000;
    paintChrome();
    schedulePasses();
  });
  document.querySelectorAll<HTMLButtonElement>('.step').forEach((button) => {
    onClick(button, () => {
      playing = false;
      followNow = false;
      simMs += Number(button.dataset.ms) || 0;
      ensureSpan();
      paintChrome();
      schedulePasses();
    });
  });
  on(elScrub, 'pointerdown', () => {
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
  on(window, 'pointerup', finishScrub, { signal: lifeSignal });
  on(window, 'pointercancel', finishScrub, { signal: lifeSignal });
  on(elScrub, 'input', () => {
    playing = false;
    followNow = false;
    simMs = centerMs - spanMs + (Number(elScrub.value) / 10000) * 2 * spanMs;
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
      focusQuiet(focus);
    }
  };
  placeDisplay();
  on(wide, 'change', placeDisplay, { signal: lifeSignal });
  const dismiss = (event: Event) => {
    if (more.open && !more.contains(event.target as Node)) more.open = false;
  };
  on(document, 'pointerdown', dismiss, { signal: lifeSignal });
  on(document, 'focusin', dismiss, { signal: lifeSignal });
  on(more, 'keydown', event => {
    if (event.key === 'Escape' && more.open) {
      event.preventDefault();
      more.open = false;
      focusQuiet(more.querySelector('summary'));
    }
  });

  onClick(elFullscreen, async () => {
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
  on(document, 'fullscreenchange', () => paintChrome(), { signal: lifeSignal });
  elLang.value = lang;
  let localeToken = 0;
  let localeLoadingLang: Lang | null = null;
  const localeNotice = mk('div');
  localeNotice.id = 'app-locale-notice';
  localeNotice.className = 'locale-notice';
  localeNotice.hidden = true;
  const localeNoticeText = mk('span');
  localeNoticeText.setAttribute('role', 'status');
  const localeRetryBtn = mk('button');
  localeRetryBtn.type = 'button';
  localeRetryBtn.className = 'ghost';
  const setRetryBusy = (b: boolean) => localeRetryBtn.setAttribute('aria-disabled', String(b));
  setRetryBusy(false);
  localeNotice.append(localeNoticeText, ' ', localeRetryBtn);
  document.body.append(localeNotice);
  const paintLocaleNotice = () => {
    const failed = (languageFailed(lang) && !isLanguageLoaded(lang))
      || chartsLangMod?.chartLanguageFailed(lang)
      || legacyLangMod?.legacyLanguageFailed(lang)
      || surfaceImagery.localeFailed();
    if (!failed) {
      localeNotice.hidden = true;
      return;
    }
    const msg = localeFallbackNotice(lang);
    setText(localeNoticeText, msg.text);
    setText(localeRetryBtn, msg.retry);
    localeNotice.hidden = false;
  };
  let chartsLangMod: typeof import('./charts') | null = null;
  let chartLocaleToken = 0;
  let legacyLangMod: typeof import('../orbit/legacy') | null = null;
  let lastHistoryArgs: { load: import('../orbit/legacy').LegacyLoad; entry: NonNullable<Parameters<typeof elementFacts>[0]>; ordered: TleSet[]; legacy: typeof import('../orbit/legacy') } | null = null;
  const paintHistoryReport = (h: NonNullable<typeof lastHistoryArgs>) => setText(elHistoryBody, h.legacy.formatLegacyArchiveReport({
    load: h.load, ordered: h.ordered, lang, currentOrigin: h.entry.origin, currentEpochMs: h.entry.epochMs,
    currentInclinationDeg: asNumber(h.entry.omm.INCLINATION), formatUtc, formatNumber,
  }));
  const syncLegacyLang = (mod: typeof import('../orbit/legacy'), retry = false) => {
    const h = lastHistoryArgs, target = lang;
    mod.syncLegacyLanguage(target, retry, () => {
      if (!disposed && lang === target && h && lastHistoryArgs === h) paintHistoryReport(h);
    }, paintLocaleNotice);
  };
  const repaintActiveCharts = () => {
    if (trackOn) drawTrackMap();
    if (currentPrediction()) paintPasses();
    if (pinned.length) paintCompare();
    repaintScreenChart?.();
    if (lastHistoryArgs && !elHistoryChart.hidden) drawHistoryChart(lastHistoryArgs.ordered, lastHistoryArgs.legacy);
  };
  const syncChartsLang = (mod: typeof import('./charts'), retry = false) => {
    chartsLangMod = mod;
    const target = lang;
    if (mod.isChartLanguageLoaded(target)) return;
    if (!retry && mod.chartLanguageFailed(target)) return;
    const token = ++chartLocaleToken;
    void mod.ensureChartLanguage(target, { retry }).then((ok) => {
      if (token !== chartLocaleToken || disposed || lang !== target) return;
      if (ok) repaintActiveCharts();
      paintLocaleNotice();
    });
  };
  const repaintLanguage = (retryCharts = false) => {
    applyLanguage(lang);
    if (elCoordError.textContent) validateCoordinates();
    applyTheme();
    paintClock();
    if (lastIp === null) setText(elIpInfo, tr('ipFailed'));
    else if (lastIp) elIpInfo.title = tr('ipInfoTip');
    paintRadar();
    feedList.forEach(feed => feed.paint());
    modelViewer.translate();
    surfaceImagery.localize(retryCharts);
    solarViewer.localize();
    tonight.localize();
    paintLunar();
    if (activeStationId !== null) paintStationDetail(activeStationId);
    else setText(elStationTitle, tr('stations'));
    renderConsole();
    if (!pinned.length) paintCompare();
    if (satcatFailed || formatSatcatStatusFn) paintLibrary();
    repaintActiveCharts();
    if (chartsLangMod) syncChartsLang(chartsLangMod, retryCharts);
    repaintScreen?.();
    if (lastHistoryArgs) {
      paintHistoryReport(lastHistoryArgs);
      syncLegacyLang(lastHistoryArgs.legacy, retryCharts);
    }
    repaintPlan?.();
    if (stationsFailed) paintLayers();
    for (const [el, entry] of liveMsgs) {
      if (el.textContent === entry.text) showMsg(el, entry.render);
      else liveMsgs.delete(el);
    }
    paintChrome();
    paintBanner();
    paintResolved();
    paintPasses();
    paintList();
  };
  const syncAppLocale = (retry = false) => {
    const target = lang;
    if (isLanguageLoaded(target)) {
      localeToken += 1;
      localeLoadingLang = null;
      setRetryBusy(false);
      paintLocaleNotice();
      return;
    }
    paintLocaleNotice();
    if (!retry && (languageFailed(target) || localeLoadingLang === target)) return;
    const token = ++localeToken;
    localeLoadingLang = target;
    setRetryBusy(true);
    void ensureLanguage(target, { retry }).then((ok) => {
      if (token !== localeToken) return;
      localeLoadingLang = null;
      setRetryBusy(false);
      if (lang !== target || disposed) return;
      paintLocaleNotice();
      if (ok) repaintLanguage(retry);
    });
  };
  onClick(localeRetryBtn, () => {
    if (localeRetryBtn.getAttribute('aria-disabled') === 'true') return;
    syncAppLocale(true);
    if (chartsLangMod?.chartLanguageFailed(lang)) syncChartsLang(chartsLangMod, true);
    if (legacyLangMod?.legacyLanguageFailed(lang)) syncLegacyLang(legacyLangMod, true);
    if (surfaceImagery.localeFailed()) surfaceImagery.localize(true);
  });
  if (!isLanguageLoaded(lang)) syncAppLocale();
  onChange(elLang, () => {
    lang = elLang.value as Lang;
    repaintLanguage();
    syncAppLocale();
  });
  on(window, 'hashchange', () => {
    const state = parseUrlState(window.location.hash);
    const previousId = selectedId;
    if (state.satId && state.satId !== selectedId) {
      selectedId = state.satId;
      clearTrack();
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
  const sites = APOLLO_SITES;
  const siteToggle = must<HTMLButtonElement>('lunar-sites');
  const guide = must<HTMLElement>('lunar-guide');
  const missions = must<HTMLElement>('lunar-missions');
  let landing: typeof sites[number] | undefined;
  for (const site of sites) {
    const button = mk('button');
    button.type = 'button';
    button.className = 'ghost';
    setText(button, String(site[0]));
    onClick(button, () => {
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
  let lunarLoadError = false;
  const lunarMode = (): LunarView => (lunar.stage.dataset.lunarView as LunarView | undefined) ?? 'globe';
  const lunarLoader = createLunarSystemLoader({
    load: loadLunarSystemModule,
    isDisposed: () => disposed,
    isOrbitMode: () => lunarMode() === 'orbit' || lunarMode() === 'pair',
    onReady: (_mod, orbitNeeded) => {
      lunarLoadError = false;
      updateLunar(new Date(simMs), orbitNeeded);
      if (lunarMode() !== 'globe') earth?.setLunarView(lunarMode());
    },
    onError: () => {
      lunarLoadError = true;
      if (lunarMode() !== 'globe') paintLunar();
    },
  });
  const ensureLunarSystem = (needOrbit = false) => lunarLoader.request(needOrbit);
  const paintLunar = () => {
    const mode = lunarMode();
    const lunarMod = lunarLoader.current();
    const copy = lunarMod?.getLunarCopy(lang);
    lunar.panel.hidden = mode === 'globe' || mapOn;
    dockLunarPanel(!lunar.panel.hidden);
    setPressed(lunar.open, !lunar.panel.hidden);
    setText(lunar.open, tr('lunarOpen'));
    siteToggle.hidden = mode !== 'moon' || !earth?.moonReady || mapOn;
    if (siteToggle.hidden) guide.hidden = true;
    if (guide.hidden) landing = undefined;
    siteToggle.setAttribute('aria-expanded', String(!guide.hidden));
    if (copy) {
      setText(siteToggle, guide.hidden ? copy.sites : copy.back);
      setText(lunar.title, guide.hidden ? copy.systemTitle : copy.sites);
      setText(lunar.exit, copy.exit);
      setText(lunar.pair, copy.pair);
      setText(lunar.orbit, copy.orbit);
      setText(lunar.moon, copy.moon);
      lunar.earlier.setAttribute('aria-label', copy.earlier);
      lunar.later.setAttribute('aria-label', copy.later);
      setText(lunar.note, lunarMod!.formatLunarNoteCopy(mode, mapOn, lang));
    }
    if (!guide.hidden && lunarMod) {
      sites.forEach((site, i) => {
        const button = missions.children[i];
        button.setAttribute('aria-label', lunarMod.formatApolloSiteLabel(site[0], lang));
        setPressed(button, site === landing);
      });
      const location = must<HTMLElement>('lunar-location');
      const text = lunarMod.formatApolloLocationCopy(landing, lang);
      if (location.textContent !== text) setText(location, text);
      setText(must('lunar-source'), copy!.source);
    }
    for (const key of ['pair', 'orbit', 'moon'] as const) setPressed(lunar[key], mode === key);
    if (currentLunar && lunarMod) {
      const formatted = lunarMod.formatLunarReadoutCopy(currentLunar, lang);
      setText(lunar.readout, formatted.readout);
      setText(lunar.compact, formatted.compact);
    } else if (lunarLoadError) {
      setText(lunar.readout, tr('lunarLoadError'));
    }
  };
  if (earth) earth.onMoonReady = paintLunar;
  onClick(siteToggle, () => {
    guide.hidden = !guide.hidden;
    if (guide.hidden) earth?.clearMoonSite();
    paintLunar();
  });
  const updateLunar = (date: Date, needOrbit = false, forceLoad = false) => {
    const lunarMod = lunarLoader.current();
    if (!lunarMod) {
      if (forceLoad || needOrbit) ensureLunarSystem(needOrbit);
      return;
    }
    const ms = date.getTime();
    const frameRotation = lunarMod.lunarFrameRotation(date);
    if (Math.abs(ms - lastLunarMs) >= 3000) {
      currentLunar = lunarMod.lunarSystemAt(date);
      lastLunarMs = ms;
      earth?.setLunarSystem(currentLunar, frameRotation);
      paintLunar();
    }
    if (earth && (needOrbit || lunarMode() === 'orbit' || lunarMode() === 'pair')
      && Math.abs(ms - lastLunarOrbit) >= 900_000) {
      earth.setLunarOrbit(lunarMod.lunarOrbitAt(date), frameRotation);
      lastLunarOrbit = ms;
    }
  };
  const showLunar = (mode: LunarView) => {
    if (!earth) return;
    if (mode !== 'globe') {
      mapOn = trackOn = densityOn = false;
      elDistro.hidden = true;
      updateLunar(new Date(simMs), mode !== 'moon', true);
    }
    dockLunarPanel(mode !== 'globe' && !mapOn);
    earth.resize();
    guide.hidden = true;
    earth.setLunarView(mode);
    paintLayers();
    paintLunar();
  };
  onChange(lunarMedia, () => {
    const mode = lunarMode();
    if (!mapOn && mode !== 'globe') showLunar(mode);
    else paintLunar();
  });
  lunar.open.disabled = !earth;
  onClick(lunar.open, () => showLunar(lunarMode() === 'globe' || mapOn ? 'pair' : 'globe'));
  const exitLunar = () => {
    if (lunarMode() === 'globe') return;
    showLunar('globe');
    focusQuiet(lunar.open);
  };
  onClick(lunar.exit, exitLunar);
  for (const mode of ['pair', 'orbit', 'moon'] as const) onClick(lunar[mode], () => showLunar(mode));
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
  onClick(lunar.earlier, () => stepLunarDay(-1));
  onClick(lunar.later, () => stepLunarDay(1));
  paintLunar();
  const solarViewer = createLazySolarView({
    dayPreview: earth?.dayPreview,
    language: () => lang,
    time: () => simMs,
    step: stepLunarDay,
    jump: setAtlasTime,
    now: () => elNow.click(),
    earthMoon: () => showLunar('pair'),
  });
  if (urlState.solarBody) solarViewer.show(urlState.solarBody);

  const helpOverlay = must<HTMLDivElement>('help-overlay');
  const helpBtn = must<HTMLButtonElement>('help-btn');
  const helpClose = must<HTMLButtonElement>('help-close');
  const toggleHelp = (force?: boolean) => {
    const wasOpen = !helpOverlay.hidden;
    helpOverlay.hidden = force == null ? !helpOverlay.hidden : !force;
    setExpanded(helpBtn, !helpOverlay.hidden);
    if (!wasOpen && !helpOverlay.hidden) focusQuiet(helpClose);
    else if (wasOpen && helpOverlay.hidden) focusQuiet(helpBtn);
  };
  const closeConsole = () => {
    if (elConsolePanel.hidden) return;
    elConsolePanel.hidden = true;
    setExpanded(elConsoleBtn, false);
    focusQuiet(elConsoleBtn);
  };
  let stationOpener: HTMLElement | null = null;
  let activeStationId: number | null = null;
  const closeStationCard = (restoreFocus = true) => {
    if (elStationCard.hidden) return;
    elStationCard.hidden = true;
    activeStationId = null;
    const opener = stationOpener;
    stationOpener = null;
    if (!restoreFocus) return;
    const target = resolveFocusTarget(opener, elStationCard, elStationsBtn);
    focusQuiet(target);
  };
  onClick(helpBtn, () => toggleHelp());
  onClick(helpClose, () => toggleHelp(false));
  onClick(helpOverlay, (event) => {
    if (event.target === helpOverlay) toggleHelp(false);
  });
  const snapshotBtn = must<HTMLButtonElement>('snapshot');
  onClick(snapshotBtn, () => {
    const canvas = must<HTMLCanvasElement>('globe');
    earth?.render();
    canvas.toBlob((blob) => {
      if (!blob) return;
      const stamp = new Date(simMs).toISOString().slice(0, 19).replace(/[:T]/g, '-');
      triggerBlobDownload(blob, `orbit-watch-${selectedId}-${stamp}.png`);
    }, 'image/png');
  });
  const shareBtn = must<HTMLButtonElement>('share');
  onClick(shareBtn, async () => {
    const url = `${window.location.origin}${window.location.pathname}${formatUrlState(selectedId, simMs)}`;
    try {
      await navigator.clipboard.writeText(url);
      setText(shareBtn, tr('copied'));
    } catch {
      window.history.replaceState(null, '', formatUrlState(selectedId, simMs));
      setText(shareBtn, url);
    }
    window.setTimeout(() => {
      setText(shareBtn, tr('share'));
    }, 2000);
  });

  const globalHotkeys: Record<string, () => void> = {
    f: () => elFullscreen.click(),
    t: () => elThemeToggle.click(),
    q: () => elQualityToggle.click(),
    l: () => showLunar('moon'),
    p: () => must<HTMLButtonElement>('snapshot').click(),
    r: () => showLunar('globe'),
  };
  const layerHotkeys: Record<string, () => void> = {
    u: () => toggleLayer('aurora'),
    j: () => toggleLayer('flights'),
    e: () => toggleLayer('quakes'),
    v: () => toggleLayer('radar'),
  };
  on(window, 'keydown', (event) => {
    const modalOpen = Boolean(document.querySelector('dialog[open]'))
      || modelViewer.isOpen()
      || surfaceImagery.isOpen()
      || solarViewer.isOpen()
      || tonight.isOpen();
    if (event.defaultPrevented || modalOpen) return;
    const target = event.target as HTMLElement | null;
    const isTextControl = target && (
      target.tagName === 'SELECT'
      || target.tagName === 'TEXTAREA'
      || (target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'checkbox' && (target as HTMLInputElement).type !== 'radio')
    );
    if (event.key === 'Escape' && !isTextControl) {
      const escapeTarget = resolveEscapePanel({
        helpOpen: !helpOverlay.hidden,
        consoleOpen: !elConsolePanel.hidden,
        modalOpen,
        moreOpen: more.open,
        stationOpen: !elStationCard.hidden,
        lunarOpen: !lunar.panel.hidden,
      });
      if (escapeTarget === 'help') {
        event.preventDefault();
        toggleHelp(false);
        return;
      }
      if (escapeTarget === 'console') {
        event.preventDefault();
        closeConsole();
        return;
      }
      if (escapeTarget === 'more') {
        event.preventDefault();
        more.open = false;
        focusQuiet(more.querySelector('summary'));
        return;
      }
      if (escapeTarget === 'station') {
        event.preventDefault();
        closeStationCard(true);
        return;
      }
      if (escapeTarget === 'lunar') {
        event.preventDefault();
        if (!guide.hidden) {
          guide.hidden = true;
          earth?.clearMoonSite();
          paintLunar();
          focusQuiet(siteToggle);
        } else {
          exitLunar();
        }
        return;
      }
    }
    if (event.key === ' ' && target?.closest('button, #top-more > summary, a[href]')) return;
    const rotateKey = event.key === 'o' || event.key === 'O';
    if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
      if (target !== elAutoRotate || !rotateKey) return;
    }
    if (event.key === ' ') {
      event.preventDefault();
      playing = !playing;
      if (!playing) schedulePasses();
      speed = Number(elSpeed.value) || speed;
      if (playing && speed !== 1) followNow = false;
      paintChrome();
    }
    runKeyAction(event.key, globalHotkeys);
    const sceneId = SCENE_HOTKEYS[event.key.toLowerCase()];
    if (sceneId) sceneToggles.toggle(sceneId);
    if (rotateKey && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) {
      elAutoRotate.click();
    }
    if (!event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) {
      runKeyAction(event.key, layerHotkeys);
    }
    if (/^[1-9]$/.test(event.key) && earth) {
      const slot = `orbit-watch-view-${event.key}`;
      if (event.shiftKey) {
        writeStorage(slot, JSON.stringify(earth.getView()));
      } else {
        const saved = readJsonStorage<{ lat: number; lon: number; dist: number }>(slot);
        if (saved) earth.focus(saved.lat, saved.lon, saved.dist);
      }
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
  const elGlobe = must<HTMLCanvasElement>('globe');
  on(elGlobe, 'pointerdown', (e) => {
    downX = (e as PointerEvent).clientX;
    downY = (e as PointerEvent).clientY;
  });
  on(elGlobe, 'pointerup', (e) => {
    const event = e as PointerEvent;
    if (lunarMode() !== 'globe' || Math.hypot(event.clientX - downX, event.clientY - downY) > 5) return;
    const stationId = stationsOn ? earth?.pickStation(event.clientX, event.clientY) : null;
    if (stationId != null) {
      showStation(stationId);
      return;
    }
    const id = earth?.pick(event.clientX, event.clientY);
    if (id == null) return;
    selectedId = id;
    clearTrack();
    paintList();
    ensureSatcat();
    schedulePasses();
  });

  const setView = (mode: 'globe' | 'distro' | 'density' | 'track', gate?: ReturnType<typeof createRetryGate>) => {
    if (mode === 'globe' && lunarMode() !== 'globe') earth?.setLunarView('globe');
    mapOn = mode !== 'globe';
    densityOn = mode === 'density';
    trackOn = mode === 'track';
    gate?.ok();
    elDistro.hidden = !mapOn;
    if (mapOn) drawMap();
    paintLayers();
    paintLunar();
  };
  onClick(elViewGlobe, () => setView('globe'));
  onClick(elViewDistro, () => setView('distro', distributionGate));
  onClick(elViewDensity, () => setView('density', densityViewGate));
  onClick(elViewTrack, () => setView('track', trackMapGate));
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
    writeStorage(CONSOLE_KEY, saveConsole(consoleState));
    earth?.resize();
  };
  const renderConsole = () => {
    const names: Record<ConsoleModule, string> = {
      metrics: tr('altitude'),
      passes: tr('passTitle'),
      library: tr('libraryTitle'),
      screening: tr('screenTitle'),
      compare: tr('compareTitle'),
      plan: tr('planTitle'),
      history: tr('historyTitle'),
      left: tr('consoleLeft'),
      timebar: tr('consoleTimebar'),
    };
    elConsoleOptions.replaceChildren();
    for (const key of CONSOLE_MODULES) {
      const label = mk('label');
      const input = mk('input');
      input.type = 'checkbox';
      input.checked = consoleState[key];
      onChange(input, () => {
        consoleState = { ...consoleState, [key]: input.checked };
        applyConsole();
      });
      label.append(input, document.createTextNode(names[key]));
      elConsoleOptions.append(label);
    }
  };
  onClick(elConsoleBtn, () => {
    const nextOpen = elConsolePanel.hidden;
    if (nextOpen) {
      renderConsole();
      elConsolePanel.hidden = false;
      setExpanded(elConsoleBtn, true);
      focusQuiet(elConsoleClose);
    } else {
      closeConsole();
    }
  });
  onClick(elConsoleClose, closeConsole);
  applyConsole();
  let compareToken = 0;
  let compareFailed = false;
  const paintCompare = (retry = false) => {
    const rows = pinned.map((id) => snapshotOf(id)).filter((row): row is OrbitSnapshot => !!row);
    if (!rows.length) {
      compareToken += 1;
      compareFailed = false;
      setText(elCompareBody, tr('compareEmpty'));
      drawCompareChart([]);
      return;
    }
    if (compareFailed && !retry) return;
    if (retry) compareFailed = false;
    const token = ++compareToken;
    void loadCompareModule()
      .then(({ compareOrbits, formatCompareReport }) => {
        if (disposed || token !== compareToken) return;
        compareFailed = false;
        const compared = compareOrbits(rows);
        setText(elCompareBody, formatCompareReport(compared.rows, compared.pairs));
        drawCompareChart(compared.rows);
      })
      .catch(() => {
        if (disposed || token !== compareToken) return;
        compareFailed = true;
        showMsg(elCompareBody, () => moduleFail('compareTitle'));
      });
  };
  const drawCompareChart = (rows: OrbitSnapshot[]) => {
    if (!hasCompareChartData(rows)) {
      elCompareChart.hidden = true;
      setText(elCompareLegend, '');
      return;
    }
    void loadChartsModule()
      .then((mod) => {
        if (disposed) return;
        mod.renderCompareChart(elCompareChart, elCompareLegend, rows, lang);
        syncChartsLang(mod);
      })
      .catch(() => {});
  };
  const snapshotOf = (id: number): OrbitSnapshot | null => {
    const entry = catalog.byId.get(id);
    if (!entry) return null;
    return buildOrbitSnapshot(id, entry, states.get(id) ?? null);
  };
  const downloadText = (kind: string, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    void loadCsvModule().then(({ formatExportFilename, triggerFileDownload }) => {
      triggerFileDownload(`${trimmed}\n`, formatExportFilename(kind, 'txt', selectedId, simMs), 'text/plain;charset=utf-8');
    }).catch(() => {});
  };
  onClick(elScreenExport, () => downloadText('screening', elScreenList.textContent ?? ''));
  let lastScreenEvents: ApproachEvent[] = [];
  let repaintScreen: (() => void) | null = null;
  let repaintScreenChart: (() => void) | null = null;
  onClick(elScreenCsv, () => {
    if (!lastScreenEvents.length) return;
    void exportCsv(elScreenLegend, (m) => [m.screeningToCsv(lastScreenEvents), m.formatExportFilename('screening', 'csv', selectedId)]);
  });
  onClick(elPlanExport, () => downloadText('plan', elPlanBody.textContent ?? ''));
  let lastPlanRows: ObservationPlan['rows'] = [];
  let repaintPlan: (() => void) | null = null;
  onClick(elPlanCsv, () => {
    if (!lastPlanRows.length) return;
    void exportCsv(elPlanBody, (m) => [m.planToCsv(lastPlanRows), m.formatExportFilename('plan', 'csv', selectedId)]);
  });
  onClick(elHistoryExport, () => downloadText('history', elHistoryBody.textContent ?? ''));
  onClick(elComparePin, () => {
    if (!selectedId || pinned.includes(selectedId)) {
      paintCompare(true);
      return;
    }
    pinned = [...pinned, selectedId].slice(-4);
    savePrefs();
    trackKey = '';
    paintCompare(true);
  });
  onClick(elCompareCsv, () => {
    const rows = pinned.map((id) => snapshotOf(id)).filter((row): row is OrbitSnapshot => !!row);
    if (!rows.length) return;
    void exportCsv(elCompareBody, (m) => [m.compareToCsv(rows), m.formatExportFilename('compare', 'csv')]);
  });
  onClick(elCompareClear, () => {
    pinned = [];
    savePrefs();
    trackKey = '';
    earth?.setCompareTracks([]);
    paintCompare(true);
  });
  document.querySelectorAll<HTMLButtonElement>('.screen-preset').forEach((button) => {
    onClick(button, () => {
      elScreenKm.value = button.dataset.km ?? '50';
      elScreenHours.value = button.dataset.hours ?? '3';
      elScreenGo.click();
    });
  });
  const drawScreenChart = async (
    event: { bId: number; bName: string; missKm: number; tMs: number } | null,
    primaryId: number,
    startMs: number,
    windowMinutes: number,
    thresholdKm: number,
  ) => {
    const canvas = elScreenChart;
    const ctx = canvas.getContext('2d');
    const a = catalog.satrecFor(primaryId);
    const b = event ? catalog.satrecFor(event.bId) : null;
    if (!ctx || !event || !a || !b) {
      repaintScreenChart = null;
      canvas.hidden = true;
      setText(elScreenLegend, '');
      return;
    }
    let series: { tMs: number; km: number }[];
    try {
      const [{ separationSeries }, chartsMod] = await Promise.all([
        loadScreeningModule(),
        loadChartsModule(),
      ]);
      series = separationSeries(a, b, startMs, windowMinutes);
      repaintScreenChart = () => {
        if (!disposed) chartsMod.renderScreenChart(canvas, elScreenLegend, event, series, startMs, windowMinutes, thresholdKm, lang);
      };
      repaintScreenChart();
      syncChartsLang(chartsMod);
    } catch {
      repaintScreenChart = null;
      canvas.hidden = true;
      showMsg(elScreenLegend, () => moduleFail('screenTitle'));
    }
  };
  onClick(elScreenGo, () => {
    const entry = catalog.byId.get(selectedId);
    if (!entry) {
      repaintScreen = repaintScreenChart = null;
      showMsg(elScreenList, () => tr('noSelectedSat'));
      return;
    }
    const thresholdKm = Number(elScreenKm.value) || 50;
    const hours = Number(elScreenHours.value) || 3;
    const pool = catalog.entries.filter((item) => item.group !== 'starlink' && item.noradId !== entry.noradId);
    repaintScreen = repaintScreenChart = null;
    showMsg(elScreenList, () => tr('screeningBusy'));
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
      const { formatScreeningReport } = await loadScreeningModule();
      repaintScreen = () => {
        const formatted = formatScreeningReport({ report: result.report, poolLength: result.poolLength, coarseStepSec, elapsedMs: result.elapsedMs, viaWorker: result.viaWorker, lang, formatUtc, formatNumber });
        lastScreenEvents = result.report.events;
        elScreenList.replaceChildren();
        const headDiv = mk('div');
        setText(headDiv, formatted.header);
        elScreenList.append(headDiv);
        if (!formatted.rows.length) {
          const empty = mk('div');
          setText(empty, formatted.emptyText);
          elScreenList.append(empty);
        }
        for (const rowData of formatted.rows) {
          const row = mk('button');
          row.type = 'button';
          row.className = 'screen-event';
          row.dataset.norad = String(rowData.bId);
          row.dataset.t = String(rowData.tMs);
          row.title = rowData.title;
          setText(row, rowData.text);
          elScreenList.append(row, document.createTextNode('\n'));
        }
      };
      repaintScreen();
      void drawScreenChart(result.report.events[0] ?? null, entry.noradId, simMs, hours * 60, thresholdKm);
    })();
  });
  onClick(elScreenList, (event) => {
    const row = (event.target as HTMLElement).closest<HTMLButtonElement>('.screen-event');
    if (!row?.dataset.norad) return;
    selectedId = Number(row.dataset.norad);
    simMs = Number(row.dataset.t) || simMs;
    followNow = false;
    playing = false;
    clearTrack();
    paintList();
    ensureSatcat();
    ensureSpan();
    paintChrome();
    schedulePasses();
  });
  const buildPlanFor = (requestedIds: number[]) => {
    const view = placeOf();
    const ids = requestedIds.slice(0, 20);
    repaintPlan = null;
    showMsg(elPlanBody, () => tr('planBusy'));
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
        windowHours: Number(elWindow.value) || 24,
        mode: elModeRegion.checked ? 'region' as const : 'sky' as const,
        minElevationDeg: Number(elMinEl.value),
        radiusKm: Number(elRadius.value),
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
      const { formatPlanReport } = await loadPlanRunModule();
      const visibleOnly = elVisibleOnly.checked;
      const timeZone = view?.tz ?? null;
      repaintPlan = () => {
        const formatted = formatPlanReport({
          plan: result.plan,
          visibleOnly,
          requestedCount: requestedIds.length,
          computedCount: ids.length,
          elapsedMs: result.elapsedMs,
          viaWorker: result.viaWorker,
          lang,
          timeZone,
          labels: { visibleLikely: tr('visibleLikely'), eclipsed: tr('eclipsed'), daylight: tr('daylight') },
          formatUtc,
          formatInstant,
          formatNumber,
          formatDuration: (sec) => formatDuration(sec, lang),
        });
        lastPlanRows = formatted.visibleRows;
        setText(elPlanBody, formatted.text);
      };
      repaintPlan();
    })();
  };
  onClick(elPlanGo, () => {
    buildPlanFor(pinned.length ? pinned : selectedId ? [selectedId] : []);
  });
  onClick(elPlanWatch, () => {
    if (!watchlist.length) {
      repaintPlan = null;
      showMsg(elPlanBody, () => tr('watchlistEmpty'));
      return;
    }
    buildPlanFor(watchlist);
  });
  let historyChartPoints: TleSet[] = [];
  let historyLegendBase = '';
  let historyChartMod: Pick<typeof import('./charts'), 'pickHistoryPoint' | 'formatHistoryHover'> | null = null;
  const drawHistoryChart = (
    ordered: TleSet[],
    legacy: Pick<typeof import('../orbit/legacy'), 'downsampleSets' | 'summarizeLegacySets'>,
  ) => {
    const canvas = elHistoryChart;
    if (ordered.length < 2) {
      lastHistoryArgs = null;
      canvas.hidden = true;
      setText(elHistoryLegend, '');
      return;
    }
    const points = legacy.downsampleSets(ordered, 400);
    const summary = legacy.summarizeLegacySets(ordered);
    if (!summary) return;
    historyChartPoints = points;
    void loadChartsModule()
      .then((chartsMod) => {
        historyChartMod = chartsMod;
        if (disposed) return;
        historyLegendBase = chartsMod.renderHistoryChart(canvas, elHistoryLegend, points, summary, lang);
        syncChartsLang(chartsMod);
      })
      .catch(() => {
        canvas.hidden = true;
      });
  };
  const historyPointAt = (clientX: number): TleSet | null => {
    if (!historyChartPoints.length || !historyChartMod) return null;
    const rect = elHistoryChart.getBoundingClientRect();
    return historyChartMod.pickHistoryPoint(historyChartPoints, clientX, rect.left, rect.width, elHistoryChart.width);
  };
  on(elHistoryChart, 'mousemove', (event) => {
    const set = historyPointAt(event.clientX);
    if (!set || !historyChartMod) return;
    setText(elHistoryLegend, historyChartMod.formatHistoryHover(historyLegendBase, set, lang));
  });
  on(elHistoryChart, 'mouseleave', () => {
    setText(elHistoryLegend, historyLegendBase);
  });
  onClick(elHistoryChart, (event) => {
    const set = historyPointAt(event.clientX);
    if (!set) return;
    simMs = set.epochMs;
    followNow = false;
    playing = false;
    ensureSpan();
    paintChrome();
    schedulePasses();
  });
  onClick(elHistoryCompare, async () => {
    const entry = catalog.byId.get(selectedId);
    if (!entry) {
      showMsg(elHistoryBody, () => tr('noSelectedSat'));
      return;
    }
    showMsg(elHistoryBody, () => tr('historyBusy'));
    const clearHistory = () => {
      elHistoryChart.hidden = true;
      setText(elHistoryLegend, '');
      lastHistoryArgs = null;
    };
    let legacy: typeof import('../orbit/legacy');
    try {
      legacy = await loadLegacyModule();
    } catch (error) {
      clearHistory();
      showMsg(elHistoryBody, () => `${moduleFail('historyTitle')}\nError: ${errMsg(error, String(error))}`);
      return;
    }
    legacyLangMod = legacy;
    const [load] = await Promise.all([legacy.loadLegacyArchive(entry.noradId), legacy.ensureLegacyLanguage(lang)]);
    paintLocaleNotice();
    if (!load.available || load.sets.length < 2) {
      clearHistory();
      setText(elHistoryBody, [load.note, load.url ?? '', load.error ? `Error: ${load.error}` : ''].filter(Boolean).join('\n'));
      return;
    }
    const ordered = [...load.sets].sort((a, b) => a.epochMs - b.epochMs);
    lastHistoryArgs = { load, entry, ordered, legacy };
    paintHistoryReport(lastHistoryArgs);
    drawHistoryChart(ordered, legacy);
  });
  let describeStationFn: typeof import('../data/stations')['describeStation'] | null = null;
  let formatStationDetailFieldsFn: typeof import('../data/stations')['formatStationDetailFields'] | null = null;
  let formatStationRowLabelFn: typeof import('../data/stations')['formatStationRowLabel'] | null = null;
  const paintStationDetail = (id: number) => {
    const station = stationLoad?.stations.find((item) => item.id === id);
    if (!station || !stationLoad || !describeStationFn || !formatStationDetailFieldsFn) return;
    const detail = describeStationFn(station, {
      source: stationLoad.source,
      url: stationLoad.url,
      retrieved: stationLoad.retrieved,
    });
    const formatted = formatStationDetailFieldsFn(detail, formatUtc, lang);
    elStationCard.hidden = false;
    setText(elStationTitle, formatted.title);
    elStationBody.replaceChildren();
    for (const [label, value] of formatted.fields) {
      const dt = mk('dt');
      setText(dt, label);
      const dd = mk('dd');
      setText(dd, value);
      elStationBody.append(dt, dd);
    }
    setText(elStationSource, formatted.sourceLine);
  };
  const showStation = (id: number, opener?: HTMLElement | null) => {
    const station = stationLoad?.stations.find((item) => item.id === id);
    if (!station || !stationLoad || !describeStationFn || !formatStationDetailFieldsFn) return;
    stationOpener = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    activeStationId = id;
    paintStationDetail(id);
  };
  const paintStationResults = () => {
    if (!stationLoad || !formatStationRowLabelFn) return;
    const query = elStationFilter.value.trim().toLowerCase();
    const rows = stationLoad.stations
      .filter((station) => !query || station.name.toLowerCase().includes(query) || String(station.id) === query)
      .slice(0, 40);
    elStationResults.replaceChildren();
    for (const station of rows) {
      const button = mk('button');
      button.type = 'button';
      setText(button, formatStationRowLabelFn(station));
      onClick(button, () => {
        showStation(station.id, button);
        earth?.focus(station.lat, station.lon);
      });
      elStationResults.append(button);
    }
  };
  onClick(elStationClose, () => {
    closeStationCard(true);
  });
  on(elStationFilter, 'input', () => paintStationResults());
  onClick(elStarlinkBtn, async () => {
    const have = catalog.entries.some((entry) => entry.group === 'starlink');
    const action = decideStarlinkClick({
      phase: starlinkPhase,
      hasEntries: have,
      isEnabled: enabled.has('starlink'),
    });
    if (action === 'ignore-loading') return;
    if (action === 'toggle-off') {
      enabled.delete('starlink');
      disabled.add('starlink');
    } else if (action === 'toggle-on') {
      enabled.add('starlink');
      disabled.delete('starlink');
    } else {
      starlinkPhase = 'loading';
      starlinkError = null;
      try {
        await catalog.addGroup('starlink', {
          onStatus: (status) => {
            starlinkStatusText = formatGroupLoadStatus(status, 'Starlink');
            setText(elLayerNote, starlinkStatusText);
          },
        });
        enabled.add('starlink');
        disabled.delete('starlink');
        starlinkPhase = 'success';
        starlinkError = null;
      } catch (error) {
        const kept = catalog.entries.some((entry) => entry.group === 'starlink');
        const failure = resolveStarlinkFailure(error, kept);
        starlinkPhase = failure.phase;
        starlinkError = formatGroupLoadStatus(
          {
            phase: failure.phase,
            attempt: 3,
            tries: 4,
            waitMs: 0,
            kind: failure.kind,
            status: failure.status,
            keptPrevious: failure.keptPrevious,
          },
          'Starlink',
        );
      }
    }
    catalogGen += 1;
    paintGroups();
    paintList();
    paintLayers();
    if (enabled.has('starlink')) rebuildStarlink();
  });
  onClick(elStationsBtn, async () => {
    if (!stationLoad) {
      stationsFailed = false;
      setText(elLayerNote, 'SatNOGS…');
      try {
        const stationsMod = await loadStationsModule();
        describeStationFn = stationsMod.describeStation;
        formatStationDetailFieldsFn = stationsMod.formatStationDetailFields;
        formatStationRowLabelFn = stationsMod.formatStationRowLabel;
        stationLoad = await stationsMod.loadStations();
      } catch {
        stationsFailed = true;
        paintLayers();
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
    if (stationsOn) {
      elStationCard.hidden = false;
      paintStationResults();
      focusQuiet(elStationClose);
    } else {
      closeStationCard(elStationCard.contains(document.activeElement));
    }
    paintLayers();
    if (mapOn) drawMap();
  });
  onClick(elHistoryPlay, () => {
    const minutes = Number(elHistoryWindow.value) || 90;
    historyEnd = Date.now();
    historyAnchor = historyEnd - minutes * 60_000;
    simMs = historyAnchor;
    followNow = false;
    playing = true;
    speed = 300;
    elSpeed.value = '300';
    ensureSpan();
    historyModGate.ok();
    clearTrack(false);
    paintChrome();
    schedulePasses();
  });
  onChange(elHistoryWindow, () => {
    historyModGate.ok();
    clearTrack(false);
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
    ensureSatcat(true);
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
    const isActive = enabled.has('starlink') && !tonight.isStandaloneListOpen();
    const sameList = list.length === starlinkIds.length && list.every((entry, index) => entry.noradId === starlinkIds[index]);
    if (shouldSkipShellRebuild({ sameList, clientReady: Boolean(shellClient), hasPending: pendingShellOmm.get() !== null, isActive })) {
      return;
    }
    if (!sameList) {
      starlinkIds = list.map((entry) => entry.noradId);
      starlinkIncl = new Float32Array(list.map((entry) => asNumber(entry.omm.INCLINATION)));
      starlinkLat = new Float32Array(list.length);
      starlinkLon = new Float32Array(list.length);
      starlinkAlt = new Float32Array(list.length);
      starlinkReady = new Uint8Array(list.length);
      starlinkCursor = 0;
      shellApplied = null;
      pendingShellOmm.set(list.map((entry) => entry.omm));
    }
    const direct = resolveShellReplay({
      disposed,
      clientReady: Boolean(shellClient),
      isActive,
      pending: pendingShellOmm.get(),
    });
    if (direct.initPayload && shellClient) {
      pendingShellOmm.take();
      shellClient.init(direct.initPayload);
      return;
    }
    if (shellClient || !isActive || direct.nextPending === null) return;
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
        const replay = resolveShellReplay({
          disposed,
          clientReady: true,
          isActive: enabled.has('starlink') && !tonight.isStandaloneListOpen(),
          pending: pendingShellOmm.get(),
        });
        if (replay.initPayload) {
          pendingShellOmm.take();
          shellClient.init(replay.initPayload);
        }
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
      setText(elCountdown, tr('countdownNeedCity'));
      return;
    }
    const result = currentPrediction();
    if (!result) {
      setText(elCountdown, tr(pendingPasses ? 'calculating' : 'propagationFailed'));
      return;
    }
    const facts = elementFacts(result.entry, Date.now(), { pendingLive: catalog.pendingLive });
    const origin = facts.origin === 'live' ? 'LIVE' : facts.origin === 'cached' ? 'CACHED' : facts.origin === 'bundled' ? 'BUNDLED' : 'NO ELEMENTS';
    const countdown = nextPassCountdown(result.forecast.passes, simMs);
    const status = mk('small');
    setText(status, `${origin} · epoch ${facts.epochMs == null ? '—' : formatUtc(facts.epochMs)}`);
    elCountdown.replaceChildren();
    if (countdown.phase === 'none') {
      elCountdown.append(document.createTextNode(tr('countdownNone')), status);
      return;
    }
    if (countdown.targetMs == null) {
      elCountdown.append(document.createTextNode(tr('countdownOpen')), status);
      return;
    }
    const remain = Math.max(0, Math.round((countdown.targetMs - simMs) / 1000));
    const label = countdown.phase === 'upcoming' ? tr('countdownRise') : tr('countdownSet');
    const when = formatInstant(countdown.targetMs, result.view.tz);
    const line = `${label} ${formatDuration(remain, lang)} · ${when.local ?? when.utc}`;
    elCountdown.append(document.createTextNode(line), status);
  };

  const field = (name: string, value: string) => {
    const dt = mk('dt');
    setText(dt, name);
    const dd = mk('dd');
    setText(dd, value);
    elLibraryBody.append(dt, dd);
  };

  const paintLibrary = () => {
    const entry = catalog.byId.get(selectedId);
    elLibraryBody.replaceChildren();
    if (!entry) {
      setText(elLibraryStatus, tr('selectPrompt'));
      return;
    }
    const unknown = tr('unknown');
    if (formatOmmFieldsFn) {
      for (const [name, value] of formatOmmFieldsFn(entry, unknown, formatUtc, formatNumber, asNumber)) field(name, value);
    }
    if (!satcatFailed && (satcatFor !== entry.noradId || !satcatRes)) {
      setText(elLibraryStatus, 'SATCAT…');
    } else if (satcatFailed || !formatSatcatStatusFn || !satcatRes) {
      setText(elLibraryStatus, moduleFail('libraryTitle'));
    } else {
      setText(elLibraryStatus, formatSatcatStatusFn(
        lang,
        satcatRes.state,
        { code: satcatRes.errorCode, httpStatus: satcatRes.httpStatus, detail: satcatRes.error },
      ));
    }
    const record = satcatFor === entry.noradId ? satcatRes?.record ?? null : null;
    if (formatSatcatFieldsFn) {
      for (const [name, value] of formatSatcatFieldsFn(record, launchSites, unknown, formatNumber)) field(name, value);
    }
  };

  let launchSitesStarted = false;

  const ensureSatcat = (auto = false) => {
    const id = selectedId;
    if (!id) return;
    if (auto && satcatFailed) return;
    if (satcatFor === id) {
      paintLibrary();
      return;
    }
    satcatFor = id;
    satcatRes = null;
    satcatFailed = false;
    paintLibrary();
    void loadLibraryModule().then(({ fetchSatcat, formatOmmFields, formatSatcatFields, formatSatcatStatus, loadLaunchSites }) => {
      formatOmmFieldsFn = formatOmmFields;
      formatSatcatFieldsFn = formatSatcatFields;
      formatSatcatStatusFn = formatSatcatStatus;
      if (!launchSitesStarted) {
        launchSitesStarted = true;
        void loadLaunchSites()
          .then((sites) => {
            if (disposed) return;
            launchSites = sites;
            paintLibrary();
          })
          .catch(() => { launchSitesStarted = false; });
      }
      if (satcatFor === id) paintLibrary();
      return fetchSatcat(id);
    }).then((result) => {
      if (satcatFor !== id) return;
      satcatRes = result;
      satcatFailed = false;
      paintLibrary();
    }).catch(() => {
      if (satcatFor !== id) return;
      satcatFor = 0;
      satcatRes = null;
      satcatFailed = true;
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
          ? `${tr('stationsFail')} ${stationLoad.error ?? ''}`
          : `${stationLoad.source} · ${stationLoad.origin} · ${stationLoad.stations.length} · ${when}${stationLoad.error ? ` · ${stationLoad.error}` : ''}`,
      );
    }
    if (stationsFailed) parts.push(moduleFail('stations'));
    const nextNote = parts.join('  ·  ');
    if (elLayerNote.textContent !== nextNote) setText(elLayerNote, nextNote);
    syncToggleState(elStarlinkBtn, enabled.has('starlink') && starlinkIds.length > 0);
    syncToggleState(elStationsBtn, stationsOn);
    syncToggleState(elViewDistro, mapOn && !densityOn && !trackOn);
    syncToggleState(elViewTrack, trackOn);
    syncToggleState(elViewDensity, densityOn);
    syncToggleState(elViewGlobe, !mapOn && lunarMode() === 'globe');
  };

  let renderTrackMapFn: ((canvas: HTMLCanvasElement, entryName: string | null, satrec: ReturnType<typeof catalog.satrecFor>, simMs: number, view: { lat: number; lon: number; label: string } | null, lang: Lang) => void) | null = null;
  const trackMapGate = createRetryGate();
  let trackReq: { name: string | null; satrec: ReturnType<typeof catalog.satrecFor>; ms: number } | null = null;
  const ensureTrackMap = lazyOnce(trackMapGate, loadChartsModule, (mod) => {
    renderTrackMapFn = mod.renderTrackMap;
    if (!disposed && trackOn && trackReq) {
      mod.renderTrackMap(elDistro, trackReq.name, trackReq.satrec, trackReq.ms, placeOf(), lang);
    }
    syncChartsLang(mod);
  });
  const drawTrackMap = () => {
    const entry = catalog.byId.get(selectedId);
    const satrec = catalog.satrecFor(selectedId);
    if (renderTrackMapFn) {
      renderTrackMapFn(elDistro, entry?.name ?? null, satrec ?? null, simMs, placeOf(), lang);
      return;
    }
    trackReq = { name: entry?.name ?? null, satrec: satrec ?? null, ms: simMs };
    ensureTrackMap();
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
        paintDensity(densityCache.cells, densityCache.title);
        return;
      }
      if (densityJob) {
        if (densityCache) paintDensity(densityCache.cells, densityCache.title);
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
        const starlink = starlinkIds.length
          ? tr('densityStarlinkReady')
            .replace('{ready}', String(starlinkReadyCount))
            .replace('{total}', String(starlinkIds.length))
          : tr('densityStarlinkOff');
        const title = tr('densitySummary')
          .replace('{loaded}', String(catalogCount))
          .replace('{total}', String(loaded.length))
          .replace('{time}', formatUtc(requestMs))
          .replace('{starlink}', starlink);
        densityCache = { cells, title };
        densityKey = requestKey;
        densityAt = performance.now();
        if (densityOn) paintDensity(cells, title);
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
          return loadDensityModule().then(({ binDensity }) => {
            finishDensity(binDensity(positions), catalogCount, starlinkReadyCount);
          }).catch(() => {});
        })
        .finally(() => {
          if (densityJob === job) densityJob = null;
        });
      if (densityCache) paintDensity(densityCache.cells, densityCache.title);
      return;
    }
    paintDistribution(points, `${points.length} plotted · loaded catalog`);
  };

  let drawDensityFn: typeof DrawDensityFn | null = null;
  const densityViewGate = createRetryGate();
  const pendingDensity = createLatestSlot<{ cells: DensityCell[]; title: string }>();
  const ensureDensityView = lazyOnce(densityViewGate, loadDensityViewModule, ({ drawDensity }) => {
    drawDensityFn = drawDensity;
    const latest = pendingDensity.take();
    if (!disposed && densityOn && latest) drawDensity(elDistro, latest.cells, latest.title, 10, 10, lang);
  });
  const paintDensity = (cells: DensityCell[], title: string) => {
    pendingDensity.set({ cells, title });
    if (drawDensityFn) {
      const latest = pendingDensity.take();
      if (latest) drawDensityFn(elDistro, latest.cells, latest.title, 10, 10, lang);
      return;
    }
    ensureDensityView();
  };
  let drawDistributionFn: typeof DrawDistributionFn | null = null;
  const distributionGate = createRetryGate();
  const pendingDistribution = createLatestSlot<{ points: DistroPoint[]; title: string }>();
  const ensureDistribution = lazyOnce(distributionGate, loadDistributionModule, ({ drawDistribution }) => {
    drawDistributionFn = drawDistribution;
    const latest = pendingDistribution.take();
    if (!disposed && mapOn && !densityOn && !trackOn && latest) {
      drawDistribution(elDistro, latest.points, latest.title);
    }
  });
  const paintDistribution = (points: DistroPoint[], title: string) => {
    pendingDistribution.set({ points, title });
    if (drawDistributionFn) {
      const latest = pendingDistribution.take();
      if (latest) drawDistributionFn(elDistro, latest.points, latest.title);
      return;
    }
    ensureDistribution();
  };
  let sampleHistoryFn: typeof SampleHistoryFn | null = null;
  const historyModGate = createRetryGate();
  const ensureHistoryMod = lazyOnce(historyModGate, loadHistoryModule, ({ sampleHistory }) => {
    sampleHistoryFn = sampleHistory;
    clearTrack(false);
  });

  paintChrome();
  exportPasses.disabled = remindPass.disabled = true;
  setText(elPassMeta, tr('noCity'));
  setText(elCountdown, tr('countdownNeedCity'));
  const cityLoader = createCityLoader(() => loadCityIndexInWorker(), {
    onReady: (index) => {
      cityIndex = index;
      tonight.citiesReady();
    },
    onError: () => {
      setText(elCityNote, tr('citiesFail'));
    },
  });
  const ensureCities = cityLoader.ensure;
  const idleScheduler = createIdleScheduler(
    window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    },
    () => disposed,
  );
  const scheduleIdle = idleScheduler.schedule;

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
    const historyMinutes = Number(elHistoryWindow.value) || 90;
    const historyKey = `${selectedId}:${Math.round(simMs / 20000)}:${historyMinutes}:${historyAnchor ?? 0}`;
    if (historyKey !== lastHistoryKey && now - lastHistoryAt > 400) {
      lastHistoryKey = historyKey;
      lastHistoryAt = now;
      const satrec = catalog.satrecFor(selectedId);
      if (!satrec) earth?.setHistory(null);
      else {
        const start = historyAnchor ?? simMs - historyMinutes * 60_000;
        const minutes = Math.max(1, (simMs - start) / 60_000);
        if (sampleHistoryFn) {
          earth?.setHistory(sampleHistoryFn(satrec, date, minutes));
        } else {
          ensureHistoryMod();
        }
      }
    }
    labels(date);
    earth?.render();
    fpsFrames += 1;
    if (now - fpsSince >= 500) {
      const fps = Math.round((fpsFrames * 1000) / (now - fpsSince));
      setText(elFps, `${fps} FPS`);
      elFps.className = `pill num ${fps >= 50 ? 'ok' : fps >= 25 ? 'warn' : 'bad'}`;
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
      if (densityOn) elDistro.getContext('2d')?.clearRect(0, 0, elDistro.width, elDistro.height);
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
      if (elScrub.value !== slider) elScrub.value = slider;
    }
    const offset = simMs - Date.now();
    const realtime = followNow && (!playing || speed === 1);
    const clockText = formatUtc(simMs);
    if (elClock.textContent !== clockText) setText(elClock, clockText);
    const modeText = realtime ? tr('realtime') : `${tr('simulated')} ${formatOffset(offset, lang)}`;
    if (elClockMode.textContent !== modeText) setText(elClockMode, modeText);
    const modeClass = realtime ? 'live' : '';
    if (elClockMode.className !== modeClass) elClockMode.className = modeClass;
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
        clearTrack();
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
    clearInterval(passCountdownTimer);
    clearInterval(clockTimer);
    clearInterval(ipTimer);
    clearInterval(kpTimer);
    if (passTimer != null) clearTimeout(passTimer);
    clearTimeout(radarTimer);
    if (remindTimer != null) clearTimeout(remindTimer);
    idleScheduler.cancelAll();
    radarRequest?.abort();
    feedList.forEach(feed => feed.dispose());
    disposeViewBar();
    lifecycle.abort();
    screeningClient?.dispose();
    pendingShellOmm.clear();
    pendingDensity.clear();
    pendingDistribution.clear();
    shellClient?.dispose();
    earth?.dispose();
  }, lifeSignal);
  await catalog.init();
  scheduleIdle(() => ensureLunarSystem(), 1500);
  scheduleIdle(() => void ensureCities(), 2500);
  scheduleIdle(() => void paintIp(), 2500);
  scheduleIdle(() => ensureSatcat(true), 2500);
}
