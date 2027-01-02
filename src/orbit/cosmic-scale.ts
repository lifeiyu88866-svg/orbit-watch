import type { Lang } from '../i18n';

/** Astronomical unit conversions (IAU 2012 / exact SI definition). */
export const LY_IN_AU = 63_241.077084;
export const PC_IN_LY = 3.261563777;
export const OBSERVABLE_UNIVERSE_GLY = 46.5;

/** Slider domain (0..100) maps logarithmically from 1 AU to 46.5 Gly. */
export const COSMIC_MIN_AU = 1;
export const COSMIC_MAX_AU = OBSERVABLE_UNIVERSE_GLY * 1e9 * LY_IN_AU;
const LOG_MIN = Math.log10(COSMIC_MIN_AU);
const LOG_MAX = Math.log10(COSMIC_MAX_AU);

export type CosmicStopId =
  | 'pluto'
  | 'heliopause'
  | 'oort'
  | 'proxima'
  | 'galactic-center'
  | 'milky-way'
  | 'andromeda'
  | 'observable-universe';

export interface CosmicStop {
  readonly id: CosmicStopId;
  /** Representative heliocentric/comoving radial distance in AU. */
  readonly radiusAU: number;
  readonly color: string;
  /** Future PR #101/#102 extension tier: 'solar-outer' | 'interstellar' | 'galactic' | 'extragalactic' | 'cosmic'. */
  readonly tier: 'solar-outer' | 'interstellar' | 'galactic' | 'extragalactic' | 'cosmic';
}

export const COSMIC_STOPS: readonly CosmicStop[] = [
  { id: 'pluto', radiusAU: 49, color: '#e8ad9f', tier: 'solar-outer' },
  { id: 'heliopause', radiusAU: 120, color: '#6aefff', tier: 'solar-outer' },
  { id: 'oort', radiusAU: 100_000, color: '#8ab8ff', tier: 'interstellar' },
  { id: 'proxima', radiusAU: 4.2465 * LY_IN_AU, color: '#ffd98e', tier: 'interstellar' },
  { id: 'galactic-center', radiusAU: 26_670 * LY_IN_AU, color: '#ffbf76', tier: 'galactic' },
  { id: 'milky-way', radiusAU: 100_000 * LY_IN_AU, color: '#c4b5fd', tier: 'galactic' },
  { id: 'andromeda', radiusAU: 2_537_000 * LY_IN_AU, color: '#99f6e4', tier: 'extragalactic' },
  { id: 'observable-universe', radiusAU: COSMIC_MAX_AU, color: '#f9a8d4', tier: 'cosmic' },
] as const;

/** Maps a radial distance in AU onto a normalized logarithmic position in [0, 100]. */
export function cosmicSliderForAU(au: number): number {
  const safe = Math.max(COSMIC_MIN_AU, Math.min(COSMIC_MAX_AU, Number.isFinite(au) ? au : COSMIC_MIN_AU));
  return ((Math.log10(safe) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * 100;
}

/** Inverse mapping from logarithmic slider position [0, 100] back to AU. */
export function cosmicAUForSlider(slider: number): number {
  const t = Math.max(0, Math.min(100, Number.isFinite(slider) ? slider : 0)) / 100;
  return 10 ** (LOG_MIN + t * (LOG_MAX - LOG_MIN));
}

/**
 * Future-ready scene coordinate helper for PR #101/#102 3D deep-space layers.
 * Preserves existing solar-view 1–49 AU exact orbital math by living in a separate scale domain.
 */
export function cosmicLogRadius(au: number, maxSceneRadius = 100): number {
  if (!Number.isFinite(maxSceneRadius) || maxSceneRadius <= 0) return 0;
  return 1 + (cosmicSliderForAU(au) / 100) * (maxSceneRadius - 1);
}

/** Recommended Three.js camera.far for a given cosmic shell radius in normalized scene units. */
export function suggestedCosmicCameraFar(sceneRadius: number): number {
  return Math.max(420, Math.ceil(sceneRadius * 4.5));
}

const COSMIC_INTL_LOCALES: Record<Lang, string> = {
  en: 'en', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR',
  ru: 'ru-RU', es: 'es-ES', pt: 'pt-PT', fr: 'fr-FR',
};
const COSMIC_GLY_DIVISOR: Partial<Record<Lang, number>> = { zh: 1e8 };

// Packed fields:
// 0:button|1:title|2:subtitle|3:sliderLabel|4:auUnit|5:lyUnit|6:klyUnit|7:MlyUnit|8:GlyUnit
// 9:pcUnit|10:kpcUnit|11:MpcUnit|12:GpcUnit|13:farHint|14:scaleNote|15:closeSolarNote
const COSMIC_UI: Record<Lang, string> = {
  en: 'Cosmic scale|Cosmic scale ladder|Logarithmic radial map from the Solar System edge (49 AU) to the observable universe (46.5 Gly).|Scale radius (log10)|AU|ly|kly|Mly|Gly|pc|kpc|Mpc|Gpc|Suggested scene far clip|Distances above 49 AU use logarithmic comoving radii; exact 1–49 AU planetary orbits stay unchanged in Orbit overview.|Current Solar Atlas 3D orbit limit: ~49 AU (Pluto aphelion).',
  zh: '宇宙尺度|宇宙尺度阶梯|从太阳系外缘（49 AU）到可观测宇宙边界（465 亿光年）的对数径向阶梯示意。|尺度半径（log10）|AU|光年|千光年|百万光年|亿光年|秒差距|千秒差距|百万秒差距|十亿秒差距|建议场景远裁面|超过 49 AU 的尺度采用对数共动半径映射；原有 1–49 AU 行星精确轨道在「轨道总览」中保持不变。|当前太阳系 3D 轨道上限：约 49 AU（冥王星远日点）。',
  ja: '宇宙スケール|宇宙スケール階段|太陽系外縁（49 AU）から観測可能な宇宙（46.5 Gly）までの対数半径マップ。|スケール半径（log10）|AU|光年|千光年|百万光年|十億光年|パーセク|キロパーセク|メガパーセク|ギガパーセク|推奨シーン far クリップ|49 AU を超える距離は対数共動半径で表示します。1–49 AU の精密惑星軌道は軌道概要で変更されません。|現在の太陽系 3D 軌道上限：約 49 AU（冥王星遠日点）。',
  ko: '우주 척도|우주 척도 단계|태양계 외곽(49 AU)에서 관측 가능한 우주(46.5 Gly)까지의 로그 반경 지도.|척도 반경(log10)|AU|광년|천광년|백만광년|십억광년|파섹|킬로파섹|메가파섹|기가파섹|권장 씬 far 클립|49 AU 초과 거리는 로그 공변 반경으로 표시하며, 1–49 AU 정밀 행성 궤도는 궤도 개요에서 그대로 유지됩니다.|현재 태양계 3D 궤도 한계: 약 49 AU(명왕성 원일점).',
  ru: 'Масштаб Вселенной|Лестница космических масштабов|Логарифмическая шкала от края Солнечной системы (49 а.е.) до наблюдаемой Вселенной (46,5 млрд св. лет).|Радиус шкалы (log10)|а.е.|св. лет|тыс. св. лет|млн св. лет|млрд св. лет|пк|кпк|Мпк|Гпк|Рекомендуемая дальняя плоскость|Расстояния свыше 49 а.е. показаны в логарифмическом сопутствующем масштабе; точные орбиты 1–49 а.е. не меняются.|Текущий предел 3D-орбит: ~49 а.е. (афелий Плутона).',
  es: 'Escala cósmica|Escalera de escalas cósmicas|Mapa radial logarítmico desde el borde del Sistema Solar (49 UA) hasta el universo observable (46,5 Gal).|Radio de escala (log10)|UA|al|kal|Mal|Gal|pc|kpc|Mpc|Gpc|Plano lejano sugerido|Las distancias mayores a 49 UA usan radio comóvil logarítmico; las órbitas exactas 1–49 UA no cambian.|Límite actual de órbitas 3D: ~49 UA (afelio de Plutón).',
  pt: 'Escala cósmica|Escada de escalas cósmicas|Mapa radial logarítmico da borda do Sistema Solar (49 UA) até o universo observável (46,5 Gal).|Raio de escala (log10)|UA|al|kal|Mal|Gal|pc|kpc|Mpc|Gpc|Plano distante sugerido|Distâncias acima de 49 UA usam raio comóvel logarítmico; as órbitas exatas de 1–49 UA permanecem inalteradas.|Limite atual das órbitas 3D: ~49 UA (afélio de Plutão).',
  fr: 'Échelle cosmique|Échelle des distances cosmiques|Carte radiale logarithmique du bord du Système solaire (49 ua) à l’univers observable (46,5 Gal).|Rayon d’échelle (log10)|ua|al|kal|Mal|Gal|pc|kpc|Mpc|Gpc|Plan lointain suggéré|Au-delà de 49 ua, les rayons suivent une échelle logarithmique comobile ; les orbites exactes 1–49 ua restent inchangées.|Limite actuelle des orbites 3D : ~49 ua (aphélie de Pluton).',
};

// Stop names and concise descriptions (8 stops × 2 fields = 16 slots per locale).
const COSMIC_STOP_COPY: Record<Lang, string> = {
  en: 'Pluto aphelion|Outer edge of the current 3D Solar Atlas orbital view (~49 AU).|Heliopause|Interstellar boundary crossed by Voyager 1 (~120 AU).|Oort Cloud|Outer spherical reservoir of icy comets (~100,000 AU / 1.58 ly).|Proxima Centauri|Closest known star to the Sun (~4.25 ly).|Galactic Center (Sgr A*)|Supermassive black hole center of the Milky Way (~26.7 kly).|Milky Way disk|Approximate visible stellar disk diameter (~100 kly).|Andromeda (M31)|Nearest major spiral galaxy in the Local Group (~2.54 Mly).|Observable universe|Comoving radius to the cosmic horizon (~46.5 Gly).',
  zh: '冥王星远日点|当前太阳系 3D 轨道视图的外缘（约 49 AU）。|日球层顶|旅行者 1 号跨越的太阳风与星际介质边界（约 120 AU）。|奥尔特云外缘|环绕太阳系的球状冰质彗星云团（约 100,000 AU / 1.58 光年）。|比邻星|距离太阳最近的恒星（约 4.25 光年）。|银心（人马座 A*）|银河系中心超大质量黑洞所在位置（约 26.7 千光年）。|银河系盘面|银河系主要恒星盘面直径（约 100 千光年）。|仙女座星系（M31）|本星系群中最近的大型漩涡星系（约 2.54 百万光年）。|可观测宇宙|到宇宙粒子视界的共动半径（约 465 亿光年）。',
  ja: '冥王星遠日点|現在の 3D 太陽系軌道表示の外縁（約 49 AU）。|ヘリオポーズ|ボイジャー 1 号が越えた太陽圏と星間空間の境界（約 120 AU）。|オールトの雲外縁|太陽系を取り囲む球状の氷天体群（約 100,000 AU / 1.58 光年）。|プロキシマ・ケンタウリ|太陽に最も近い恒星（約 4.25 光年）。|銀河中心（いて座 A*）|天の川銀河中心の超大質量ブラックホール（約 26.7 千光年）。|天の川銀河円盤|主な恒星円盤の直径（約 100 千光年）。|アンドロメダ銀河（M31）|局部銀河群で最も近い大型渦巻銀河（約 2.54 百万光年）。|観測可能な宇宙|宇宙地平線までの共動半径（約 46.5 十億光年）。',
  ko: '명왕성 원일점|현재 3D 태양계 궤도 화면의 외곽 한계(약 49 AU).|헬리오포즈|보이저 1호가 통과한 태양권과 성간 공간의 경계(약 120 AU).|오르트 구름 외곽|태양계를 감싸는 구형 얼음 혜성 구름(약 100,000 AU / 1.58 광년).|프록시마 센타우리|태양에서 가장 가까운 항성(약 4.25 광년).|은하 중심(궁수자리 A*)|우리은하 중심의 초대질량 블랙홀(약 26.7 천광년).|우리은하 원반|주요 별 원반의 지름(약 100 천광년).|안드로메다 은하(M31)|국부 은하군에서 가장 가까운 대형 나선 은하(약 2.54 백만광년).|관측 가능한 우주|우주 지평선까지의 공변 반경(약 46.5 십억광년).',
  ru: 'Афелий Плутона|Внешний край текущей 3D-схемы орбит Солнечной системы (~49 а.е.).|Гелиопауза|Граница межзвёздной среды, пересечённая «Вояджером-1» (~120 а.е.).|Облако Оорта|Сферический резервуар ледяных комет (~100 000 а.е. / 1,58 св. года).|Проксима Центавра|Ближайшая к Солнцу звезда (~4,25 св. года).|Центр Галактики (Sgr A*)|Сверхмассивная чёрная дыра в центре Млечного Пути (~26,7 тыс. св. лет).|Диск Млечного Пути|Диаметр видимого звёздного диска (~100 тыс. св. лет).|Андромеда (M31)|Ближайшая крупная спиральная галактика (~2,54 млн св. лет).|Наблюдаемая Вселенная|Сопутствующий радиус до горизонта (~46,5 млрд св. лет).',
  es: 'Afelio de Plutón|Borde exterior de la vista orbital 3D actual (~49 UA).|Heliopausa|Frontera interestelar cruzada por Voyager 1 (~120 UA).|Nube de Oort|Envoltura esférica exterior de cometas helados (~100 000 UA / 1,58 al).|Próxima Centauri|La estrella más cercana al Sol (~4,25 al).|Centro galáctico (Sgr A*)|Agujero negro supermasivo en el centro de la Vía Láctea (~26,7 kal).|Disco galáctico|Diámetro aproximado de la Vía Láctea (~100 kal).|Andrómeda (M31)|Galaxia espiral mayor más cercana del Grupo Local (~2,54 Mal).|Universo observable|Radio comóvil hasta el horizonte cósmico (~46,5 Gal).',
  pt: 'Afélio de Plutão|Borda externa da visão orbital 3D atual (~49 UA).|Heliopausa|Fronteira interestelar cruzada pela Voyager 1 (~120 UA).|Nuvem de Oort|Reservatório esférico externo de cometas gelados (~100 000 UA / 1,58 al).|Próxima Centauri|Estrela mais próxima do Sol (~4,25 al).|Centro galáctico (Sgr A*)|Buraco negro supermassivo no centro da Via Láctea (~26,7 kal).|Disco da Via Láctea|Diâmetro aproximado do disco estelar (~100 kal).|Andrômeda (M31)|Galáxia espiral grande mais próxima do Grupo Local (~2,54 Mal).|Universo observável|Raio comóvel até o horizonte cósmico (~46,5 Gal).',
  fr: 'Aphélie de Pluton|Bord externe de la vue orbitale 3D actuelle (~49 ua).|Héliopause|Frontière interstellaire franchie par Voyager 1 (~120 ua).|Nuage d’Oort|Réservoir sphérique externe de comètes glacées (~100 000 ua / 1,58 al).|Proxima Centauri|Étoile la plus proche du Soleil (~4,25 al).|Centre galactique (Sgr A*)|Trou noir supermassif au centre de la Voie lactée (~26,7 kal).|Disque de la Voie lactée|Diamètre approximatif du disque stellaire (~100 kal).|Andromède (M31)|Plus proche grande galaxie spirale du Groupe local (~2,54 Mal).|Univers observable|Rayon comobile jusqu’à l’horizon cosmique (~46,5 Gal).',
};

export interface CosmicLabels {
  locale: string;
  button: string;
  title: string;
  subtitle: string;
  sliderLabel: string;
  units: { au: string; ly: string; kly: string; mly: string; gly: string; pc: string; kpc: string; mpc: string; gpc: string };
  farHint: string;
  scaleNote: string;
  solarLimit: string;
  stops: Record<CosmicStopId, { name: string; desc: string }>;
}

export function cosmicLabels(lang: string): CosmicLabels {
  const key = (lang in COSMIC_UI ? lang : 'en') as Lang;
  const p = COSMIC_UI[key].split('|');
  const s = COSMIC_STOP_COPY[key].split('|');
  const stops = {} as Record<CosmicStopId, { name: string; desc: string }>;
  COSMIC_STOPS.forEach((stop, i) => {
    stops[stop.id] = { name: s[i * 2], desc: s[i * 2 + 1] };
  });
  return {
    locale: COSMIC_INTL_LOCALES[key],
    button: p[0],
    title: p[1],
    subtitle: p[2],
    sliderLabel: p[3],
    units: {
      au: p[4], ly: p[5], kly: p[6], mly: p[7], gly: p[8],
      pc: p[9], kpc: p[10], mpc: p[11], gpc: p[12],
    },
    farHint: p[13],
    scaleNote: p[14],
    solarLimit: p[15],
    stops,
  };
}

/** Formats any distance in AU into the best cosmic unit (`AU`, `ly`, `kly`, `Mly`, `Gly`) plus parsec equivalent. */
export function formatCosmicDistance(au: number, lang: string): { primary: string; parsec: string } {
  const labels = cosmicLabels(lang);
  const safe = Math.max(0, Number.isFinite(au) ? au : 0);
  const fmt = (val: number, maxFrac = 2) =>
    new Intl.NumberFormat(labels.locale, { maximumFractionDigits: maxFrac }).format(val);
  const ly = safe / LY_IN_AU;
  const pc = ly / PC_IN_LY;

  let primary: string;
  if (safe < LY_IN_AU * 0.9) primary = `${fmt(safe, safe < 100 ? 1 : 0)} ${labels.units.au}`;
  else if (ly < 1_000) primary = `${fmt(ly, ly < 10 ? 2 : 1)} ${labels.units.ly}`;
  else if (ly < 1_000_000) primary = `${fmt(ly / 1_000, 1)} ${labels.units.kly}`;
  else if (ly < 1_000_000_000) primary = `${fmt(ly / 1_000_000, 2)} ${labels.units.mly}`;
  else {
    const key = (lang in COSMIC_UI ? lang : 'en') as Lang;
    const div = COSMIC_GLY_DIVISOR[key] ?? 1e9;
    primary = `${fmt(ly / div, div === 1e8 ? 0 : 1)} ${labels.units.gly}`;
  }

  let parsec: string;
  if (pc < 1) parsec = `${fmt(pc, pc < 0.01 ? 4 : 3)} ${labels.units.pc}`;
  else if (pc < 1_000) parsec = `${fmt(pc, 2)} ${labels.units.pc}`;
  else if (pc < 1_000_000) parsec = `${fmt(pc / 1_000, 2)} ${labels.units.kpc}`;
  else if (pc < 1_000_000_000) parsec = `${fmt(pc / 1_000_000, 2)} ${labels.units.mpc}`;
  else parsec = `${fmt(pc / 1_000_000_000, 1)} ${labels.units.gpc}`;

  return { primary, parsec };
}

/** Phase 2 (PR #101) outer Solar System 3D extension metadata (logarithmic domain, 1–100,000 AU). */
/** Phase 2 (PR #101) outer Solar System 3D extension metadata (1–100,000 AU, log & true 1:1 AU). */
export type OuterSolarTargetId = 'jwst' | 'kuiper' | 'newhorizons' | 'heliopause' | 'voyager2' | 'voyager1' | 'oort';
export type OuterSolarScaleMode = 'log' | 'true';

export const COSMIC_EPOCH_ISO = '2027-01-02T00:00:00Z';
export const OUTER_SOLAR_MAX_AU = 100_000;

export const OUTER_SOLAR_BANDS = {
  kuiper: { innerAU: 30, outerAU: 50, color: '#9ad4f5' },
  heliopause: { radiusAU: 120, color: '#6aefff' },
  oort: { innerAU: 2_000, outerAU: 100_000, color: '#8ab8ff' },
} as const;

export interface EclipticVecAU {
  /** Heliocentric J2000/ICRF ecliptic X/Y/Z in AU. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Earth (JPL Horizons ID 399) at 2027-01-02 00:00:00 UTC, heliocentric J2000/ICRF ecliptic. */
export const EARTH_REF_J2000: EclipticVecAU & { readonly radiusAU: number; readonly lonDeg: number; readonly latDeg: number } = {
  x: -0.187031,
  y: 0.965386,
  z: -0.000057,
  radiusAU: 0.9833,
  lonDeg: 100.964,
  latDeg: -0.003,
};

export interface DeepSpaceProbe {
  readonly id: 'jwst' | 'newhorizons' | 'voyager2' | 'voyager1';
  readonly horizonsId: string;
  readonly radiusAU: number;
  /** Exact JPL Horizons J2000/ICRF heliocentric ecliptic vector at COSMIC_EPOCH_ISO (AU). */
  readonly vecAU: EclipticVecAU;
  readonly lonDeg: number;
  readonly latDeg: number;
  readonly color: string;
  /** Model ID in the 3D gallery when a matching NASA GLB exists. */
  readonly modelId?: 'jwst' | 'voyager1';
}

export const DEEP_SPACE_PROBES: readonly DeepSpaceProbe[] = [
  {
    id: 'jwst',
    horizonsId: '-170',
    radiusAU: 0.9939,
    vecAU: { x: -0.185822, y: 0.976374, z: -0.002037 },
    lonDeg: 100.776,
    latDeg: -0.117,
    color: '#f5cb5c',
    modelId: 'jwst',
  },
  {
    id: 'newhorizons',
    horizonsId: '-98',
    radiusAU: 66.4394,
    vecAU: { x: 21.132187, y: -62.946438, z: 2.31691 },
    lonDeg: 288.558,
    latDeg: 1.998,
    color: '#7dd3fc',
  },
  {
    id: 'voyager2',
    horizonsId: '-32',
    radiusAU: 144.8937,
    vecAU: { x: 40.116047, y: -105.966028, z: -90.311122 },
    lonDeg: 290.735,
    latDeg: -38.557,
    color: '#f9a8d4',
    modelId: 'voyager1',
  },
  {
    id: 'voyager1',
    horizonsId: '-31',
    radiusAU: 172.8238,
    vecAU: { x: -32.274175, y: -137.555692, z: 99.523302 },
    lonDeg: 256.796,
    latDeg: 35.16,
    color: '#ffd98e',
    modelId: 'voyager1',
  },
] as const;

/** Converts right-handed J2000 ecliptic (X, Y, Z) to Three.js Y-up coordinates (X, Z, -Y). */
export function j2000EclipticToSceneVec(vec: EclipticVecAU): { x: number; y: number; z: number } {
  return { x: vec.x, y: vec.z, z: -vec.y };
}

const LOG_OUTER_MAX = Math.log10(OUTER_SOLAR_MAX_AU);

/** Maps [1, 100,000 AU] logarithmically to 3D outer-solar scene units [1.5, 48]. */
export function outerSolarSceneRadius(au: number, maxRadius = 48): number {
  const safe = Math.max(1, Math.min(OUTER_SOLAR_MAX_AU, Number.isFinite(au) ? au : 1));
  return 1.5 + (Math.log10(safe) / LOG_OUTER_MAX) * (maxRadius - 1.5);
}

/** Converts a heliocentric J2000 ecliptic vector (AU) to 3D scene coords in either log or true 1:1 AU scale. */
export function outerSolarScenePosition(
  vec: EclipticVecAU,
  mode: OuterSolarScaleMode,
  maxLogRadius = 48,
): { x: number; y: number; z: number } {
  const s = j2000EclipticToSceneVec(vec);
  if (mode === 'true') return s;
  const r = Math.hypot(s.x, s.y, s.z);
  if (r <= 0) return { x: 0, y: 0, z: 0 };
  const scaled = outerSolarSceneRadius(r, maxLogRadius) / r;
  return { x: s.x * scaled, y: s.y * scaled, z: s.z * scaled };
}

// Packed fields:
// 0:sectionTitle|1:kuiper|2:heliopause|3:oort|4:jwst|5:voyager1|6:inspectModel|7:dragHint|8:noWebgl
// 9:kuiperDesc|10:heliopauseDesc|11:oortDesc|12:jwstDesc|13:voyager1Desc
// 14:scaleLog|15:scaleTrue|16:scaleTrueHint|17:earthRef|18:epochLabel
// 19:newhorizons|20:voyager2|21:newhorizonsDesc|22:voyager2Desc
const OUTER_SOLAR_UI: Record<Lang, string> = {
  en: 'Outer Solar System 3D|Kuiper Belt|Heliopause|Oort Cloud|JWST (L2)|Voyager 1|Open 3D model|Drag to orbit · Scroll/pinch to zoom|3D WebGL view unavailable — use the radial scale map below.|Icy debris ring beyond Neptune (30–50 AU).|Boundary where solar wind meets interstellar plasma (~120 AU).|Spherical icy comet reservoir surrounding the Sun (2,000–100,000 AU).|James Webb Space Telescope at Sun–Earth L2 (~0.994 AU heliocentric, ~0.011 AU past Earth).|Interstellar probe past the heliopause (172.8 AU, JPL Horizons J2000/ICRF, Ophiuchus direction).|Log overview|True 1:1 (AU)|1 scene unit = 1 AU · real proportions; select a node to fly in.|Earth|JPL Horizons J2000/ICRF · 2027-01-02 UTC|New Horizons|Voyager 2|Kuiper Belt explorer past Pluto & Arrokoth (66.4 AU, JPL Horizons J2000/ICRF, Sagittarius direction).|Interstellar twin probe south of the ecliptic (144.9 AU, JPL Horizons J2000/ICRF, Pavo direction).',
  zh: '外太阳系 3D 延伸|柯伊伯带|日球层顶|奥尔特云|JWST（L2）|旅行者 1 号|查看 3D 模型|拖动旋转 · 滚轮/双指缩放|此设备不支持 3D WebGL，下方仍可使用对数尺度图。|海王星外侧的冰质碎屑环带（30–50 AU）。|太阳风与星际介质交界的半透明气泡边界（约 120 AU）。|包裹太阳系的球壳状冰质彗星云团（2,000–100,000 AU）。|詹姆斯·韦布空间望远镜，位于日地 L2 点附近（日心距约 0.994 AU，地球外侧约 0.011 AU）。|已越过日球层顶的星际探测器（172.8 AU，JPL Horizons J2000/ICRF，蛇夫座方向）。|对数总览|真实 1:1（AU）|1 场景单位 = 1 AU · 现实等比例，点击节点飞近观察。|地球|JPL Horizons J2000/ICRF · 2027-01-02 UTC|新视野号|旅行者 2 号|已飞掠冥王星与天涯海角的柯伊伯带探测器（66.4 AU，JPL Horizons J2000/ICRF，人马座方向）。|南黄纬方向跨越日球层顶的星际姐妹探测器（144.9 AU，JPL Horizons J2000/ICRF，孔雀座方向）。',
  ja: '外太陽系 3D 拡張|エッジワース・カイパーベルト|ヘリオポーズ|オールトの雲|JWST（L2）|ボイジャー 1 号|3D モデルを見る|ドラッグで回転 · ホイール/ピンチで拡大縮小|WebGL 3D 表示は利用できません。下の対数マップをご利用ください。|海王星の外側に広がる氷小天体の環（30–50 AU）。|太陽風と星間物質が接する境界殻（約 120 AU）。|太陽系を球殻状に包む氷の彗星群（2,000–100,000 AU）。|太陽-地球 L2 付近のジェイムズ・ウェッブ宇宙望遠鏡（日心距離約 0.994 AU、地球の外側約 0.011 AU）。|ヘリオポーズを越えた星間探査機（172.8 AU、JPL Horizons J2000/ICRF、へびつかい座方向）。|対数俯瞰|実寸 1:1（AU）|1 単位 = 1 AU · 実比例。項目を選ぶと接近します。|地球|JPL Horizons J2000/ICRF · 2027-01-02 UTC|ニュー・ホライズンズ|ボイジャー 2 号|冥王星とアロコスを通過したカイパーベルト探査機（66.4 AU、JPL Horizons J2000/ICRF、いて座方向）。|黄道面南方を進む星間姉妹探査機（144.9 AU、JPL Horizons J2000/ICRF、くじゃく座方向）。',
  ko: '외태양계 3D 확장|카이퍼 대|헬리오포즈|오르트 구름|JWST(L2)|보이저 1호|3D 모델 열기|드래그로 회전 · 스크롤/핀치로 확대/축소|WebGL 3D 보기를 사용할 수 없습니다. 아래 로그 지도를 이용하세요.|해왕성 너머 얼음 천체 고리(30–50 AU).|태양풍과 성간 매질이 만나는 경계 껍질(약 120 AU).|태양계를 구형으로 감싼 얼음 혜성 구름(2,000–100,000 AU).|태양-지구 L2 부근 제임스 웹 우주망원경(태양거리 약 0.994 AU, 지구 바깥 약 0.011 AU).|헬리오포즈를 통과한 성간 탐사선(172.8 AU, JPL Horizons J2000/ICRF, 뱀주인자리 방향).|로그 전체|실제 1:1 (AU)|1 단위 = 1 AU · 실제 비율. 노드를 눌러 이동하세요.|지구|JPL Horizons J2000/ICRF · 2027-01-02 UTC|뉴 허라이즌스|보이저 2호|명왕성과 아로코스를 지난 카이퍼 대 탐사선(66.4 AU, JPL Horizons J2000/ICRF, 궁수자리 방향).|황도면 남쪽으로 향하는 성간 자매 탐사선(144.9 AU, JPL Horizons J2000/ICRF, 공작자리 방향).',
  ru: 'Внешняя Солнечная система 3D|Пояс Койпера|Гелиопауза|Облако Оорта|JWST (L2)|Вояджер-1|Открыть 3D-модель|Перетаскивайте для вращения · Колесо/щипок для масштаба|3D-вид WebGL недоступен — используйте радиальную шкалу ниже.|Ледяное кольцо за орбитой Нептуна (30–50 а.е.).|Граница встречи солнечного ветра и межзвёздной среды (~120 а.е.).|Сферическое облако ледяных комет (2 000–100 000 а.е.).|Телескоп Джеймс Уэбб у L2 Солнце–Земля (~0,994 а.е. от Солнца, ~0,011 а.е. за Землёй).|Межзвёздный зонд за гелиопаузой (172,8 а.е., JPL Horizons J2000/ICRF, созвездие Змееносца).|Лог. обзор|1:1 (а.е.)|1 ед. сцены = 1 а.е. · реальные пропорции; выберите объект.|Земля|JPL Horizons J2000/ICRF · 2027-01-02 UTC|Новые горизонты|Вояджер-2|Исследователь пояса Койпера за Плутоном (66,4 а.е., JPL Horizons J2000/ICRF, Стрелец).|Межзвёздный зонд южнее эклиптики (144,9 а.е., JPL Horizons J2000/ICRF, Павлин).',
  es: 'Sistema solar exterior 3D|Cinturón de Kuiper|Heliopausa|Nube de Oort|JWST (L2)|Voyager 1|Abrir modelo 3D|Arrastra para girar · Rueda/pellizco para acercar|Vista 3D WebGL no disponible; usa el mapa radial de abajo.|Anillo helado más allá de Neptuno (30–50 UA).|Frontera donde el viento solar encuentra el medio interestelar (~120 UA).|Envoltura esférica de cometas helados (2.000–100.000 UA).|Telescopio James Webb en L2 Sol–Tierra (~0,994 UA del Sol, ~0,011 UA más allá de la Tierra).|Sonda interestelar más allá de la heliopausa (172,8 UA, JPL Horizons J2000/ICRF, Ofiuco).|Vista log|Escala 1:1 (UA)|1 unidad = 1 UA · proporciones reales; elige un punto.|Tierra|JPL Horizons J2000/ICRF · 2027-01-02 UTC|New Horizons|Voyager 2|Explorador del cinturón de Kuiper tras Plutón (66,4 UA, JPL Horizons J2000/ICRF, Sagitario).|Sonda gemela interestelar al sur de la eclíptica (144,9 UA, JPL Horizons J2000/ICRF, Pavo).',
  pt: 'Sistema solar externo 3D|Cinturão de Kuiper|Heliopausa|Nuvem de Oort|JWST (L2)|Voyager 1|Abrir modelo 3D|Arraste para girar · Role/pinça para aproximar|Visualização 3D WebGL indisponível; use o mapa radial abaixo.|Anel gelado além de Netuno (30–50 UA).|Fronteira entre o vento solar e o meio interestelar (~120 UA).|Envoltório esférico de cometas gelados (2.000–100.000 UA).|Telescópio James Webb em L2 Sol–Terra (~0,994 UA do Sol, ~0,011 UA após a Terra).|Sonda interestelar além da heliopausa (172,8 UA, JPL Horizons J2000/ICRF, Ofiúco).|Visão log|Escala 1:1 (UA)|1 unidade = 1 UA · proporções reais; selecione um ponto.|Terra|JPL Horizons J2000/ICRF · 2027-01-02 UTC|New Horizons|Voyager 2|Exploradora do cinturão de Kuiper além de Plutão (66,4 UA, JPL Horizons J2000/ICRF, Sagitário).|Sonda irmã interestelar ao sul da eclíptica (144,9 UA, JPL Horizons J2000/ICRF, Pavão).',
  fr: 'Système solaire externe 3D|Ceinture de Kuiper|Héliopause|Nuage d’Oort|JWST (L2)|Voyager 1|Ouvrir le modèle 3D|Glisser pour tourner · Molette/pincement pour zoomer|Vue 3D WebGL indisponible ; utilisez la carte radiale ci-dessous.|Anneau glacé au-delà de Neptune (30–50 ua).|Frontière entre le vent solaire et le milieu interestellaire (~120 ua).|Enveloppe sphérique de comètes glacées (2 000–100 000 ua).|Télescope James-Webb près de L2 Soleil–Terre (~0,994 ua du Soleil, ~0,011 ua après la Terre).|Sonde interstellaire au-delà de l’héliopause (172,8 ua, JPL Horizons J2000/ICRF, Ophiuchus).|Vue log|Échelle 1:1 (ua)|1 unité = 1 ua · proportions réelles ; choisissez un point.|Terre|JPL Horizons J2000/ICRF · 2027-01-02 UTC|New Horizons|Voyager 2|Exploratrice de la ceinture de Kuiper après Pluton (66,4 ua, JPL Horizons J2000/ICRF, Sagittaire).|Sonde jumelle interstellaire au sud de l’écliptique (144,9 ua, JPL Horizons J2000/ICRF, Paon).',
};

export interface OuterSolarLabels {
  sectionTitle: string;
  targets: Record<OuterSolarTargetId, string>;
  descs: Record<OuterSolarTargetId, string>;
  inspectModel: string;
  dragHint: string;
  noWebgl: string;
  scaleLog: string;
  scaleTrue: string;
  scaleTrueHint: string;
  earthRef: string;
  epochLabel: string;
}

export function outerSolarLabels(lang: string): OuterSolarLabels {
  const key = (lang in OUTER_SOLAR_UI ? lang : 'en') as Lang;
  const p = OUTER_SOLAR_UI[key].split('|');
  return {
    sectionTitle: p[0],
    targets: {
      kuiper: p[1], heliopause: p[2], oort: p[3], jwst: p[4], voyager1: p[5],
      newhorizons: p[19], voyager2: p[20],
    },
    inspectModel: p[6],
    dragHint: p[7],
    noWebgl: p[8],
    descs: {
      kuiper: p[9], heliopause: p[10], oort: p[11], jwst: p[12], voyager1: p[13],
      newhorizons: p[21], voyager2: p[22],
    },
    scaleLog: p[14],
    scaleTrue: p[15],
    scaleTrueHint: p[16],
    earthRef: p[17],
    epochLabel: p[18],
  };
}

/** Phase 3 (PR #102) Deep Cosmic 3D extension: Nearby Stars → Milky Way → Local Group → Observable Universe (46.5 Gly). */
export type CosmicLayerId = 'stars' | 'milky-way' | 'local-group' | 'observable';
export type CosmicObjectId =
  | 'sun'
  | 'proxima'
  | 'alphacen'
  | 'barnard'
  | 'sirius'
  | 'epseri'
  | 'vega'
  | 'arcturus'
  | 'polaris'
  | 'betelgeuse'
  | 'sgra'
  | 'lmc'
  | 'smc'
  | 'm31'
  | 'm33'
  | 'virgo'
  | 'laniakea'
  | 'cmb';

export interface CosmicDeepObject {
  readonly id: CosmicObjectId;
  readonly layer: CosmicLayerId;
  /** J2000/ICRS Right Ascension (degrees). */
  readonly raDeg: number;
  /** J2000/ICRS Declination (degrees). */
  readonly decDeg: number;
  /** Heliocentric / comoving distance in light-years. */
  readonly distLy: number;
  readonly color: string;
  /** Display radius hint for log/overview sprites. */
  readonly size: number;
  /** Effective blackbody temperature in Kelvin (stars only). */
  readonly tempK?: number;
  /** Visual apparent magnitude (stars only). */
  readonly magV?: number;
}

export const COSMIC_LAYERS: readonly CosmicLayerId[] = ['stars', 'milky-way', 'local-group', 'observable'] as const;

export const COSMIC_LAYER_MAX_LY: Record<CosmicLayerId, number> = {
  stars: 600,
  'milky-way': 170_000,
  'local-group': 3_000_000,
  observable: 46_500_000_000,
};

export const COSMIC_DEEP_OBJECTS: readonly CosmicDeepObject[] = [
  // Nearby Stars (ICRS RA/Dec, Hipparcos/Gaia distances & effective blackbody temperatures)
  { id: 'sun', layer: 'stars', raDeg: 0, decDeg: 0, distLy: 0, color: '#fff2c8', size: 1.5, tempK: 5778, magV: -26.74 },
  { id: 'proxima', layer: 'stars', raDeg: 217.429, decDeg: -62.679, distLy: 4.2465, color: '#ff7c4c', size: 0.92, tempK: 3042, magV: 11.13 },
  { id: 'alphacen', layer: 'stars', raDeg: 219.902, decDeg: -60.834, distLy: 4.367, color: '#ffeeb8', size: 1.2, tempK: 5790, magV: -0.01 },
  { id: 'barnard', layer: 'stars', raDeg: 269.452, decDeg: 4.693, distLy: 5.963, color: '#ff8958', size: 0.86, tempK: 3134, magV: 9.51 },
  { id: 'sirius', layer: 'stars', raDeg: 101.287, decDeg: -16.716, distLy: 8.6, color: '#b4daff', size: 1.55, tempK: 9940, magV: -1.46 },
  { id: 'epseri', layer: 'stars', raDeg: 53.233, decDeg: -9.458, distLy: 10.5, color: '#ffd091', size: 0.95, tempK: 5084, magV: 3.73 },
  { id: 'vega', layer: 'stars', raDeg: 279.235, decDeg: 38.784, distLy: 25.04, color: '#cbe4ff', size: 1.32, tempK: 9602, magV: 0.03 },
  { id: 'arcturus', layer: 'stars', raDeg: 213.915, decDeg: 19.182, distLy: 36.7, color: '#ffb462', size: 1.35, tempK: 4286, magV: -0.05 },
  { id: 'polaris', layer: 'stars', raDeg: 37.955, decDeg: 89.264, distLy: 433, color: '#fff6d6', size: 1.22, tempK: 6015, magV: 1.98 },
  { id: 'betelgeuse', layer: 'stars', raDeg: 88.793, decDeg: 7.407, distLy: 548, color: '#ff6c36', size: 1.62, tempK: 3600, magV: 0.42 },
  // Milky Way
  { id: 'sgra', layer: 'milky-way', raDeg: 266.417, decDeg: -29.008, distLy: 26_670, color: '#ffbf76', size: 1.8 },
  // Local Group
  { id: 'lmc', layer: 'local-group', raDeg: 80.894, decDeg: -69.756, distLy: 163_000, color: '#a5d8ff', size: 1.2 },
  { id: 'smc', layer: 'local-group', raDeg: 13.158, decDeg: -72.8, distLy: 206_000, color: '#93c5fd', size: 1.0 },
  { id: 'm31', layer: 'local-group', raDeg: 10.685, decDeg: 41.269, distLy: 2_537_000, color: '#99f6e4', size: 1.9 },
  { id: 'm33', layer: 'local-group', raDeg: 23.462, decDeg: 30.66, distLy: 2_730_000, color: '#7dd3fc', size: 1.3 },
  // Superclusters → Observable Universe CMB shell
  { id: 'virgo', layer: 'observable', raDeg: 187.706, decDeg: 12.391, distLy: 53_500_000, color: '#fcd34d', size: 1.5 },
  { id: 'laniakea', layer: 'observable', raDeg: 243.5, decDeg: -60.8, distLy: 250_000_000, color: '#fb923c', size: 1.65 },
  { id: 'cmb', layer: 'observable', raDeg: 0, decDeg: 0, distLy: 46_500_000_000, color: '#f9a8d4', size: 1.0 },
] as const;

/** Converts right-handed ICRS equatorial (RA deg, Dec deg, radius) to Three.js Y-up vector. */
export function icrsToSceneVec(raDeg: number, decDeg: number, radius: number): { x: number; y: number; z: number } {
  const ra = (raDeg * Math.PI) / 180;
  const dec = (decDeg * Math.PI) / 180;
  const cosDec = Math.cos(dec);
  return {
    x: radius * cosDec * Math.cos(ra),
    y: radius * Math.sin(dec),
    z: -radius * cosDec * Math.sin(ra),
  };
}

/** Converts J2000/ICRS equatorial (RA deg, Dec deg) to IAU Galactic coordinates (l, b in degrees). */
export function icrsToGalacticDeg(raDeg: number, decDeg: number): { lDeg: number; bDeg: number } {
  const rad = Math.PI / 180;
  const ra = raDeg * rad;
  const dec = decDeg * rad;
  const raNGP = 192.85948 * rad;
  const decNGP = 27.12825 * rad;
  const lNCP = 122.93192;
  const dRa = ra - raNGP;
  const sinB = Math.sin(dec) * Math.sin(decNGP) + Math.cos(dec) * Math.cos(decNGP) * Math.cos(dRa);
  const bDeg = (Math.asin(Math.max(-1, Math.min(1, sinB))) / rad);
  const y = Math.cos(dec) * Math.sin(dRa);
  const x = Math.sin(dec) * Math.cos(decNGP) - Math.cos(dec) * Math.sin(decNGP) * Math.cos(dRa);
  const lRaw = lNCP - (Math.atan2(y, x) / rad);
  const lDeg = ((lRaw % 360) + 360) % 360;
  return { lDeg, bDeg };
}

/** Maps a distance in light-years to a normalized 3D radius within a cosmic layer (log vs true proportional). */
export function cosmicLayerPosition(
  obj: Pick<CosmicDeepObject, 'raDeg' | 'decDeg' | 'distLy'>,
  layer: CosmicLayerId,
  mode: OuterSolarScaleMode,
  sceneSpan = 48,
): { x: number; y: number; z: number } {
  if (obj.distLy <= 0) return { x: 0, y: 0, z: 0 };
  const maxLy = COSMIC_LAYER_MAX_LY[layer];
  let r: number;
  if (mode === 'true') {
    r = (obj.distLy / maxLy) * sceneSpan;
  } else {
    const floor = layer === 'stars' ? 1 : layer === 'milky-way' ? 1_000 : layer === 'local-group' ? 50_000 : 1_000_000;
    const t = Math.max(0, Math.min(1, Math.log10(Math.max(floor, obj.distLy) / floor) / Math.log10(maxLy / floor)));
    r = 4 + t * (sceneSpan - 4);
  }
  return icrsToSceneVec(obj.raDeg, obj.decDeg, r);
}

// Packed fields: 0:title|1:stars|2:milkyWay|3:localGroup|4:observable|5:scaleLog|6:scaleTrue|7:hintLog|8:hintTrue
// 9:starsDesc|10:milkyWayDesc|11:localGroupDesc|12:observableDesc|13:noWebgl
const COSMIC_3D_UI: Record<Lang, string> = {
  en: 'Deep Cosmic 3D|Nearby stars|Milky Way|Local Group|Observable universe|Log overview|Proportional 1:1|ICRS directions · logarithmic radii for readability.|ICRS directions · true linear distance ratios within layer.|Closest stars and bright giants in true ICRS coordinates & blackbody colors (4.25–548 ly).|Sun in the Orion Spur, Sgr A* at 26.7 kly, 105.7 kly barred spiral disk.|Milky Way, Magellanic Clouds, Andromeda (M31, 2.54 Mly), and Triangulum (M33).|Virgo Cluster (53.5 Mly), Laniakea Great Attractor (~250 Mly), and 46.5 Gly CMB horizon.|WebGL 3D view unavailable — use the radial scale map below.',
  zh: '深空宇宙 3D 延伸|邻近恒星|银河系|本星系群|可观测宇宙|对数总览|真实等比例|ICRS 真实赤道方向 · 对数半径便于辨识。|ICRS 真实方向 · 层内真实线性距离等比例。|邻近恒星与代表亮星真实 ICRS 方位及黑体色温（4.25–548 光年）。|猎户臂太阳位置、银心人马座 A*（26.7 千光年）与约 10.6 万光年棒旋盘面。|银河系、大小麦哲伦云、仙女座星系 M31（254 万光年）与三角座 M33。|室女座星系团（5,350 万光年）、拉尼亚凯亚巨引源（约 2.5 亿光年）与 465 亿光年 CMB 边界。|此设备不支持 3D WebGL，下方仍可使用对数尺度图。',
  ja: '深宇宙 3D 拡張|近傍恒星|天の川銀河|局部銀河群|観測可能な宇宙|対数俯瞰|実比例 1:1|ICRS 実方向 · 見やすさのため対数半径。|ICRS 実方向 · 層内の線形距離を実比例表示。|太陽周辺の近傍恒星・代表巨星（ICRS 座標・黒体色温度、4.25–548 光年）。|オリオン腕の太陽、銀河中心いて座 A*（26.7 千光年）、直径約 10.6 万光年の棒渦巻円盤。|天の川銀河、大小マゼラン雲、アンドロメダ（M31）、さんかく座銀河（M33）。|おとめ座銀河団（5,350 万光年）、ラニアケア超銀河団、465 億光年 CMB 地平線。|WebGL 3D 表示は利用できません。下の対数マップをご利用ください。',
  ko: '심우주 3D 확장|인근 항성|우리은하|국부 은하군|관측 가능한 우주|로그 전체|실제 비례 1:1|ICRS 실제 방향 · 가독성을 위한 로그 반경.|ICRS 실제 방향 · 계층 내 실제 선형 거리 비례.|태양 주변 인근 항성·대표 거성의 실제 ICRS 좌표와 흑체 색온도(4.25–548 광년).|오리온 팔의 태양, 궁수자리 A*(26.7 천광년), 약 10.6만 광년 막대나선 원반.|우리은하, 대/소마젤란운, 안드로메다(M31), 삼각형자리 은하(M33).|처녀자리 은하단(5,350만 광년), 라니아케아 초은하단, 46.5 십억광년 CMB 경계.|WebGL 3D 보기를 사용할 수 없습니다. 아래 로그 지도를 이용하세요.',
  ru: 'Глубокий космос 3D|Ближайшие звёзды|Млечный Путь|Местная группа|Наблюдаемая Вселенная|Лог. обзор|1:1 пропорции|Направления ICRS · логарифмические радиусы для наглядности.|Направления ICRS · реальные линейные пропорции в слое.|Ближайшие звёзды и яркие гиганты в координатах ICRS с цветом чёрного тела (4,25–548 св. лет).|Солнце в рукаве Ориона, Sgr A* (26,7 тыс. св. лет), диск 105,7 тыс. св. лет.|Млечный Путь, Магеллановы Облака, Андромеда (M31) и M33.|Скопление Девы (53,5 млн св. лет), Ланиакея (~250 млн), горизонт CMB 46,5 млрд св. лет.|3D-вид WebGL недоступен — используйте радиальную шкалу ниже.',
  es: 'Cosmos profundo 3D|Estrellas cercanas|Vía Láctea|Grupo Local|Universo observable|Vista log|Proporcional 1:1|Direcciones ICRS · radios logarítmicos para claridad.|Direcciones ICRS · proporciones lineales reales en la capa.|Estrellas cercanas y gigantes en ICRS con color de cuerpo negro (4,25–548 al).|El Sol en el brazo de Orión, Sgr A* (26,7 kal) y disco espiral de 105,7 kal.|Vía Láctea, Nubes de Magallanes, Andrómeda (M31) y Triángulo (M33).|Cúmulo de Virgo (53,5 Mal), Laniakea (~250 Mal) y horizonte CMB de 46,5 Gal.|Vista 3D WebGL no disponible; usa el mapa radial de abajo.',
  pt: 'Cosmos profundo 3D|Estrelas próximas|Via Láctea|Grupo Local|Universo observável|Visão log|Proporcional 1:1|Direções ICRS · raios logarítmicos para leitura.|Direções ICRS · proporções lineares reais na camada.|Estrelas próximas e gigantes em ICRS com cor de corpo negro (4,25–548 al).|Sol no braço de Órion, Sgr A* (26,7 kal) e disco espiral de 105,7 kal.|Via Láctea, Nuvens de Magalhães, Andrômeda (M31) e Triângulo (M33).|Aglomerado de Virgem (53,5 Mal), Laniakea (~250 Mal) e horizonte CMB de 46,5 Gal.|Visualização 3D WebGL indisponível; use o mapa radial abaixo.',
  fr: 'Cosmos profond 3D|Étoiles proches|Voie lactée|Groupe local|Univers observable|Vue log|Proportionnel 1:1|Directions ICRS · rayons logarithmiques pour la lisibilité.|Directions ICRS · proportions linéaires réelles dans la couche.|Étoiles proches et géantes en coordonnées ICRS et couleur corps noir (4,25–548 al).|Soleil dans le bras d’Orion, Sgr A* (26,7 kal) et disque de 105,7 kal.|Voie lactée, Nuages de Magellan, Andromède (M31) et Triangle (M33).|Amas de la Vierge (53,5 Mal), Laniakea (~250 Mal) et horizon CMB à 46,5 Gal.|Vue 3D WebGL indisponible ; utilisez la carte radiale ci-dessous.',
};

// 18 objects in COSMIC_DEEP_OBJECTS order.
const COSMIC_OBJECT_NAMES: Record<Lang, string> = {
  en: 'Sun|Proxima Centauri|Alpha Centauri|Barnard’s Star|Sirius|Epsilon Eridani|Vega|Arcturus|Polaris|Betelgeuse|Sgr A* (Galactic Center)|LMC|SMC|Andromeda (M31)|Triangulum (M33)|Virgo Cluster|Laniakea Supercluster|CMB Horizon',
  zh: '太阳|比邻星|半人马座 α|巴纳德星|天狼星|天苑四|织女星|大角星|北极星|参宿四|银心（人马座 A*）|大麦哲伦云|小麦哲伦云|仙女座星系（M31）|三角座星系（M33）|室女座星系团|拉尼亚凯亚超星系团|CMB 视界',
  ja: '太陽|プロキシマ・ケンタウリ|ケンタウルス座 α|バーナード星|シリウス|エリダヌス座 ε|ベガ|アークトゥルス|ポラリス|ベテルギウス|いて座 A*（銀河中心）|大マゼラン雲|小マゼラン雲|アンドロメダ（M31）|さんかく座銀河（M33）|おとめ座銀河団|ラニアケア超銀河団|CMB 地平線',
  ko: '태양|프록시마 센타우리|알파 센타우리|바너드 별|시리우스|에리다누스자리 ε|베가|아크투루스|북극성|베텔게우스|궁수자리 A*(은하 중심)|대마젤란운|소마젤란운|안드로메다(M31)|삼각형자리 은하(M33)|처녀자리 은하단|라니아케아 초은하단|CMB 지평선',
  ru: 'Солнце|Проксима Центавра|Альфа Центавра|Звезда Барнарда|Сириус|Эпсилон Эридана|Вега|Арктур|Полярная|Бетельгейзе|Sgr A* (центр Галактики)|БМО|ММО|Андромеда (M31)|Треугольник (M33)|Скопление Девы|Ланиакея|Горизонт CMB',
  es: 'Sol|Próxima Centauri|Alfa Centauri|Estrella de Barnard|Sirio|Épsilon Eridani|Vega|Arturo|Polaris|Betelgeuse|Sgr A* (centro galáctico)|GNM|PNM|Andrómeda (M31)|Triángulo (M33)|Cúmulo de Virgo|Laniakea|Horizonte CMB',
  pt: 'Sol|Próxima Centauri|Alfa Centauri|Estrela de Barnard|Sírio|Épsilon Eridani|Vega|Arcturo|Polaris|Betelgeuse|Sgr A* (centro galáctico)|GNM|PNM|Andrômeda (M31)|Triângulo (M33)|Aglomerado de Virgem|Laniakea|Horizonte CMB',
  fr: 'Soleil|Proxima Centauri|Alpha Centauri|Étoile de Barnard|Sirius|Epsilon Eridani|Véga|Arcturus|Polaire|Bételgeuse|Sgr A* (centre galactique)|GNM|PNM|Andromède (M31)|Triangle (M33)|Amas de la Vierge|Laniakea|Horizon CMB',
};

export interface CosmicDeepLabels {
  title: string;
  layers: Record<CosmicLayerId, string>;
  layerDescs: Record<CosmicLayerId, string>;
  scaleLog: string;
  scaleTrue: string;
  hintLog: string;
  hintTrue: string;
  noWebgl: string;
  objects: Record<CosmicObjectId, string>;
  telemetry: {
    distLabel: string;
    icrsLabel: string;
    galacticLabel: string;
    layerLabel: string;
    resetView: string;
    selectPrompt: string;
    microScaleNote: string;
    scaleLogPrefix: string;
  };
  facts: Record<CosmicObjectId, string>;
}

// 8 fields per locale: distLabel|icrsLabel|galacticLabel|layerLabel|resetView|selectPrompt|microScaleNote|scaleLogPrefix
const COSMIC_TELEMETRY_UI: Record<Lang, string> = {
  en: 'Distance|ICRS RA / Dec|Galactic l / b|Scale layer|Reset view|Click any pin in the 3D view to fly in and inspect.|Origin ring marks the compressed <1 Gly inner cosmos (Virgo 53.5 Mly, Laniakea ~250 Mly) inside the 46.5 Gly CMB shell.|Log scale',
  zh: '距离|ICRS 赤道坐标|银道坐标 l / b|尺度层级|重置视角|点击 3D 场景中的任意标注即可飞越聚焦并查看实测参数。|原点虚线圈标出被极度压缩的 10 亿光年以内区域（室女座 5,350 万光年、拉尼亚凯亚约 2.5 亿光年）。|对数示意',
  ja: '距離|ICRS 赤道座標|銀河座標 l / b|スケール階層|視点リセット|3D 内のラベルをクリックすると接近して詳細を表示します。|原点破線円は 465 億光年 CMB 殻内で圧縮された 10 億光年未満の近傍宇宙を示します。|対数模式',
  ko: '거리|ICRS 적도 좌표|은하 좌표 l / b|척도 계층|시점 초기화|3D 화면의 라벨을 클릭하면 비행 이동 후 세부 정보를 표시합니다.|원점 점선 원은 465억 광년 CMB 구껍질 안의 10억 광년 미만 영역을 가리킵니다.|로그 축척',
  ru: 'Расстояние|ICRS RA / Dec|Гал. l / b|Уровень шкалы|Сброс вида|Нажмите на любую метку в 3D для подлёта и просмотра параметров.|Кольцо в центре отмечает сжатую внутреннюю область <1 млрд св. лет (Дева 53,5 млн, Ланиакея ~250 млн).|Лог. шкала',
  es: 'Distancia|ICRS RA / Dec|Galáctica l / b|Capa de escala|Restablecer vista|Pulsa cualquier etiqueta 3D para volar y ver sus datos.|El anillo en el origen marca la región <1 Gal (Virgo 53,5 Mal, Laniakea ~250 Mal) dentro de la esfera CMB.|Escala log',
  pt: 'Distância|ICRS RA / Dec|Galáctica l / b|Camada de escala|Redefinir vista|Clique em qualquer marcador 3D para voar e ver detalhes.|O anel na origem marca a região <1 Gal (Virgem 53,5 Mal, Laniakea ~250 Mal) dentro da esfera CMB.|Escala log',
  fr: 'Distance|ICRS RA / Dec|Galactique l / b|Niveau d’échelle|Réinitialiser|Cliquez sur un repère 3D pour approcher et voir les données.|L’anneau central signale la zone <1 Gal (Vierge 53,5 Mal, Laniakea ~250 Mal) dans la sphère CMB.|Échelle log',
};

// 18 concise facts in COSMIC_DEEP_OBJECTS order.
const COSMIC_OBJECT_FACTS: Record<Lang, string> = {
  en: 'G2V main-sequence star anchoring our heliocentric frame (~5,778 K).|M5.5 red dwarf (~3,042 K), nearest star to the Sun (~1.30 pc).|Closest multi-star system (A/B bright binary + Proxima, ~5,790 K).|High-proper-motion M4 red dwarf (~3,134 K) in Ophiuchus.|Brightest star in Earth’s night sky (A1V, ~9,940 K + white dwarf B).|Young K2V star (~5,084 K) hosting a known dusty debris belt.|A0V fast-rotating star (~9,602 K); former & future northern pole star.|K1.5III orange giant (~4,286 K), brightest northern star.|F7Ib yellow supergiant triple (~6,015 K) near the north celestial pole.|M1–2 red-orange supergiant (~3,600 K) in Orion; variable brightness.|4.3-million-solar-mass supermassive black hole at Milky Way’s heart.|Largest Milky Way satellite dwarf galaxy in Dorado.|Irregular dwarf satellite paired with the LMC in Tucana.|Giant spiral (~152 kly span), tilted ~77° from Earth’s line of sight.|Third-largest Local Group spiral (~61 kly span).|Dominant galaxy cluster at the heart of the Local Supercluster.|Home supercluster basin (~500 Mly across) pulling toward the Great Attractor.|Cosmic Microwave Background last-scattering surface (z ≈ 1090, 46.5 Gly comoving).',
  zh: 'G2V 黄矮星（约 5,778 K），太阳系日心与邻近宇宙的坐标原点。|M5.5 红矮星（约 3,042 K），距太阳最近的恒星（约 1.30 pc）。|距离最近的恒星系统（约 5,790 K α 双星与比邻星）。|蛇夫座方向自行极高的 M4 红矮星（约 3,134 K）。|地球夜空最亮恒星（A1V 约 9,940 K，含白矮星伴星）。|波江座年轻的 K2V 恒星（约 5,084 K），外围存在尘埃碎屑盘。|高速自转的 A0V 亮星（约 9,602 K），曾是并将再成北极星。|K1.5III 橙巨星（约 4,286 K），北天球最亮的恒星。|F7Ib 黄超巨星三合星（约 6,015 K），紧邻天球北极。|猎户座 M1–2 橙红超巨星（约 3,600 K），半规则变星。|银河系中心约 430 万倍太阳质量的超大质量黑洞。|剑鱼座方向最大的银河系卫星星系，正在恒星形成。|杜鹃座方向与大麦哲伦云伴行的不规则矮星系。|本星系群最大漩涡星系（盘面倾角约 77°，直径约 15 万光年）。|本星系群第三大漩涡星系（直径约 6.1 万光年）。|本超星系团核心，包含逾千个星系并主导近邻引力场。|包含银河系的超星系团引力盆地（跨度约 5 亿光年）。|宇宙微波背景最后散射面（z ≈ 1090，共动半径约 465 亿光年）。',
  ja: 'G2V 主系列星（約 5,778 K）。太陽系と近傍宇宙の座標原点です。|太陽に最も近い M5.5 赤色矮星（約 3,042 K、1.30 pc）。|最も近い連星系（α A/B 約 5,790 K とプロキシマ）。|へびつかい座の高固有運動 M4 赤色矮星（約 3,134 K）。|夜空で最も明るい恒星（A1V 約 9,940 K と白色矮星）。|塵の円盤を持つ若い K2V 星（約 5,084 K）。|高速自転する A0V 星（約 9,602 K）。過去と未来の北極星。|北天で最も明るい K1.5III オレンジ巨星（約 4,286 K）。|天の北極付近の F7Ib 黄色超巨星（約 6,015 K）。|オリオン座の M1–2 赤橙色超巨星（約 3,600 K）。|天の川銀河中心の約 430 万太陽質量の超大質量ブラックホール。|かじき座にある天の川銀河最大の伴銀河。|きょしちょう座にある不規則形の矮小伴銀河。|局部銀河群最大の渦巻銀河（傾角約 77°、直径約 15 万光年）。|局部銀河群で 3 番目に大きい渦巻銀河。|局部超銀河団の中心にある大規模銀河団。|天の川銀河が属する超銀河団の重力流域（約 5 億光年）。|宇宙マイクロ波背景放射の最終散乱面（z ≈ 1090、約 465 億光年）。',
  ko: 'G2V 주계열성(약 5,778 K), 태양계와 인근 우주의 좌표 원점.|태양에서 가장 가까운 M5.5 적색왜성(약 3,042 K, 1.30 pc).|가장 가까운 다중성계(α A/B 약 5,790 K 쌍성과 프록시마).|뱀주인자리의 고고유운동 M4 적색왜성(약 3,134 K).|밤하늘에서 가장 밝은 별(A1V 약 9,940 K + 백색왜성).|먼지 원반이 있는 젊은 K2V 별(약 5,084 K).|빠르게 자전하는 A0V 별(약 9,602 K), 과거와 미래의 북극성.|북반구 하늘 최고 밝기의 K1.5III 오렌지 거성(약 4,286 K).|천구 북극 부근 F7Ib 황색 초거성(약 6,015 K).|오리온자리의 M1–2 적주황 초거성(약 3,600 K).|우리은하 중심의 약 430만 태양질량 초대질량 블랙홀.|황새치자리의 우리은하 최대 위성 은하.|큰부리새자리의 불규칙 왜소 위성 은하.|국부 은하군 최대 나선 은하(기울기 약 77°).|국부 은하군에서 세 번째로 큰 나선 은하.|국부 초은하단 중심의 대형 은하단.|우리은하가 속한 초은하단 중력 분지(폭 약 5억 광년).|우주배경복사 최종 산란면(z ≈ 1090, 약 465억 광년).',
  ru: 'Звезда G2V (~5 778 K), начало координат.|Красный карлик M5.5 (~3 042 K), ближайшая звезда (~1,30 пк).|Ближайшая кратная система (A/B ~5 790 K и Проксима).|Красный карлик M4 (~3 134 K) с высоким собственным движением.|Ярчайшая звезда ночного неба (A1V ~9 940 K + белый карлик).|Молодая звезда K2V (~5 084 K) с пылевым диском.|Быстрая A0V (~9 602 K), бывшая и будущая Полярная.|Оранжевый гигант K1.5III (~4 286 K), ярчайшая на севере.|Тройная система F7Ib (~6 015 K) у северного полюса мира.|Красно-оранжевый сверхгигант M1–2 (~3 600 K) в Орионе.|Сверхмассивная чёрная дыра (~4,3 млн масс Солнца) в центре Галактики.|Крупнейшая галактика-спутник Млечного Пути.|Неправильный карликовый спутник рядом с БМО.|Крупнейшая спираль Местной группы (наклон ~77°).|Третья по величине спираль Местной группы.|Главное скопление в сердце Местного сверхскопления.|Наш сверхскопленийный бассейн (~500 млн св. лет).|Сфера последнего рассеяния CMB (z ≈ 1090, 46,5 млрд св. лет).',
  es: 'Estrella G2V (~5.778 K) que fija el origen de coordenadas.|Enana roja M5.5 (~3.042 K), más cercana al Sol (~1,30 pc).|Sistema estelar más próximo (binaria A/B ~5.790 K y Próxima).|Enana roja M4 (~3.134 K) con alto movimiento propio.|Estrella más brillante del cielo nocturno (A1V ~9.940 K).|Joven estrella K2V (~5.084 K) con disco de escombros.|Estrella A0V rápida (~9.602 K); futura estrella polar.|Gigante naranja K1.5III (~4.286 K), más brillante del norte.|Supergigante amarilla F7Ib (~6.015 K) cerca del polo norte.|Supergigante rojo-naranja M1–2 (~3.600 K) en Orión.|Agujero negro supermasivo (~4,3 millones de masas solares).|Mayor galaxia satélite de la Vía Láctea.|Galaxia enana irregular compañera de la GNM.|Mayor espiral del Grupo Local (inclinación ~77°).|Tercera mayor espiral del Grupo Local.|Cúmulo dominante en el núcleo del Supercúmulo Local.|Cuenca gravitatoria local (~500 Mal) hacia el Gran Atractor.|Superficie de última dispersión CMB (z ≈ 1090, 46,5 Gal).',
  pt: 'Estrela G2V (~5.778 K) que ancora a origem das coordenadas.|Anã vermelha M5.5 (~3.042 K), mais próxima do Sol (~1,30 pc).|Sistema mais próximo (binária A/B ~5.790 K e Próxima).|Anã vermelha M4 (~3.134 K) com alto movimento próprio.|Estrela mais brilhante do céu noturno (A1V ~9.940 K).|Jovem estrela K2V (~5.084 K) com disco de detritos.|Estrela A0V rápida (~9.602 K); futura estrela polar.|Gigante laranja K1.5III (~4.286 K), mais brilhante do norte.|Supergigante amarela F7Ib (~6.015 K) perto do polo norte.|Supergigante vermelho-laranja M1–2 (~3.600 K) em Órion.|Buraco negro supermassivo (~4,3 milhões de massas solares).|Maior galáxia satélite da Via Láctea.|Galáxia anã irregular parceira da GNM.|Maior espiral do Grupo Local (inclinação ~77°).|Terceira maior espiral do Grupo Local.|Aglomerado dominante no centro do Superaglomerado Local.|Bacia gravitacional do nosso superaglomerado (~500 Mal).|Superfície de última dispersão CMB (z ≈ 1090, 46,5 Gal).',
  fr: 'Étoile G2V (~5 778 K) fixant l’origine des coordonnées.|Naine rouge M5.5 (~3 042 K), la plus proche du Soleil (~1,30 pc).|Système le plus proche (binaire A/B ~5 790 K et Proxima).|Naine rouge M4 (~3 134 K) au mouvement propre record.|Étoile la plus brillante du ciel nocturno (A1V ~9 940 K).|Jeune étoile K2V (~5 084 K) avec disque de débris.|Étoile A0V rapide (~9 602 K) ; future étoile polaire.|Géante orange K1.5III (~4 286 K), plus brillante du nord.|Supergéante jaune F7Ib (~6 015 K) près du pôle céleste nord.|Supergéante rouge-orange M1–2 (~3 600 K) dans Orion.|Trou noir supermassif (~4,3 millions de masses solaires).|Plus grande galaxie satellite de la Voie lactée.|Galaxie naine irrégulière associée au GNM.|Plus grande spirale du Groupe local (inclinaison ~77°).|Troisième grande spirale du Groupe local.|Amas dominant au cœur du Superamas local.|Bassin gravitationnel local (~500 Mal) vers le Grand Attracteur.|Surface de dernière diffusion CMB (z ≈ 1090, 46,5 Gal).',
};

export function cosmicDeepLabels(lang: string): CosmicDeepLabels {
  const key = (lang in COSMIC_3D_UI ? lang : 'en') as Lang;
  const p = COSMIC_3D_UI[key].split('|');
  const n = COSMIC_OBJECT_NAMES[key].split('|');
  const t = COSMIC_TELEMETRY_UI[key].split('|');
  const f = COSMIC_OBJECT_FACTS[key].split('|');
  const objects = {} as Record<CosmicObjectId, string>;
  const facts = {} as Record<CosmicObjectId, string>;
  COSMIC_DEEP_OBJECTS.forEach((obj, i) => {
    objects[obj.id] = n[i];
    facts[obj.id] = f[i];
  });
  return {
    title: p[0],
    layers: { stars: p[1], 'milky-way': p[2], 'local-group': p[3], observable: p[4] },
    scaleLog: p[5],
    scaleTrue: p[6],
    hintLog: p[7],
    hintTrue: p[8],
    layerDescs: { stars: p[9], 'milky-way': p[10], 'local-group': p[11], observable: p[12] },
    noWebgl: p[13],
    objects,
    telemetry: {
      distLabel: t[0],
      icrsLabel: t[1],
      galacticLabel: t[2],
      layerLabel: t[3],
      resetView: t[4],
      selectPrompt: t[5],
      microScaleNote: t[6],
      scaleLogPrefix: t[7],
    },
    facts,
  };
}
