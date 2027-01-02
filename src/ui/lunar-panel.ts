import { getLunarLocalePacked } from '../i18n';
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
};

const PARSED_PANEL_LOCALES = new Map<string, LunarPanelLocale>();

function lunarLocale(lang: boolean | string): LunarPanelLocale {
  const key = typeof lang === 'boolean' ? (lang ? 'zh' : 'en') : lang;
  const core = LUNAR_PANEL_LOCALES[key];
  if (core) return core;
  const cached = PARSED_PANEL_LOCALES.get(key);
  if (cached) return cached;
  const packed = getLunarLocalePacked(key);
  if (packed) {
    const p = packed.split('|');
    if (p.length === 26) {
      const parsed: LunarPanelLocale = {
        locale: p[15],
        phases: [p[18], p[19], p[20], p[21], p[22], p[23], p[24], p[25]],
        apolloEmpty: p[4],
        apolloPrefix: (m) => p[5].replace('{mission}', String(m)),
        readout: (d, phase, lit) => p[16].replace('{distance}', d).replace('{phase}', phase).replace('{lit}', String(lit)),
        compact: (phase, lit) => p[17].replace('{phase}', phase).replace('{lit}', String(lit)),
        noteBase: p[13],
        noteHint: p[14],
      };
      PARSED_PANEL_LOCALES.set(key, parsed);
      return parsed;
    }
  }
  return LUNAR_PANEL_LOCALES.en;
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
