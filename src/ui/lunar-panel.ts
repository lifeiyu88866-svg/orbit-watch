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

const PHASE_NAMES_ZH = ['新月', '娥眉月', '上弦月', '盈凸月', '满月', '亏凸月', '下弦月', '残月'] as const;
const PHASE_NAMES_EN = [
  'New Moon',
  'Waxing crescent',
  'First quarter',
  'Waxing gibbous',
  'Full Moon',
  'Waning gibbous',
  'Third quarter',
  'Waning crescent',
] as const;

export function lunarPhaseIndex(elongationDeg: number): number {
  const normalized = ((elongationDeg % 360) + 360) % 360;
  return Math.floor((normalized + 22.5) / 45) % 8;
}

export function formatApolloLocation(site: ApolloSite | undefined, zh: boolean): string {
  if (!site) {
    return zh ? '选择任务，居中查看着陆区域' : 'Choose a mission to center its site';
  }
  const lat = `${Math.abs(site[1])}°${site[1] < 0 ? 'S' : 'N'}`;
  const lon = `${Math.abs(site[2])}°${site[2] < 0 ? 'W' : 'E'}`;
  return `${zh ? '阿波罗' : 'Apollo '}${site[0]} · ${lat} ${lon}`;
}

export function formatLunarReadout(
  lunar: Pick<LunarSystem, 'elongationDeg' | 'moonDistanceKm' | 'illumination'>,
  zh: boolean,
): { phaseName: string; distance: string; illumination: number; readout: string; compact: string } {
  const phase = lunarPhaseIndex(lunar.elongationDeg);
  const phaseName = (zh ? PHASE_NAMES_ZH : PHASE_NAMES_EN)[phase];
  const distance = Math.round(lunar.moonDistanceKm).toLocaleString(zh ? 'zh-CN' : 'en');
  const illumination = Math.round(lunar.illumination * 100);
  return {
    phaseName,
    distance,
    illumination,
    readout: zh
      ? `地月中心距离 ${distance} 公里 · ${phaseName} · ${illumination}% 受照`
      : `${distance} km centre to centre · ${phaseName} · ${illumination}% illuminated`,
    compact: zh ? `${phaseName} · ${illumination}% 受照` : `${phaseName} · ${illumination}% lit`,
  };
}

export function formatLunarNote(mode: string, mapOn: boolean, zh: boolean): string {
  const base = zh
    ? '地月大小和中心距离同尺度；地形增强显示。月相为地球中心所见，未模拟日食或月食。'
    : 'Earth, Moon and centre distance share one scale; terrain is enhanced. Illumination is as seen from Earth’s centre and does not simulate eclipses.';
  if (mode === 'moon' || mapOn) return base;
  const hint = zh
    ? ' 切换至「月球近景」可查看阿波罗着陆点。'
    : ' Switch to Moon close-up for Apollo sites.';
  return base + hint;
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
