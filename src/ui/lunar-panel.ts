import type { LunarSystem } from '../orbit/lunar-system';

export type ApolloSite = readonly [mission: number, latDeg: number, lonDeg: number];

// Lunar Module positions, planetocentric degrees north and east (LRO, ME/DE421).
// https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html
export const APOLLO_SITES: readonly ApolloSite[] = [
  [11, 0.67416, 23.47314],
  [12, -3.0128, -23.4219],
  [14, -3.64589, -17.47194],
  [15, 26.13239, 3.6333],
  [16, -8.9734, 15.5011],
  [17, 20.1911, 30.7723],
];

interface LunarPanelLocale {
  locale: string;
  phases: readonly [string, string, string, string, string, string, string, string];
  apolloEmpty: string;
  apolloPrefix: (mission: number) => string;
  readout: (distance: string, phase: string, lit: number) => string;
  compact: (phase: string, lit: number) => string;
  noteBase: string;
  noteHint: string;
}

const LUNAR_PANEL_LOCALES: Record<string, LunarPanelLocale> = {
  en: {
    locale: 'en',
    phases: ['New Moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full Moon', 'Waning gibbous', 'Third quarter', 'Waning crescent'],
    apolloEmpty: 'Choose a mission to center its site',
    apolloPrefix: (m) => `Apollo ${m}`,
    readout: (d, p, l) => `${d} km centre to centre · ${p} · ${l}% illuminated`,
    compact: (p, l) => `${p} · ${l}% lit`,
    noteBase: 'Earth, Moon and centre distance share one scale; terrain is enhanced. Illumination is as seen from Earth’s centre and does not simulate eclipses.',
    noteHint: ' Switch to Moon close-up for Apollo sites.',
  },
  zh: {
    locale: 'zh-CN',
    phases: ['新月', '娥眉月', '上弦月', '盈凸月', '满月', '亏凸月', '下弦月', '残月'],
    apolloEmpty: '选择任务，居中查看着陆区域',
    apolloPrefix: (m) => `阿波罗${m}`,
    readout: (d, p, l) => `地月中心距离 ${d} 公里 · ${p} · ${l}% 受照`,
    compact: (p, l) => `${p} · ${l}% 受照`,
    noteBase: '地月大小和中心距离同尺度；地形增强显示。月相为地球中心所见，未模拟日食或月食。',
    noteHint: '切换至「月球近景」可查看阿波罗着陆点。',
  },
  ja: {
    locale: 'ja-JP',
    phases: ['新月', '三日月', '上弦の月', '十三夜月', '満月', '十六夜月', '下弦の月', '有明の月'],
    apolloEmpty: 'ミッションを選ぶと着陸地点を中央に表示します',
    apolloPrefix: (m) => `アポロ${m}`,
    readout: (d, p, l) => `地月中心距離 ${d} km · ${p} · ${l}% 照光`,
    compact: (p, l) => `${p} · ${l}% 照光`,
    noteBase: '地球・月・中心距離は同一スケール、地形は強調表示。満ち欠けは地球中心基準で、食は再現しません。',
    noteHint: 'アポロ着陸地点を見るには「月の近景」へ切り替えてください。',
  },
  ko: {
    locale: 'ko-KR',
    phases: ['삭', '초승달', '상현달', '상현망', '보름달', '하현망', '하현달', '그믐달'],
    apolloEmpty: '임무를 선택해 착륙 구역을 중앙에서 보세요',
    apolloPrefix: (m) => `아폴로 ${m}`,
    readout: (d, p, l) => `중심 간 거리 ${d} km · ${p} · ${l}% 조광`,
    compact: (p, l) => `${p} · ${l}% 조광`,
    noteBase: '지구, 달, 중심 거리는 같은 축척이며 지형은 강조되었습니다. 위상은 지구 중심 기준이며 식은 모사하지 않습니다.',
    noteHint: ' 아폴로 착륙지를 보려면 «달 근접»으로 전환하세요.',
  },
  ru: {
    locale: 'ru-RU',
    phases: ['Новолуние', 'Растущий серп', 'Первая четверть', 'Растущая луна', 'Полнолуние', 'Убывающая луна', 'Последняя четверть', 'Убывающий серп'],
    apolloEmpty: 'Выберите миссию, чтобы центрировать точку посадки',
    apolloPrefix: (m) => `Аполлон-${m}`,
    readout: (d, p, l) => `Между центрами ${d} км · ${p} · ${l}% освещено`,
    compact: (p, l) => `${p} · ${l}% осв.`,
    noteBase: 'Земля, Луна и расстояние даны в одном масштабе; рельеф усилен. Фаза видна из центра Земли, затмения не моделируются.',
    noteHint: ' Переключитесь на «Луна крупно», чтобы увидеть места Аполлона.',
  },
  es: {
    locale: 'es-ES',
    phases: ['Luna nueva', 'Creciente', 'Cuarto creciente', 'Gibosa creciente', 'Luna llena', 'Gibosa menguante', 'Cuarto menguante', 'Menguante'],
    apolloEmpty: 'Elige una misión para centrar su sitio',
    apolloPrefix: (m) => `Apolo ${m}`,
    readout: (d, p, l) => `${d} km entre centros · ${p} · ${l}% iluminada`,
    compact: (p, l) => `${p} · ${l}% ilum.`,
    noteBase: 'La Tierra, la Luna y su distancia comparten escala; el relieve está realzado. La iluminación es geocéntrica y no simula eclipses.',
    noteHint: ' Cambia a Luna de cerca para ver los sitios Apolo.',
  },
  pt: {
    locale: 'pt-PT',
    phases: ['Lua nova', 'Crescente', 'Quarto crescente', 'Gibosa crescente', 'Lua cheia', 'Gibosa minguante', 'Quarto minguante', 'Minguante'],
    apolloEmpty: 'Escolha uma missão para centralizar o local',
    apolloPrefix: (m) => `Apollo ${m}`,
    readout: (d, p, l) => `${d} km entre centros · ${p} · ${l}% iluminada`,
    compact: (p, l) => `${p} · ${l}% ilum.`,
    noteBase: 'Terra, Lua e distância compartilham a mesma escala; o relevo está realçado. A fase é vista do centro da Terra e não simula eclipses.',
    noteHint: ' Mude para Lua de perto para ver os locais Apollo.',
  },
  fr: {
    locale: 'fr-FR',
    phases: ['Nouvelle lune', 'Premier croissant', 'Premier quartier', 'Gibbeuse croissante', 'Pleine lune', 'Gibbeuse décroissante', 'Dernier quartier', 'Dernier croissant'],
    apolloEmpty: 'Choisissez une mission pour centrer son site',
    apolloPrefix: (m) => `Apollo ${m}`,
    readout: (d, p, l) => `${d} km centre à centre · ${p} · ${l}% éclairée`,
    compact: (p, l) => `${p} · ${l}% écl.`,
    noteBase: 'La Terre, la Lune et leur distance partagent une même échelle ; le relief est accentué. L’éclairage est géocentrique et n’inclut pas les éclipses.',
    noteHint: ' Passez en Lune rapprochée pour voir les sites Apollo.',
  },
};

function lunarLocale(lang: boolean | string): LunarPanelLocale {
  const key = typeof lang === 'boolean' ? (lang ? 'zh' : 'en') : lang;
  return LUNAR_PANEL_LOCALES[key] ?? LUNAR_PANEL_LOCALES.en;
}

export function lunarPhaseIndex(elongationDeg: number): number {
  const normalized = ((elongationDeg % 360) + 360) % 360;
  return Math.floor((normalized + 22.5) / 45) % 8;
}

export function formatApolloLocation(site: ApolloSite | undefined, lang: boolean | string): string {
  const copy = lunarLocale(lang);
  if (!site) {
    return copy.apolloEmpty;
  }
  const lat = `${Math.abs(site[1])}°${site[1] < 0 ? 'S' : 'N'}`;
  const lon = `${Math.abs(site[2])}°${site[2] < 0 ? 'W' : 'E'}`;
  return `${copy.apolloPrefix(site[0])} · ${lat} ${lon}`;
}

export function formatLunarReadout(
  lunar: Pick<LunarSystem, 'elongationDeg' | 'moonDistanceKm' | 'illumination'>,
  lang: boolean | string,
): { phaseName: string; distance: string; illumination: number; readout: string; compact: string } {
  const copy = lunarLocale(lang);
  const phase = lunarPhaseIndex(lunar.elongationDeg);
  const phaseName = copy.phases[phase];
  const distance = Math.round(lunar.moonDistanceKm).toLocaleString(copy.locale);
  const illumination = Math.round(lunar.illumination * 100);
  return {
    phaseName,
    distance,
    illumination,
    readout: copy.readout(distance, phaseName, illumination),
    compact: copy.compact(phaseName, illumination),
  };
}

export function formatLunarNote(mode: string, mapOn: boolean, lang: boolean | string): string {
  const copy = lunarLocale(lang);
  return mode === 'moon' || mapOn ? copy.noteBase : copy.noteBase + copy.noteHint;
}

export interface LunarSystemLoaderOptions<T> {
  load: () => Promise<T>;
  isDisposed: () => boolean;
  isOrbitMode: () => boolean;
  onReady: (mod: T, needOrbit: boolean) => void;
  onError?: (error: unknown) => void;
}

export interface LunarSystemLoader<T> {
  current: () => T | null;
  request: (needOrbit?: boolean) => void;
  isPending: () => boolean;
}

export function createLunarSystemLoader<T>(options: LunarSystemLoaderOptions<T>): LunarSystemLoader<T> {
  let loaded: T | null = null;
  let loading = false;
  let pendingOrbit = false;
  return {
    current: () => loaded,
    isPending: () => loading,
    request: (needOrbit = false) => {
      if (loaded) return;
      if (needOrbit) pendingOrbit = true;
      if (loading || options.isDisposed()) return;
      loading = true;
      void options.load()
        .then((mod) => {
          loaded = mod;
          if (options.isDisposed()) return;
          const orbitNeeded = pendingOrbit || options.isOrbitMode();
          pendingOrbit = false;
          options.onReady(mod, orbitNeeded);
        })
        .catch((error) => {
          // Leave loaded null so a later user action or idle cycle can retry.
          if (!options.isDisposed()) options.onError?.(error);
        })
        .finally(() => {
          loading = false;
        });
    },
  };
}
