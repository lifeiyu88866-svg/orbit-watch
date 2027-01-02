import { readStorage, setFormatUnits, writeStorage } from './ui/format';
import { createLazyLoader, createRetryGate } from './ui/lazy-modules';

export type Lang = 'en' | 'zh' | 'ja' | 'ko' | 'ru' | 'es' | 'pt' | 'fr';

export const LANGS: Lang[] = ['zh', 'en', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'];

const en = {
  appTitle: 'ORBIT WATCH 2.5 · Satellite Tracker',
  subtitle: 'ORBIT WATCH 2.5 · SGP4 · CELESTRAK',
  searchPh: 'Search name or NORAD',
  searchRemote: 'Search CelesTrak',
  refresh: 'Refresh elements',
  refreshShort: 'Refresh', more: 'More',
  focusSat: 'Focus satellite',
  altitude: 'Altitude',
  speed: 'Speed',
  inclination: 'Inclination',
  period: 'Period',
  latitude: 'Latitude',
  longitude: 'Longitude',
  apogee: 'Apogee (mean)',
  perigee: 'Perigee (mean)',
  eccentricity: 'Eccentricity',
  epoch: 'TLE epoch',
  age: 'Element age',
  passTitle: 'Pass prediction',
  cityPh: 'City, e.g. 北京 / Shanghai / Singapore',
  resolve: 'Resolve',
  modeSky: 'Nearby sky',
  modeRegion: 'Ground region',
  minEl: 'Min elevation',
  radius: 'Radius km',
  window: 'Window',
  lat: 'Lat',
  lon: 'Lon',
  height: 'Height m',
  useCoords: 'Use coordinates',
  invalidLat: 'Enter a latitude from −90° to 90°.',
  invalidLon: 'Enter a longitude from −180° to 180°.',
  focusCity: 'Focus city',
  play: 'Play',
  pause: 'Pause',
  now: 'Now',
  autoRotate: 'Auto-rotate view',
  fullscreen: 'Fullscreen',
  ipFailed: 'IP unavailable',
  themeGlass: 'Glass',
  themeSolid: 'Solid',
  exitFullscreen: 'Exit fullscreen',
  legendIss: 'Amber · ISS',
  legendSat: 'Cyan · catalog',
  legendCity: 'Gold · observer',
  legendNadir: 'Gold line · subsatellite track',
  legendShell: 'Color shells · Starlink',
  legendStation: 'Green · ground stations',
  calculating: 'Computing passes from the propagated orbit…',
  noCity: 'Enter a city, or a latitude and longitude, to predict passes.',
  noPass: 'No pass in this window.',
  unresolved: 'This city could not be resolved in GeoNames or OpenStreetMap. No pass times were computed.',
  ambiguous: 'Several cities match. Choose one. No pass times until you do.',
  chooseList: 'Choose a city from the list.',
  propagationFailed: 'SGP4 could not propagate this satellite. No pass times are shown.',
  realtime: 'REAL-TIME',
  simulated: 'SIMULATED',
  geometric: 'Geometric elevation, no atmospheric refraction.',
  rise: 'Rise',
  culmination: 'Culmination',
  set: 'Set',
  duration: 'Duration',
  maxEl: 'Max elevation',
  visibility: 'Visibility',
  visibleOnly: 'Likely visible only',
  share: 'Copy link',
  snapshot: 'Save PNG',
  useLocation: 'Use my location',
  groundTrack: 'Ground track',
  exportIcs: 'Export .ics',
  remindPass: 'Remind me',
  exportCsv: 'Export .csv',
  watchOnly: 'Watchlist only',
  prefsExport: 'Export settings',
  catalogCsv: 'Export catalog CSV',
  prefsImport: 'Import settings',
  sortBy: 'Sort',
  regime: 'Orbit',
  regimeAll: 'All',
  regimeHeo: 'HEO (eccentric)',
  sortName: 'Name',
  sortAlt: 'Altitude',
  sortInc: 'Inclination',
  sortEpoch: 'Freshest data',
  altRange: 'Alt km',
  incRange: 'Inc °',
  locating: 'Locating…',
  locationFailed: 'Location unavailable or denied; enter coordinates manually.',
  copied: 'Copied',
  helpTitle: 'Keyboard shortcuts',
  helpPlay: 'play / pause',
  helpStep: 'step 60 s (Shift: 600 s)',
  helpFullscreen: 'fullscreen',
  helpToggle: 'this help',
  helpClose: 'close help',
  close: 'Close',
  sunlight: 'Sunlight',
  sunlitNow: 'sunlit',
  visibleLikely: 'likely visible',
  eclipsed: 'in Earth shadow',
  daylight: 'observer in daylight/twilight',
  azimuth: 'Azimuth',
  enters: 'Enters region',
  closest: 'Closest approach',
  leaves: 'Leaves region',
  minRange: 'Minimum range',
  inProgress: 'In progress',
  continuous: 'Above the mask for the whole window. Rise and set are not invented.',
  continuousRegion: 'Inside the region for the whole window. Entry and exit are not invented.',
  noRise: 'Already above the mask at the window start. Rise time was not found.',
  noSet: 'Still above the mask at the window end. Set time is outside this window.',
  noEnter: 'Already inside the region at the window start. Entry time was not found.',
  noLeave: 'Still inside the region at the window end. Exit time is outside this window.',
  nextPassIn: 'Next pass in {time}',
  visibleFilter: 'Likely visible only: {shown} of {total} passes.',
  sunEl: 'sun',
  passAfter: 'Passes after',
  local: 'Local',
  utc: 'UTC',
  noTz: 'No timezone for these coordinates. Times are UTC only.',
  geonames: 'GeoNames',
  osm: 'OpenStreetMap Nominatim',
  userCoords: 'Coordinates you entered',
  resolved: 'Resolved',
  population: 'population',
  onlineEmpty: 'No online match either.',
  onlineFail: 'Online geocoder failed',
  shown: 'shown',
  satellites: 'satellites',
  loadingGroup: 'Loading group…',
  groupFail: 'Group load failed',
  remoteEmpty: 'CelesTrak returned no satellites for that query.',
  remoteFail: 'CelesTrak search failed',
  decayed: 'SGP4 returned no position at this time.',
  webgl: 'WebGL is unavailable. The globe cannot be drawn. Pass math still runs in the panels.',
  inView: 'In view now',
  below: 'Below the elevation mask',
  elevation: 'Elevation',
  range: 'Slant range',
  ground: 'Ground range',
  partial: 'Some groups used a fallback',
  batching: 'Large catalog: marker positions update in batches.',
  issStays: 'ISS stays on the globe.',
  selectPrompt: 'Select a satellite.',
  tzFrom: 'Timezone from nearest GeoNames city',
  kmAway: 'km away',
  next: 'Next',
  citiesFail: 'City catalog failed to load. Name search is unavailable; coordinates still work.',
  keptPrevious: 'The new query was not resolved. The previous place is unchanged.',
  viewGlobe: 'Globe',
  viewDistro: 'Distribution',
  starlink: 'Starlink',
  stations: 'Stations',
  history: 'History',
  playHistory: 'Play history',
  libraryTitle: 'Satellite library',
  countdownNeedCity: 'Choose a city to start the pass countdown.',
  countdownNone: 'No upcoming pass in this window.',
  countdownRise: 'Next rise',
  countdownSet: 'In view · sets',
  countdownOpen: 'In view for the whole window. No set time.',
  unknown: 'Unknown',
  stationsFail: 'Ground stations could not be loaded. No station is drawn.',
  console: 'Console',
  density: 'Density',
  screenTitle: 'Approach screening',
  compareTitle: 'Orbit comparison',
  planTitle: 'Observation plan',
  historyTitle: 'Element history',
  screenGo: 'Screen selected satellite',
  exportText: 'Export .txt',
  pin: 'Pin selected',
  clearPins: 'Clear pins',
  buildPlan: 'Build plan',
  planWatch: 'Watchlist plan',
  helpWatch: 'watch / unwatch selected',
  helpTheme: 'glass / solid theme',
  helpQuality: '4K quality',
  helpModel: 'satellite 3D model',
  helpClouds: 'cloud layer',
  helpGraticule: 'graticule',
  helpStars: 'stars',
  helpAtmos: 'atmosphere',
  helpMoon: 'moon',
  helpReset: 'reset view',
  helpRotate: 'auto-rotate',
  helpSnapshot: 'save PNG',
  decayHigh: 'decay risk high (rough)',
  decayElevated: 'decay risk elevated (rough)',
  loadHistory: 'Load historical elements',
  watchToggle: 'Watch/unwatch',
  ipInfoTip: 'Current exit IP and approximate location (proxy/VPN node when active, not GPS); click to set as observer and refresh',
  consoleLeft: 'Satellite list',
  consoleTimebar: 'Timeline',
  compareEmpty: 'No satellites are pinned.',
  densitySummary: '{loaded}/{total} loaded catalog satellites at {time}\n{starlink}. Stations are not included.',
  densityStarlinkReady: 'Starlink {ready}/{total} positioned',
  densityStarlinkOff: 'Starlink not loaded',
  remindNoPass: 'No future pass to remind about.',
  remindUnsupported: 'Notifications are not supported here.',
  remindDenied: 'Notification permission not granted.',
  remindBody: 'Pass in about 5 minutes. Look up.',
  remindSet: 'Reminder set for 5 minutes before the {time} pass. Keep this page open.',
  lunarOpen: 'Earth–Moon',
  lunarLoadError: 'Failed to load lunar ephemeris. Reopen or reload the page.',
  noSelectedSat: 'No satellite is selected.',
  screeningBusy: 'Screening…',
  planBusy: 'Building the plan…',
  watchlistEmpty: 'Watchlist is empty; star satellites in the catalog first.',
  historyBusy: 'Loading historical elements…',
  moduleLoadFail: 'Failed to load: {name}. Click again to retry.',
  tonightOpen: 'Tonight’s sky',
  tonightCurrent: 'Tonight for this satellite',
  observeList: 'Observing list',
  elStatus: '{body} ahead of this clock|No orbital elements for this satellite. Pass times are not shown.|Live CelesTrak GP. Fetched {fetched}. TLE epoch {epoch} (age {age}). {url}|Cached elements from the last successful fetch at {fetched}, not a new live download. TLE epoch {epoch} (age {age}).|Bundled snapshot shipped with ORBIT WATCH (retrieved {fetched}). Not a live download. TLE epoch {epoch} (age {age}).|Live fetch failed: {err}.|Refreshing from CelesTrak.|These elements are stale. Times below are still computed from them, but the orbit may have drifted.|The epoch is ahead of this clock.|LIVE|CACHED|BUNDLED|NO ELEMENTS|REFRESHING|epoch|some groups fell back',
  layerUi: ' min| max|Layers|Labels B|Radar V|Quakes E|Flights J|Aurora U|Clouds C|Stars S|Grid G',
  ariaUi: 'Scroll views left|Scroll views right|Local / UTC|Planetary K index (NOAA)|Find a station|Return to passes|Language|Load group|Simulation time|Data layers|speed|keyboard shortcuts|Back one day|Forward one day|Predicted passes|Rehearsal timeline|Return|Close solar system|Zoom out|Zoom in|Imagery location',
  lazyUi: 'Failed to load {name}. Click again to retry or reload the page.|3D model gallery|Street imagery|Solar system|Solar system view',
  fmtUnits: 'h|m|s| |SIM',
} as const;

const zh = {
  appTitle: '全球太空态势中心 · ORBIT WATCH 2.5',
  subtitle: 'ORBIT WATCH 2.5 · SGP4 · CELESTRAK',
  searchPh: '搜索名称或 NORAD 编号',
  searchRemote: '在 CelesTrak 搜索',
  refresh: '刷新根数',
  refreshShort: '刷新根数', more: '更多',
  focusSat: '定位卫星',
  altitude: '轨道高度',
  speed: '速度',
  inclination: '倾角',
  period: '周期',
  latitude: '纬度',
  longitude: '经度',
  apogee: '远地点（平均）',
  perigee: '近地点（平均）',
  eccentricity: '偏心率',
  epoch: 'TLE 历元',
  age: '根数年龄',
  passTitle: '过境预测',
  cityPh: '输入城市，例如 北京 / 上海 / 新加坡',
  resolve: '解析',
  modeSky: '附近天空',
  modeRegion: '地面区域',
  minEl: '最低仰角',
  radius: '半径 km',
  window: '时间窗',
  lat: '纬度',
  lon: '经度',
  height: '高度 m',
  useCoords: '使用坐标',
  invalidLat: '请输入 −90° 至 90° 之间的纬度。',
  invalidLon: '请输入 −180° 至 180° 之间的经度。',
  focusCity: '定位城市',
  play: '播放',
  pause: '暂停',
  now: '回到现在',
  autoRotate: '自动旋转视角',
  fullscreen: '全屏',
  ipFailed: 'IP 不可用',
  themeGlass: '玻璃',
  themeSolid: '实色',
  exitFullscreen: '退出全屏',
  legendIss: '琥珀 · 国际空间站',
  legendSat: '青色 · 卫星',
  legendCity: '金色 · 观测点',
  legendNadir: '金色线 · 星下点轨迹',
  legendShell: '彩色壳层 · 星链',
  legendStation: '绿色 · 地面站',
  calculating: '正在用传播后的轨道计算过境…',
  noCity: '输入城市，或纬度和经度，以预测过境。',
  noPass: '这个时间窗内没有过境。',
  unresolved: '在 GeoNames 和 OpenStreetMap 中都无法解析该城市。没有计算过境时间。',
  ambiguous: '有多个城市匹配。请选择一个。选定前不计算过境时间。',
  chooseList: '请从列表中选择城市。',
  propagationFailed: 'SGP4 无法传播这颗卫星。不显示过境时间。',
  realtime: '实时',
  simulated: '模拟时间',
  geometric: '几何仰角，不含大气折射。',
  rise: '升起',
  culmination: '最高点',
  set: '落下',
  duration: '时长',
  maxEl: '最大仰角',
  visibility: '可见性',
  visibleOnly: '只看可能可见',
  share: '复制链接',
  snapshot: '存 PNG',
  useLocation: '用我的位置',
  groundTrack: '地面轨迹',
  exportIcs: '导出 .ics',
  remindPass: '提醒我',
  exportCsv: '导出 .csv',
  watchOnly: '只看收藏',
  prefsExport: '导出设置',
  catalogCsv: '导出目录 CSV',
  prefsImport: '导入设置',
  sortBy: '排序',
  regime: '轨道',
  regimeAll: '全部',
  regimeHeo: '大椭圆',
  sortName: '名称',
  sortAlt: '高度',
  sortInc: '倾角',
  sortEpoch: '数据最新',
  altRange: '高度 km',
  incRange: '倾角 °',
  locating: '定位中…',
  locationFailed: '定位不可用或被拒绝，请手动输入坐标。',
  copied: '已复制',
  helpTitle: '键盘快捷键',
  helpPlay: '播放 / 暂停',
  helpStep: '步进 60 秒（Shift：600 秒）',
  helpFullscreen: '全屏',
  helpToggle: '打开/关闭本帮助',
  helpClose: '关闭帮助',
  close: '关闭',
  sunlight: '阳光',
  sunlitNow: '被照亮',
  visibleLikely: '可能可见',
  eclipsed: '在地影中',
  daylight: '观测点天未黑',
  azimuth: '方位角',
  enters: '进入区域',
  closest: '最近时刻',
  leaves: '离开区域',
  minRange: '最近距离',
  inProgress: '正在过境',
  continuous: '整个时间窗都高于仰角门限。没有编造升起或落下时间。',
  continuousRegion: '整个时间窗都在区域内。没有编造进入或离开时间。',
  noRise: '时间窗开始时已经高于门限，没有找到升起时间。',
  noSet: '时间窗结束时仍高于门限，落下时间在窗口之外。',
  noEnter: '时间窗开始时已经在区域内，没有找到进入时间。',
  noLeave: '时间窗结束时仍在区域内，离开时间在窗口之外。',
  nextPassIn: '下一次过境倒计时：{time}',
  visibleFilter: '只显示可能可见：{shown}/{total} 次。',
  sunEl: '太阳高度',
  passAfter: '过境起点',
  local: '当地时间',
  utc: 'UTC',
  noTz: '这些坐标没有时区，只显示 UTC。',
  geonames: 'GeoNames',
  osm: 'OpenStreetMap Nominatim',
  userCoords: '你输入的坐标',
  resolved: '已解析',
  population: '人口',
  onlineEmpty: '在线地理编码也没有结果。',
  onlineFail: '在线地理编码失败',
  shown: '显示',
  satellites: '颗卫星',
  loadingGroup: '正在加载分组…',
  groupFail: '分组加载失败',
  remoteEmpty: 'CelesTrak 没有返回匹配的卫星。',
  remoteFail: 'CelesTrak 搜索失败',
  decayed: 'SGP4 在这个时刻没有返回位置。',
  webgl: 'WebGL 不可用，无法绘制地球。面板里的过境计算仍然可用。',
  inView: '当前可见',
  below: '低于仰角门限',
  elevation: '仰角',
  range: '斜距',
  ground: '地面距离',
  partial: '部分分组使用了回退数据',
  batching: '卫星较多，位置分批更新。',
  issStays: '国际空间站始终显示在地球上。',
  selectPrompt: '请选择一颗卫星。',
  tzFrom: '时区来自最近的 GeoNames 城市',
  kmAway: '公里外',
  next: '下一次',
  citiesFail: '城市表加载失败。名称搜索不可用，仍可输入坐标。',
  keptPrevious: '新的查询没有解析成功。仍显示上一个地点。',
  viewGlobe: '地球',
  viewDistro: '分布图',
  starlink: '星链',
  stations: '地面站',
  history: '历史轨迹',
  playHistory: '回放',
  libraryTitle: '卫星资料库',
  countdownNeedCity: '先选择城市，才开始过境倒计时。',
  countdownNone: '这个时间窗内没有下一次过境。',
  countdownRise: '距下次升起',
  countdownSet: '正在过境 · 距落下',
  countdownOpen: '整个时间窗都可见，没有落下时间。',
  unknown: '未知',
  stationsFail: '地面站数据没有加载成功，不绘制站点。',
  console: '控制台',
  density: '密度',
  screenTitle: '接近筛选',
  compareTitle: '轨道比较',
  planTitle: '过境观测计划',
  historyTitle: '历史根数',
  screenGo: '筛选当前卫星',
  exportText: '导出 .txt',
  pin: '钉住当前卫星',
  clearPins: '清除钉选',
  buildPlan: '生成计划',
  planWatch: '收藏计划',
  helpWatch: '收藏/取消收藏选中卫星',
  helpTheme: '玻璃/实色主题',
  helpQuality: '4K 画质',
  helpModel: '卫星 3D 模型',
  helpClouds: '云层',
  helpGraticule: '经纬网',
  helpStars: '星空',
  helpAtmos: '大气层',
  helpMoon: '月球',
  helpReset: '重置视角',
  helpRotate: '自动旋转',
  helpSnapshot: '保存 PNG',
  decayHigh: '衰减风险高（粗略）',
  decayElevated: '衰减风险较高（粗略）',
  loadHistory: '加载历史根数',
  watchToggle: '收藏/取消收藏',
  ipInfoTip: '当前出口 IP 及其大致位置（开代理/VPN 时为节点位置，非 GPS）；点击设为观测点并刷新',
  consoleLeft: '卫星列表',
  consoleTimebar: '时间轴',
  compareEmpty: '还没有钉住的卫星。',
  densitySummary: '{loaded}/{total} 颗已加载目录卫星 · {time}\n{starlink}。观测站不计入。',
  densityStarlinkReady: 'Starlink 已定位 {ready}/{total}',
  densityStarlinkOff: 'Starlink 未加载',
  remindNoPass: '没有未来的过境可提醒。',
  remindUnsupported: '此浏览器不支持通知。',
  remindDenied: '通知权限未授予。',
  remindBody: '约 5 分钟后过境，抬头看。',
  remindSet: '已设置提醒：{time} 过境前 5 分钟。页面需保持打开。',
  lunarOpen: '地月系统',
  lunarLoadError: '地月星历加载失败，请再次打开或刷新页面。',
  noSelectedSat: '没有选中的卫星。',
  screeningBusy: '正在筛选…',
  planBusy: '正在计算计划…',
  watchlistEmpty: '收藏名单是空的，先在目录里点星标收藏卫星。',
  historyBusy: '正在读取历史根数…',
  moduleLoadFail: '加载失败：{name}。请重试。',
  tonightOpen: '今晚观测',
  tonightCurrent: '今晚看当前目标',
  observeList: '观测清单',
  elStatus: '超前 {body}|没有这个卫星的轨道根数。不显示过境时间。|实时 CelesTrak GP。抓取于 {fetched}。TLE 历元 {epoch}（数据年龄 {age}）。{url}|浏览器缓存的根数，来自上次成功抓取 {fetched}，不是这次的实时下载。TLE 历元 {epoch}（数据年龄 {age}）。|随应用提供的快照（获取于 {fetched}），不是实时下载。TLE 历元 {epoch}（数据年龄 {age}）。|实时抓取失败：{err}。|正在从 CelesTrak 刷新。|根数已过期。下面的时间仍由这些根数计算，但轨道可能已经漂移。|历元时间超前于本机时钟。|实时|缓存|内置快照|无根数|正在刷新|历元|部分分组回退',
  layerUi: ' 最小| 最大|图层|地名标注 B|天气雷达 V|地震 E|航班 J|极光 U|云层 C|星空 S|经纬网 G',
  ariaUi: '向左查看更多视图|向右查看更多视图|本地 / UTC|地磁 Kp 指数（NOAA）|筛选地面站|返回过境列表|语言|加载分组|模拟时间|图层|倍速|键盘快捷键|后退一天|前进一天|过境预报|演练时间轴|返回|关闭太阳系|缩小|放大|影像地点',
  lazyUi: '{name}加载失败，请重试或刷新页面。|3D 模型图鉴|街道影像|太阳系|太阳系视图',
  fmtUnits: '小时|分|秒||模拟',
} as const satisfies Record<keyof typeof en, string>;

export type I18nKey = keyof typeof en;

type LocaleTable = Record<I18nKey, string>;
type ExtraLang = Exclude<Lang, 'en' | 'zh'>;
type LocaleLoader = () => Promise<{ default: LocaleTable; lunarUi?: string }>;

const DEFAULT_LOADERS: Record<ExtraLang, LocaleLoader> = {
  ja: createLazyLoader(() => import('./i18n-locales/ja')),
  ko: createLazyLoader(() => import('./i18n-locales/ko')),
  ru: createLazyLoader(() => import('./i18n-locales/ru')),
  es: createLazyLoader(() => import('./i18n-locales/es')),
  pt: createLazyLoader(() => import('./i18n-locales/pt')),
  fr: createLazyLoader(() => import('./i18n-locales/fr')),
};

const TABLES: Partial<Record<Lang, LocaleTable>> = { en, zh };
const EXTRA_LUNAR: Partial<Record<Lang, string>> = {};
const IN_FLIGHT = new Map<Lang, Promise<boolean>>();
const RETRY_GATES = new Map<Lang, ReturnType<typeof createRetryGate>>();

setFormatUnits('en', en.fmtUnits);
setFormatUnits('zh', zh.fmtUnits);

function getGate(lang: Lang) {
  let gate = RETRY_GATES.get(lang);
  if (!gate) {
    gate = createRetryGate();
    RETRY_GATES.set(lang, gate);
  }
  return gate;
}

export function languageFailed(lang: Lang): boolean {
  return RETRY_GATES.get(lang)?.failed ?? false;
}

export function localeFallbackNotice(lang: string): { text: string; retry: string } {
  return {
    text: `Language pack unavailable offline (${(lang || 'en').toUpperCase()}) — showing English.`,
    retry: 'Retry',
  };
}

/**
 * Lazily load a non-default locale table (ja/ko/ru/es/pt/fr) and cache it.
 * Built-in `en` and `zh` resolve immediately without network requests.
 * Failures trip a retry gate so background calls never loop; explicit retries pass `{ retry: true }`.
 */
export function ensureLanguage(
  lang: Lang,
  loaderOrOpts?: LocaleLoader | { retry?: boolean; loader?: LocaleLoader },
): Promise<boolean> {
  if (TABLES[lang]) return Promise.resolve(true);
  const pending = IN_FLIGHT.get(lang);
  if (pending) return pending;
  const explicitLoader = typeof loaderOrOpts === 'function' ? loaderOrOpts : loaderOrOpts?.loader;
  const retry = typeof loaderOrOpts === 'function' ? true : loaderOrOpts?.retry;
  const run = explicitLoader ?? DEFAULT_LOADERS[lang as ExtraLang];
  if (!run) return Promise.resolve(false);
  const gate = getGate(lang);
  if (gate.skip(retry)) return Promise.resolve(false);
  const promise = run()
    .then((mod) => {
      TABLES[lang] = mod.default;
      if (mod.lunarUi) EXTRA_LUNAR[lang] = mod.lunarUi;
      if (mod.default?.fmtUnits) setFormatUnits(lang, mod.default.fmtUnits);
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

export function isLanguageLoaded(lang: Lang): boolean {
  return Boolean(TABLES[lang]);
}

export function getLunarLocalePacked(lang: string): string | undefined {
  return EXTRA_LUNAR[lang as Lang];
}

export function translate(lang: Lang, key: I18nKey): string {
  return TABLES[lang]?.[key] ?? en[key];
}

export function detectLanguage(): Lang {
  const saved = readStorage('orbit-watch-lang');
  if (saved && (LANGS as string[]).includes(saved)) return saved as Lang;
  const nav = typeof navigator !== 'undefined' ? navigator.language.toLowerCase() : '';
  const match = LANGS.find((code) => nav.startsWith(code));
  return match ?? 'en';
}

export function applyLanguage(lang: Lang): void {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang;
  const byId = (id: string) => document.getElementById(id);
  const tr = (k: I18nKey) => translate(lang, k);
  document.title = tr('appTitle');
  const [prev, next, wallTitle, kpTitle, filterLabel, backPasses, ...aria] = tr('ariaUi').split('|');
  const setTitle = (id: string, text: string) => { const el = byId(id); if (el) el.title = text; };
  setTitle('refresh', tr('refresh'));
  setTitle('wall-clock', wallTitle);
  setTitle('kp-info', kpTitle);
  const alt = tr('altRange');
  const inc = tr('incRange');
  const [minSuffix, maxSuffix, layersTitle, ...layerLabels] = tr('layerUi').split('|');
  const closeLabel = tr('close');
  const setAria = (id: string, label: string) => byId(id)?.setAttribute('aria-label', label);
  const ids = 'lang-select|add-group|scrub|layers|speed|help-btn|lunar-earlier|lunar-later|tonight-results|field-seek|offline-card-close|solar-close|surface-wider|surface-closer|surface-examples'.split('|');
  ids.forEach((id, i) => setAria(id, aria[i]));
  for (const id of ['station-close', 'tonight-close', 'surface-close', 'models-close']) setAria(id, closeLabel);
  for (const [id, label] of [
    ['view-prev', prev], ['view-next', next], ['search', tr('searchPh')],
    ['alt-min', alt + minSuffix], ['alt-max', alt + maxSuffix],
    ['inc-min', inc + minSuffix], ['inc-max', inc + maxSuffix],
    ['station-filter', filterLabel], ['city-input', tr('cityPh')],
    ['coord-lat', tr('latitude')], ['coord-lon', tr('longitude')],
    ['coord-h', tr('height')], ['observe-close', backPasses], ['field-close', backPasses],
  ] as const) setAria(id, label);
  const stationFilter = byId('station-filter') as HTMLInputElement | null;
  if (stationFilter) stationFilter.placeholder = filterLabel;
  const stationClose = byId('station-close');
  if (stationClose) stationClose.textContent = closeLabel;
  const title = document.querySelector('.layers-title');
  if (title) title.textContent = layersTitle;
  const layerKeys = 'labels|radar|quakes|flights|aurora|clouds|stars|graticule'.split('|');
  document.querySelectorAll<HTMLButtonElement>('[data-layer]').forEach(button => {
    const idx = layerKeys.indexOf(button.dataset.layer ?? '');
    if (idx >= 0) button.textContent = layerLabels[idx];
  });
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n as I18nKey | undefined;
    if (key && key in en) el.textContent = tr(key);
  });
  document.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]').forEach((el) => {
    const key = el.dataset.i18nPlaceholder as I18nKey | undefined;
    if (key && key in en) el.placeholder = tr(key);
  });
  writeStorage('orbit-watch-lang', lang);
}
