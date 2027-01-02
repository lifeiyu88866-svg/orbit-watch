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

// Packed fields:
// 0:button|1:title|2:subtitle|3:sliderLabel|4:auUnit|5:lyUnit|6:klyUnit|7:MlyUnit|8:GlyUnit
// 9:pcUnit|10:kpcUnit|11:MpcUnit|12:GpcUnit|13:farHint|14:scaleNote|15:closeSolarNote
const COSMIC_UI: Record<Lang, string> = {
  en: 'Cosmic scale|Cosmic scale ladder|Logarithmic radial map from the Solar System edge (49 AU) to the observable universe (46.5 Gly).|Scale radius (log10)|AU|ly|kly|Mly|Gly|pc|kpc|Mpc|Gpc|Suggested scene far clip|Distances above 49 AU use logarithmic comoving radii; exact 1–49 AU planetary orbits stay unchanged in Orbit overview.|Current Solar Atlas 3D orbit limit: ~49 AU (Pluto aphelion).',
  zh: '宇宙尺度|宇宙尺度阶梯|从太阳系外缘（49 AU）到可观测宇宙边界（46.5 Gly）的对数径向阶梯示意。|尺度半径（log10）|AU|光年|千光年|百万光年|十亿光年|秒差距|千秒差距|百万秒差距|十亿秒差距|建议场景远裁面|超过 49 AU 的尺度采用对数共动半径映射；原有 1–49 AU 行星精确轨道在「轨道总览」中保持不变。|当前太阳系 3D 轨道上限：约 49 AU（冥王星远日点）。',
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
  zh: '冥王星远日点|当前太阳系 3D 轨道视图的外缘（约 49 AU）。|日球层顶|旅行者 1 号跨越的太阳风与星际介质边界（约 120 AU）。|奥尔特云外缘|环绕太阳系的球状冰质彗星云团（约 100,000 AU / 1.58 光年）。|比邻星|距离太阳最近的恒星（约 4.25 光年）。|银心（人马座 A*）|银河系中心超大质量黑洞所在位置（约 26.7 千光年）。|银河系盘面|银河系主要恒星盘面直径（约 100 千光年）。|仙女座星系（M31）|本星系群中最近的大型漩涡星系（约 2.54 百万光年）。|可观测宇宙|到宇宙粒子视界的共动半径（约 46.5 十亿光年）。',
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
  else primary = `${fmt(ly / 1_000_000_000, 1)} ${labels.units.gly}`;

  let parsec: string;
  if (pc < 1) parsec = `${fmt(pc, pc < 0.01 ? 4 : 3)} ${labels.units.pc}`;
  else if (pc < 1_000) parsec = `${fmt(pc, 2)} ${labels.units.pc}`;
  else if (pc < 1_000_000) parsec = `${fmt(pc / 1_000, 2)} ${labels.units.kpc}`;
  else if (pc < 1_000_000_000) parsec = `${fmt(pc / 1_000_000, 2)} ${labels.units.mpc}`;
  else parsec = `${fmt(pc / 1_000_000_000, 1)} ${labels.units.gpc}`;

  return { primary, parsec };
}
