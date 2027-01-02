import type { Lang } from '../i18n';
import { createLazyLoader, createRetryGate } from './lazy-modules';

export const SOLAR_LANGS: readonly Lang[] = ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'];

const SOLAR_INTL: Record<Lang, string> = {
  en: 'en',
  zh: 'zh-CN',
  ja: 'ja-JP',
  ko: 'ko-KR',
  ru: 'ru-RU',
  es: 'es-ES',
  pt: 'pt-BR',
  fr: 'fr-FR',
};

export const SOLAR_NAME_KEYS = [
  'sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune',
  'ceres', 'vesta', 'pluto', 'comet67p',
  'europa', 'ganymede', 'io', 'callisto', 'charon', 'miranda', 'triton',
] as const;
export type SolarNameKey = typeof SOLAR_NAME_KEYS[number];

export const SOLAR_PLANET_KEYS = [
  'sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune',
] as const;
export type SolarPlanetKey = typeof SOLAR_PLANET_KEYS[number];

export const SOLAR_LANDMARK_KEYS = [
  'marsOlympus', 'marsValles',
  'europaPwyll', 'europaCilix',
  'ceresOccator', 'ceresHaulani',
  'vestaMarcia', 'vestaRheasilvia',
  'mercuryCaloris',
] as const;
export type SolarLandmarkKey = typeof SOLAR_LANDMARK_KEYS[number];

export interface SolarLocalePack {
  names: string;
  notes: string;
  landmarks: string;
  ui: string;
}

export const SOLAR_UI_KEYS = [
  // Header & navigation (15)
  'title', 'subtitle', 'filterPlaceholder', 'clear', 'asteroidBelt', 'mainBelt',
  'closeAria', 'orbitOverview', 'closeUp', 'bodyCloseUp', 'topView', 'resetView',
  'starsLabel', 'focusView', 'exitFocus',
  // Context & camera (4)
  'contextLost', 'canvasAria', 'cameraKeys', 'zoomIn', 'zoomOut',
  // Time jump & step (11)
  'backToNow', 'jumpToUtc', 'dateLabel', 'clockLabel', 'apply', 'cancel',
  'jumpError', 'dayBack', 'dayForward', 'monthBack', 'monthForward',
  // Scale & orbit guide (5)
  'scaleCompact', 'scaleDistance', 'scaleAria', 'monthSpanCompact', 'monthSpanDistance',
  // Compare & metrics (8)
  'compareTitle', 'compareScale', 'diameterMean', 'diameterEffective', 'diameterEquatorial',
  'distanceFromSun', 'period2015', 'periodOrbital',
  // Units & chips (5)
  'periodYears', 'periodDays', 'chipComet', 'chipPluto', 'earthMoon',
  // Search & moon entry (3)
  'charonFull', 'moonEntry', 'noMatches',
  // Copy, link, PNG, retry (14)
  'copyImageCredit', 'imageCreditAria', 'imageCreditCopied', 'imageCreditManual',
  'copyLinkLocal', 'copyLink', 'linkLocalAria', 'linkAria',
  'linkUnavailable', 'linkCopiedLocal', 'linkCopied', 'linkManualLocal', 'linkManual',
  'pngFailed', 'retrying', 'retryDetails', 'issueRings', 'issuePreview', 'issuePartial',
  'transparentLabel', 'savePng',
  // Lighting, MOLA, terrain, landmarks (13)
  'phaseLabel', 'molaSurface', 'molaLoading', 'molaRetry', 'molaOpen', 'molaDatum',
  'terrainLabel', 'terrainOff', 'terrain1x', 'terrain4x', 'terrainUnavailable', 'terrainLoading',
  'centerCrater', 'centerLandmark',
  // Coverage keys (5)
  'covTriton', 'covMiranda', 'covGanymede', 'covCallistoEuropa', 'covPlutoCharon',
  // Moon close-up buttons & insets (19)
  'exploreCharon', 'charonTitle', 'barycenter', 'charonLabel', 'charonDistance',
  'charonPlane', 'charonFit', 'charonOnly2026', 'charonAngle',
  'exploreEuropa', 'moonsTitle', 'moonCloseUpAria', 'mirandaCloseUp', 'tritonCloseUp',
  'backTo', 'europaTitle', 'europaDistance', 'europaPlane', 'europaFacts', 'europaOutOfRange',
  // Epochs (5)
  'epochEcliptic', 'epochCometXyz', 'epochCometOut', 'epochPluto', 'epochExtrapolated', 'epochMinor',
  // Descriptions (15)
  'descMola', 'descIo', 'descTriton', 'descCharon', 'descCharonKubrick', 'descGrayMoon',
  'descEuropaMoon', 'descSun', 'descComet', 'descCometPath', 'descDwarf', 'descAsteroid',
  'descPlutoSputnik', 'descInclination',
  // Observation details (9)
  'obsUshasDate', 'obsHollowsDate', 'obsHirisePrefix', 'obsHiriseColor', 'obsHiriseWide',
  'obsOctaviaDate', 'obsFaculaDate', 'obsOccatorDate', 'obsFlareSuffix', 'obsSdoCredit',
  // Mode note (12)
  'modeFlareReplay', 'modeSdoArchive', 'modePhotosphere', 'modeVoyager1986', 'modeVoyager1989',
  'modeNewHorizons', 'modeLoadingMap', 'modeMapUnavailable', 'modePreviewLoading',
  'modePreviewOnly', 'modeDayUnavailable', 'modeCloseUp', 'modeCometRange',
  'modeLinear', 'modeCompressed',
  // Captions (21)
  'capUshas', 'capHollows', 'capHirise', 'capOctavia', 'capOccator', 'capFlareReplay',
  'capSunArchive', 'capWebglArchive', 'capWebgl', 'capBeltDust', 'capMola',
  'capMiranda', 'capTriton', 'capIo', 'capCallisto', 'capGanymede', 'capGrayMoon',
  'capPluto', 'capVesta', 'capCeres', 'capPreviewOnly', 'capFallback', 'capPartial', 'capDefault',
  // Image credit lines (14)
  'creditUtc', 'creditCharon1', 'creditCharon2', 'creditCharon3',
  'creditMiranda2', 'creditMiranda3', 'creditTriton2', 'creditTriton3',
  'creditIoCov', 'creditEuropaCov', 'creditGanymedeCov', 'creditCallistoCov', 'creditGazNote',
  'obsOffline', 'obsRetry',
  'cosmicScale', 'cosmicOffline',
] as const;

export type SolarUiKey = typeof SOLAR_UI_KEYS[number];

type ExtraLang = Exclude<Lang, 'en' | 'zh'>;

const enPack: SolarLocalePack = {
  names: 'Sun|Mercury|Venus|Earth|Mars|Jupiter|Saturn|Uranus|Neptune|Ceres|Vesta|Pluto|67P/Churyumov-Gerasimenko|Europa|Ganymede|Io|Callisto|Charon|Miranda|Triton',
  notes: 'The central star. The close-up shows the photosphere, not the interior.|The innermost planet, with a surface covered in impact craters.|This model shows the thick clouds, not the hidden rocky surface.|Oceans cover most of the surface. Open Earth–Moon for the true relative sizes and distance.|Iron-rich dust gives the surface its red color. Look for the polar caps and dark terrain.|The largest planet. Its bands and Great Red Spot are clouds and storms, not a solid surface.|The principal rings retain their relative size; turn the model sideways to see how thin they are.|Its spin axis is tipped nearly sideways. Methane absorbs red light, giving the clouds a blue-green tint.|The outermost major planet. The texture represents cloud patterns, not live weather.',
  landmarks: 'Olympus Mons|Valles Marineris|Pwyll\\nBright rays|Cilix\\nBright center|Occator\\nBright spots|Haulani\\nBright ejecta|Marcia\\nLarge crater|Rheasilvia\\nPolar basin|Caloris Basin',
  ui: [
    'Solar system|Sun, eight planets and smaller worlds · one clock|Filter by name|Clear|Asteroid belt|Main belt|Close solar system|Orbit overview|Close-up|{body} close-up|Top view|Reset view|Illustrative stars|Focus view|Exit focus',
    '3D view interrupted. If it does not recover, close and reopen Solar system.|{body} 3D close-up|Arrow keys rotate · + / − zoom · Home resets the view|Zoom in|Zoom out',
    'Back to now|Jump to UTC|UTC date|UTC time|Apply|Cancel|Enter a valid UTC date and time from 1957 through 2100.|Back one day|Forward one day|Back 30 days|Forward 30 days',
    'Easy-to-read spacing|Linear distance (AU)|Orbit scale|Orbit guide: radial distances compressed; body markers enlarged.|Distance view: spacing is linear in AU; body markers remain enlarged.',
    'Diameter vs Earth|Equatorial diameters share a scale that fits each pair.|Approx. mean diameter|Effective diameter|Equatorial diameter|Distance from Sun|Period (2015)|Orbital period',
    '{n} yr|{n} d|Comet 67P|Pluto · Dwarf planet|Open Earth–Moon',
    'Charon|{parent} · Show {moon} close-up button|No matching bodies in this view.',
    'Copy image credit|Image credit|Image credit copied|Copy the image credit below manually.|Copy link (this device only)|Copy view link|View link for this device only|View link|A link is unavailable for this view.|Link copied. It works only on this device while Orbit Watch is running.|View link copied|Copy the link below manually. It only works on this device while Orbit Watch is running.|Copy the link below manually.|Could not create the PNG.|Retrying…|Retry details|Measured profile unavailable. Showing legacy rings.|Earth preview only.|Some textures are unavailable.|Transparent background|Save PNG',
    'Lighting angle|Surface image|Loading elevation…|Retry elevation|MOLA elevation|MOLA · km from areoid|Terrain relief|Terrain off|Actual height (1×)|Enhanced relief (4×)|Terrain unavailable|Loading measured elevations…|Center a crater|Center a landmark',
    'Blue-gray means no image|Blue-gray: image gaps or masked areas|Polar image gaps: black patches|Polar image gaps: flat gray patches|Blue-gray: no usable imagery in this mosaic',
    'Explore Charon’s surface|Pluto–Charon barycenter|Barycenter|Charon|3D center separation · constant in this model|Face-on schematic. Distances to scale, dots enlarged. Charon starts at right (0°) on Jan 1 at 00:00 UTC and circles counterclockwise in about 6.387 days.|Circular fit|Available only in 2026 UTC. Choose a date in that year.|Charon angle {deg}°|Explore Europa’s surface|Moon close-ups|{body} close-up|Miranda close-up|Triton close-up|Back to {body}|Europa’s orbit around Jupiter|3D distance from Jupiter’s center|Jupiter-centered XYZ (km). Linear XY projection onto Earth’s J2000 equatorial plane. Sampled path, enlarged markers.|Diameter ≈ 3,100 km · Period ≈ 3.5 days|Position unavailable outside 2020–2035 UTC · Astronomy Engine',
    'Heliocentric J2000 ecliptic| · Interpolated XYZ (AU) {xyz}| · Outside range, position and path unavailable|Heliocentric J2000 ecliptic · sampled ~248-year path|Extrapolated · |Heliocentric J2000 ecliptic · two-body estimate for 2025–27. ',
    'NASA MGS / MOLA · 0.25° grid. Colors show height relative to the Martian areoid. Some cells are interpolated.|Mean diameter ≈ {d} km · Historical color mosaic, not live.|Mean diameter ≈ 2,705 km · Enhanced Voyager 2 colors, not live.|Mean diameter ≈ 1,212 km · New Horizons imagery, not live.| Reset centers Kubrick Mons.|Mean diameter ≈ {d} km · Historical grayscale mosaic, not live.|Moon of Jupiter · Diameter ≈ 3,100 km · Orbit ≈ 3.5 days|This shows the bright photosphere. The 3D texture is illustrative, not a record of sunspots or flares at a particular time.|Jupiter-family comet. Rosetta arrived and Philae landed in 2014.| Pink line shows the sampled 2024–2030 path.|Dwarf planet|Asteroid| · Reset view centers Sputnik Planitia| · Inclination {inc}°',
    'Released 1996-02-01 · ≈40 × 112 km · North up|Captured 2014-03-07 · Released 2014-03-12 · Full frame 1020×1024 px|Released 2017-06-13 · |1200×1200 px color crop|704×704 px coarser overview crop|Captured 2011-12-29 · LAMO ≈19 m/source pixel · 920×920 px crop of right panel|Released 2018-07-16 · 900×900 px crop at original sampling|Released 2018-07-16 · 7500×8673 original, center crop reduced to 2048×2048| · X3.9 flare archive|NASA/SDO · observation and credit',
    'NASA/SDO flare replay · time-lapse|NASA/SDO archive · 2024-05-10|3D photosphere · illustrative|Voyager 2 · 1986|Voyager 2 · 1989|New Horizons · 2015|Loading map…|Map unavailable|Preview · Loading…|Preview only|Day map unavailable|Close-up · independently framed|67P only in 2024–2030 UTC|Linear distance · enlarged markers|Compressed distance · enlarged markers',
    'Brightness shows synthetic aperture radar echoes, not visible light or elevation. The smallest visible objects are about 120 m across.|About 8 km across at 7.9 m per source pixel. Original published orientation. Zoom changes display scale only.|Source: 24.8 cm/pixel. Map grid: 25 cm/pixel. Objects ≈49.6 cm across are resolved. Display scale varies with zoom. The 3D model is unchanged.|Separate archive image. Open the source to compare HAMO (left, ≈63 m/pixel) with LAMO (right, ≈19 m/pixel).|Dawn imaged details from as low as 34 km. Gaps show coarser imagery taken from about 385 km altitude. Zoom and drag to explore.|Historical time-lapse. Switching 304 Å / 171 Å preserves the replay position; the simulation clock does not change the archive.|Earth-facing disk only, not a global map. The simulation clock does not change the archive image.|WebGL is unavailable. You can still open the 2D archive image.|WebGL is unavailable. You can still switch bodies and read their measurements.| Belt dots are illustrative. Ceres and Vesta use orbital elements.|Color encodes elevation without lighting or relief. Height intervals vary along the scale.|Southern mosaic, variable detail. Blue-gray marks gaps including the north and masked map labels. Texture 2048×1024. Fixed lighting, no relief.|This mosaic excludes the north pole. Blue-gray marks gaps and masked near-black pixels. Source grid 600 m/pixel. Detail varies. Texture 4096×2048. Fixed lighting, no relief.|Original mosaic colors. Detail varies by region. Fixed lighting, no terrain relief.|Detail varies by region. Smooth polar patches mark gaps in the mosaic. Fixed lighting, no relief.|Detail varies by region. Black polar patches mark gaps. Fixed lighting, no relief.|USGS grayscale mosaic. Detail varies by region. Flat gray near the poles marks gaps. Fixed lighting, no relief.|New Horizons grayscale mosaic. Detail varies by region. Blue-gray marks missing coverage. Fixed lighting on a sphere without relief.|Dawn 2011–12 clear-filter mosaic on an oblate approximation. Fixed lighting, no relief. Near-black areas may be unlit or lack coverage.|Dawn 2015 clear-filter mosaic on a sphere. Flat dark gray marks missing or unlit areas. Lighting is fixed. No elevation model.|The full day map is unavailable. Showing a lower-resolution Earth preview.|The texture did not load; the model shows the body shape.|Some detail layers could not load. Rotate or zoom to inspect the available view.|Drag to orbit, pinch or use + / − to zoom. Views are framed independently; textures and lighting are illustrative.',
    ' The PNG filename uses simulated UTC.|Charon · New Horizons LORRI/MVIC observations from July 2015|Grayscale basemap released in 2017 · PIA21860 Fig. 1|Blue-gray marks areas with no usable imagery in this mosaic.|Left photomosaic · NASA/JPL Voyager 2 narrow-angle camera, 24 January 1986|Southern mosaic with variable detail. Blue-gray marks gaps or masked map markings.|Voyager 2 narrow-angle camera, 1989. Enhanced color contrast, variable detail.|The north pole is outside the mosaic. Blue-gray marks gaps or masked near-black pixels.|Original mosaic colors, not necessarily natural color.|Grayscale mosaic. Flat gray polar patches mark gaps.|Grayscale mosaic. Black polar patches mark gaps.|Grayscale mosaic. Smooth gray polar patches mark gaps, especially in the south.|The sheet does not identify contributing missions or cameras. Detail varies by region.',
    'Observation panel unavailable offline.|Retry|Cosmic scale|Cosmic scale view unavailable offline.',
  ].join('|'),
};

const zhPack: SolarLocalePack = {
  names: '太阳|水星|金星|地球|火星|木星|土星|天王星|海王星|谷神星|灶神星|冥王星|67P 丘留莫夫－格拉西缅科彗星|木卫二|木卫三|木卫一|木卫四|卡戎|天卫五（米兰达）|海卫一',
  notes: '太阳系的中心恒星。近景展示的是光球表面，不是太阳内部。|最靠近太阳的行星，表面遍布撞击坑。|近景展示厚厚的云层，不是被云层遮住的地表。|蔚蓝的海洋覆盖大部分表面。切换到「地月系统」可看地球和月球的真实距离与比例。|富含氧化铁的尘埃让地表呈现红色。注意极冠与深色地形。|八大行星中最大。条纹和大红斑是云层与风暴，不是固体表面。|近景保留主环的相对尺寸，可以旋转到侧面看它有多薄。|自转轴几乎横躺。甲烷吸收红光，云层呈蓝绿色。|八大行星中最外侧。近景是代表性的云层纹理，不显示实时天气。',
  landmarks: '奥林帕斯山|水手谷|Pwyll\\n明亮射纹|Cilix\\n明亮中心|Occator\\n亮斑|Haulani\\n亮色喷出物|Marcia\\n大型撞击坑|Rheasilvia\\n南极盆地|卡洛里斯盆地',
  ui: [
    '太阳系|太阳、八大行星与小天体 · 同一模拟时钟|按名称筛选天体|清除|小行星带|小行星带|关闭太阳系|轨道总览|行星近景|{body}近景|俯视|重置视角|星空（示意）|专注近景|退出专注',
    '三维视图中断。如未恢复，请关闭并重新打开太阳系。|{body}三维近景|方向键旋转 · + / − 缩放 · Home 重置视角|放大近景|缩小近景',
    '回到现在|跳转到 UTC|UTC 日期|UTC 时间|应用|取消|请输入 1957 至 2100 年内有效的 UTC 日期和时间。|后退一天|前进一天|后退三十天|前进三十天',
    '易读距离|线性距离（AU）|轨道比例|易读轨道：径向距离压缩，行星图标放大。|距离比例：位置间隔以 AU 线性显示；行星标记仍放大。',
    '与地球比较直径|赤道直径等比绘制，比例随天体组合调整。|平均直径（约）|有效直径|赤道直径|距太阳|周期（2015 年）|公转周期',
    '{n} 年|{n} 天|67P 彗星|冥王星 · 矮行星|打开地月系统',
    '卡戎（冥卫一）|{parent} · 显示{moon}近景入口|当前视图中没有匹配的天体。',
    '复制影像来源|影像来源|影像来源已复制|请手动复制下方影像来源。|复制链接（仅限本机）|复制视图链接|仅限本机的视图链接|视图链接|无法为当前视图生成链接。|链接已复制，仅限在本机运行 Orbit Watch 时打开。|视图链接已复制|请手动复制下方链接，仅限在本机运行 Orbit Watch 时打开。|请手动复制下方链接。|无法生成 PNG 图片。|正在重试…|重试加载细节|实测环剖面未加载，正显示旧版环图。|仅显示地球预览。|部分贴图未加载。|透明背景|保存 PNG',
    '光照角度|返回表面影像|加载高程图…|重试高程图|MOLA 高程图|MOLA · 相对水准面 km|地形起伏|关闭地形|实际高程（1×）|增强起伏（4×）|地形未加载|正在加载实测高程…|居中查看撞击坑|定位地标',
    '蓝灰色表示无影像|蓝灰色：影像缺口或遮罩区|极区黑块为影像缺口|极区平滑灰斑为影像缺口|蓝灰色：拼图无可用影像',
    '查看卡戎（冥卫一）近景|冥王星与冥卫一 · 共同质心|质心|冥卫一|三维球心间距（圆轨道近似值固定）|轨道面俯视示意，距离等比例，圆点放大。1 月 1 日 00:00 UTC 冥卫一在右侧，逆时针约 6.387 天一周。|圆轨道拟合|仅适用于 2026 年 UTC。请调整日期。|冥卫一方位 {deg}°|查看木卫二表面|卫星近景|{body}近景|天卫五（米兰达）近景|海卫一近景|返回{body}|木卫二 · 绕木星轨道|距木星中心（三维）|以木星为原点（km）。XY 线性投影到 J2000 地球赤道面。轨迹为采样值，标记已放大。|直径约 3,100 km · 周期约 3.5 天|超出范围，位置不可用。2020–2035 UTC · Astronomy Engine',
    '日心 J2000 黄道| · 插值 XYZ (AU) {xyz}| · 超出范围，位置和轨迹不可用|日心 J2000 黄道 · 约 248 年的采样轨道|超期外推 · |日心 J2000 黄道 · 两体近似，适用于 2025–2027 年。',
    'NASA MGS / MOLA · 0.25° 网格。颜色表示相对火星水准面的高程，部分区域经插值。|平均直径约 {d} km · 历史彩色影像拼图，非实时。|平均直径约 2,705 km · 旅行者 2 号增强色影像，非实时。|平均直径约 1,212 km · 新视野号历史影像，非实时。|重置视角对准库布里克山。|平均直径约 {d} km · 历史灰度影像拼图，非实时。|木星的卫星 · 直径约 3,100 km · 公转周期约 3.5 天|看到的是太阳发光的光球层。三维纹理用于示意，不代表任何一刻的黑子或耀斑。|木星族彗星。2014 年罗塞塔号抵达，菲莱号着陆。|粉线为 2024–2030 年插值轨迹。|矮行星|小行星| · 重置视角可对准斯普特尼克平原| · 倾角 {inc}°',
    '1996-02-01 发布 · 约 40 × 112 公里 · 北朝上|2014-03-07 拍摄 · 2014-03-12 发布 · 完整影像 1020×1024 像素|2017-06-13 发布 · |彩色裁切 1200×1200 像素|较粗略的全景裁切 704×704 像素|2011-12-29 拍摄 · LAMO 原图约 19 米/像素 · 右图裁切 920×920 像素|2018-07-16 发布 · 原图裁切 900×900 像素，未缩采样|2018-07-16 发布 · 7500×8673 原图，中央裁切缩至 2048×2048| · X3.9 耀斑档案|NASA/SDO · 原始观测与出处',
    'NASA/SDO 耀斑回放 · 加速|NASA/SDO 档案 · 2024-05-10|光球三维示意 · 非实时|旅行者 2 号 · 1986|旅行者 2 号 · 1989|新视野号 · 2015|加载影像…|影像不可用|预览 · 加载中…|仅预览 · 高清图不可用|日间贴图不可用|近景 · 单独缩放|67P 仅限 2024–2030 UTC|线性距离 · 天体标记放大|压缩距离 · 天体标记放大',
    '亮度表示合成孔径雷达回波强弱，并非可见光颜色或地形高度。图中最小可辨物体约 120 米。|图幅宽约 8 公里，原图每像素 7.9 米。保留发布时的方向，缩放仅改变显示比例。|原始采样 24.8 厘米/像素，投影网格 25 厘米/像素，约可分辨 49.6 厘米的物体。屏幕比例随缩放变化，三维模型不变。|这是独立档案图。点击来源对比左图（HAMO，约 63 米/像素）和右图（LAMO，约 19 米/像素）。|曙光号拍摄细节时距表面最近约 34 公里。覆盖缺口显示约 385 公里高度拍摄的较粗影像。可缩放、拖动查看。|历史观测加速回放。切换 304 Å / 171 Å 保留进度，档案时间不随模拟日期改变。|这是朝向地球的一面，不是全表面贴图；切换模拟日期不会改变档案影像。|此设备无法开启 WebGL，仍可查看二维档案图。|此设备无法开启 WebGL。仍可切换天体、查看尺寸和轨道数据。|小行星带散点为示意，谷神星与灶神星按轨道根数推算。|高程以颜色表示，无光照或地形起伏。图例各段的高差不同。|南半球影像，清晰度不一。蓝灰色为无数据区（含北半球和原图标注处）。贴图 2048×1024，光影固定，无地形起伏。|拼图未覆盖北极。蓝灰色表示影像缺口或已遮罩的近黑像素。原图采样 600 米/像素，各区清晰度不一。贴图 4096×2048，固定光影，无地形起伏。|保留拼图原色，各区清晰度不一。光影固定，无地形起伏。|各区清晰度不一。极区平滑灰斑为原图缺口。光影固定，无地形起伏。|各区观测清晰度不一，极区黑块为影像缺口。光影固定，无地形起伏。|USGS 灰度影像拼图，清晰度因区域而异。极区平灰色为影像空缺。固定光影，无地形起伏。|新视野号黑白拼图，清晰度因区域而异。蓝灰色表示缺少影像。光影固定，球面无地形起伏。|曙光号 2011–2012 年黑白拼图，投影在近似扁球上。光影固定，无地形起伏。近黑区域可能缺光或缺少观测。|曙光号 2015 年黑白拼图，投影在球面上。深灰平涂区缺少观测或光照。光影固定，无地形起伏。|高清日间贴图未加载，当前显示较低分辨率的地球预览。|贴图未加载，当前显示形状示意。|部分细节图层未加载。可旋转、缩放查看其余内容。|拖动旋转，双指或 + / − 缩放。近景各自取景，纹理与光照不是实时状态。',
    'PNG 文件名中的 UTC 为模拟时间。|卡戎（冥卫一）· 新视野号 New Horizons LORRI/MVIC · 2015 年 7 月观测|2017 年发布的灰度底图 · PIA21860 图 1|蓝灰色表示该拼图无可用影像。|左幅摄影拼图 · NASA/JPL 旅行者 2 号窄角相机，1986 年 1 月 24 日拍摄|南半球影像，清晰度不一。蓝灰色表示影像缺口或已遮罩的地图标注。|旅行者 2 号窄角相机，1989 年拍摄。色彩对比度经增强，清晰度不一。|拼图未覆盖北极。蓝灰色表示影像缺口或已遮罩的近黑像素。|保留原图配色，不保证为自然色。|灰度拼图，极区平滑灰斑为影像缺口。|灰度拼图，极区黑块为影像缺口。|灰度拼图，极区平滑灰斑为影像缺口，南极区尤为明显。|图幅未注明供图任务或相机。各区清晰度不一。',
    '离线状态下无法加载观测面板。|重试|宇宙尺度|离线状态下无法加载宇宙尺度视图。',
  ].join('|'),
};

const TABLES: Partial<Record<Lang, SolarLocalePack>> = { en: enPack, zh: zhPack };
const IN_FLIGHT = new Map<Lang, Promise<boolean>>();
const RETRY_GATES = new Map<Lang, ReturnType<typeof createRetryGate>>();

const DEFAULT_LOADERS: Record<ExtraLang, () => Promise<{ default: SolarLocalePack }>> = {
  ja: createLazyLoader(() => import('./solar-view-locales/ja')),
  ko: createLazyLoader(() => import('./solar-view-locales/ko')),
  ru: createLazyLoader(() => import('./solar-view-locales/ru')),
  es: createLazyLoader(() => import('./solar-view-locales/es')),
  pt: createLazyLoader(() => import('./solar-view-locales/pt')),
  fr: createLazyLoader(() => import('./solar-view-locales/fr')),
};

function getGate(lang: Lang) {
  let gate = RETRY_GATES.get(lang);
  if (!gate) {
    gate = createRetryGate();
    RETRY_GATES.set(lang, gate);
  }
  return gate;
}

export function isSolarLanguageLoaded(lang: Lang): boolean {
  return Boolean(TABLES[lang]);
}

export function solarLanguageFailed(lang: Lang): boolean {
  return RETRY_GATES.get(lang)?.failed ?? false;
}

/**
 * Lazily load a non-core solar-view locale pack (ja/ko/ru/es/pt/fr).
 * Built-in en/zh resolve immediately with no network request.
 * Concurrent calls deduplicate; failures trip a retry gate so background refreshes
 * never loop, while explicit user switches pass `retry: true` to recover cleanly.
 */
export function ensureSolarLanguage(
  lang: Lang,
  options?: { retry?: boolean; loader?: () => Promise<{ default: SolarLocalePack }> },
): Promise<boolean> {
  if (TABLES[lang]) return Promise.resolve(true);
  const pending = IN_FLIGHT.get(lang);
  if (pending) return pending;
  const loader = options?.loader ?? DEFAULT_LOADERS[lang as ExtraLang];
  if (!loader) return Promise.resolve(false);
  const gate = getGate(lang);
  if (gate.skip(options?.retry)) return Promise.resolve(false);
  const promise = loader()
    .then((mod) => {
      TABLES[lang] = mod.default;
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

export function fillSolarTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? `{${key}}`));
}

export function solarViewLabels(lang: string) {
  const loaded = Object.prototype.hasOwnProperty.call(TABLES, lang) && TABLES[lang as Lang];
  const key = (loaded ? lang : 'en') as Lang;
  const pack = TABLES[key] ?? enPack;
  const namesArr = pack.names.split('|');
  const notesArr = pack.notes.split('|');
  const lmArr = pack.landmarks.split('|');
  const uiArr = pack.ui.split('|');

  const names = Object.fromEntries(SOLAR_NAME_KEYS.map((k, i) => [k, namesArr[i] ?? ''])) as Record<SolarNameKey, string>;
  const notes = Object.fromEntries(SOLAR_PLANET_KEYS.map((k, i) => [k, notesArr[i] ?? ''])) as Record<SolarPlanetKey, string>;
  const landmarks = Object.fromEntries(SOLAR_LANDMARK_KEYS.map((k, i) => [k, (lmArr[i] ?? '').replace(/\\n/g, '\n')])) as Record<SolarLandmarkKey, string>;
  const ui = Object.fromEntries(SOLAR_UI_KEYS.map((k, i) => [k, uiArr[i] ?? ''])) as Record<SolarUiKey, string>;

  return { lang: key, intl: SOLAR_INTL[key], names, notes, landmarks, ui };
}

export function solarLocaleFallbackNotice(lang: string): { text: string; retry: string } {
  const code = (lang || 'en').toUpperCase();
  return {
    text: `Language pack unavailable offline (${code}) — showing English.`,
    retry: 'Retry',
  };
}

export const SOLAR_TABLE_SIZES = {
  names: SOLAR_NAME_KEYS.length,
  notes: SOLAR_PLANET_KEYS.length,
  landmarks: SOLAR_LANDMARK_KEYS.length,
  ui: SOLAR_UI_KEYS.length,
} as const;
