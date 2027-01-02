/**
 * Geocentric ephemeris, not live telemetry. See Astronomy Engine's JS reference:
 * https://github.com/cosinekitty/astronomy/blob/master/source/js/README.md
 *
 * GeoMoon and GeoVector use the J2000 mean equator (EQJ). Transform them to
 * the true equator of date (EQD) before applying Greenwich apparent sidereal
 * time. Mixing J2000 with sidereal time directly would displace the surface
 * longitudes. This display is for visualization, not precision navigation.
 */
import {
  Body, GeoMoon, GeoVector, Illumination, KM_PER_AU, MakeTime, MoonPhase,
  RotateVector, RotationAxis, Rotation_EQJ_EQD, SearchMoonPhase, SiderealTime,
  Vector, type AstroTime,
} from 'astronomy-engine';
import { getLunarLocalePacked, type Lang } from '../i18n';
import { EARTH_RADIUS_KM, type SceneVec } from './geo';

const DAY_MS = 86_400_000;
const SIDEREAL_MONTH_DAYS = 27.321661;
const DEG = Math.PI / 180;

export interface LunarSystem {
  /** Geocentric vector, scaled so Earth's equatorial radius is one. */
  moon: SceneVec;
  /** Unit direction from Earth toward the Sun. */
  sunDirection: SceneVec;
  /** Unit vectors for the Moon's IAU north pole and lat/lon 0°,0°. */
  moonNorth: SceneVec;
  moonPrime: SceneVec;
  moonDistanceKm: number;
  /** Fraction of the geocentric disc illuminated; excludes eclipses. */
  illumination: number;
  /** Elapsed days since the preceding new Moon, not a scaled phase angle. */
  ageDays: number;
  /** Relative ecliptic longitude in [0, 360): 0 new, 90 first quarter, 180 full. */
  elongationDeg: number;
}

function timeAt(date: Date): AstroTime {
  if (!Number.isFinite(date.getTime())) throw new RangeError('Expected a valid lunar ephemeris date');
  return MakeTime(date);
}

/** Greenwich apparent sidereal angle in radians, positive eastward. */
export function lunarFrameRotation(date: Date): number {
  return SiderealTime(timeAt(date)) * 15 * DEG;
}

function fixedFrame(time: AstroTime) {
  const eqd = Rotation_EQJ_EQD(time);
  const theta = SiderealTime(time) * 15 * DEG;
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return (value: Vector, factor = 1): SceneVec => {
    const v = RotateVector(eqd, value);
    return {
      x: (c * v.x + s * v.y) * factor,
      y: v.z * factor,
      z: (s * v.x - c * v.y) * factor,
    };
  };
}

// The current lunation is normally reused for many simulation frames. Both
// boundaries are checked so backward playback and jumps across new Moon work.
let lunation: { start: number; end: number } | undefined;

function lunarAge(time: AstroTime): number {
  if (!lunation || time.ut < lunation.start || time.ut >= lunation.end) {
    const prev = SearchMoonPhase(0, time, -32);
    if (prev == null) throw new RangeError('No preceding new Moon');
    const next = SearchMoonPhase(0, prev.AddDays(1), 32);
    if (next == null) throw new RangeError('No following new Moon');
    lunation = { start: prev.ut, end: next.ut };
  }
  return Math.max(0, time.ut - lunation.start);
}

export function lunarSystemAt(date: Date): LunarSystem {
  const time = timeAt(date);
  const fixed = fixedFrame(time);
  const moon = GeoMoon(time);
  const sun = GeoVector(Body.Sun, time, true);
  const axis = RotationAxis(Body.Moon, time);
  const ra = axis.ra * 15 * DEG;
  const dec = axis.dec * DEG;
  const w = (axis.spin % 360) * DEG;
  // The IAU spin W is measured from the ascending node of the lunar equator
  // on the J2000 equator. Its unit vector is (-sin RA, cos RA, 0). Rotate
  // that vector around the north pole by W to recover the prime meridian.
  const prime = new Vector(
    -Math.sin(ra) * Math.cos(w) - Math.cos(ra) * Math.sin(dec) * Math.sin(w),
    Math.cos(ra) * Math.cos(w) - Math.sin(ra) * Math.sin(dec) * Math.sin(w),
    Math.cos(dec) * Math.sin(w),
    time,
  );
  return {
    moon: fixed(moon, KM_PER_AU / EARTH_RADIUS_KM),
    sunDirection: fixed(sun, 1 / sun.Length()),
    moonNorth: fixed(axis.north),
    moonPrime: fixed(prime),
    moonDistanceKm: moon.Length() * KM_PER_AU,
    illumination: Illumination(Body.Moon, time).phase_fraction,
    elongationDeg: MoonPhase(time),
    ageDays: lunarAge(time),
  };
}

/**
 * Trace one sidereal month, centered on the requested instant. All samples
 * are expressed in the SAME Earth-fixed basis, frozen at that instant.
 * This is a path, not a closed Kepler ellipse; use a Line, not LineLoop.
 * Between resamples rotate it about scene +Y by GAST(sample) - GAST(now).
 */
export function lunarOrbitAt(date: Date, segments = 128): SceneVec[] {
  if (!Number.isInteger(segments) || segments < 2 || segments > 4096) {
    throw new RangeError('Expected 2–4096 lunar orbit segments');
  }
  const fixed = fixedFrame(timeAt(date));
  return Array.from({ length: segments + 1 }, (_, index) => {
    const deltaMs = SIDEREAL_MONTH_DAYS * DAY_MS * (index / segments - 0.5);
    return fixed(GeoMoon(new Date(date.getTime() + deltaMs)), KM_PER_AU / EARTH_RADIUS_KM);
  });
}

export interface LunarCopy {
  systemTitle: string;
  sites: string;
  back: string;
  apolloLabel: string;
  apolloEmpty: string;
  apolloPrefix: string;
  source: string;
  exit: string;
  pair: string;
  orbit: string;
  moon: string;
  earlier: string;
  later: string;
  noteBase: string;
  noteHint: string;
  locale: string;
  phases: readonly [string, string, string, string, string, string, string, string];
  readout: string;
  compact: string;
}

const LUNAR_CORE: Partial<Record<Lang, LunarCopy>> = {
  en: {
    systemTitle: 'Earth–Moon system',
    sites: 'Apollo sites',
    back: 'Back',
    apolloLabel: 'Center Apollo {mission} landing site',
    apolloEmpty: 'Choose a mission to center its site',
    apolloPrefix: 'Apollo {mission}',
    source: 'NASA LRO positions · Landers too small to see',
    exit: 'Globe',
    pair: 'True scale',
    orbit: 'Whole orbit',
    moon: 'Moon close-up',
    earlier: 'Back one day',
    later: 'Forward one day',
    noteBase: 'Earth, Moon and centre distance share one scale; terrain is enhanced. Illumination is as seen from Earth’s centre and does not simulate eclipses.',
    noteHint: ' Switch to Moon close-up for Apollo sites.',
    locale: 'en',
    phases: ['New Moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full Moon', 'Waning gibbous', 'Third quarter', 'Waning crescent'],
    readout: '{distance} km centre to centre · {phase} · {lit}% illuminated',
    compact: '{phase} · {lit}% lit',
  },
  zh: {
    systemTitle: '地月系统',
    sites: '阿波罗着陆点',
    back: '返回',
    apolloLabel: '居中查看阿波罗{mission}号着陆点',
    apolloEmpty: '选择任务，居中查看着陆区域',
    apolloPrefix: '阿波罗{mission}',
    source: 'NASA LRO 定位 · 影像无法分辨登月舱',
    exit: '回到地球',
    pair: '真实比例',
    orbit: '完整轨道',
    moon: '月球近景',
    earlier: '后退一天',
    later: '前进一天',
    noteBase: '地月大小和中心距离同尺度；地形增强显示。月相为地球中心所见，未模拟日食或月食。',
    noteHint: '切换至「月球近景」可查看阿波罗着陆点。',
    locale: 'zh-CN',
    phases: ['新月', '娥眉月', '上弦月', '盈凸月', '满月', '亏凸月', '下弦月', '残月'],
    readout: '地月中心距离 {distance} 公里 · {phase} · {lit}% 受照',
    compact: '{phase} · {lit}% 受照',
  },
};

const PARSED_LUNAR_COPY = new Map<string, LunarCopy>();

function parseLunarCopy(packed: string): LunarCopy | undefined {
  const p = packed.split('|');
  if (p.length !== 26) return undefined;
  return {
    systemTitle: p[0], sites: p[1], back: p[2], apolloLabel: p[3], apolloEmpty: p[4],
    apolloPrefix: p[5], source: p[6], exit: p[7], pair: p[8], orbit: p[9], moon: p[10],
    earlier: p[11], later: p[12], noteBase: p[13], noteHint: p[14], locale: p[15],
    readout: p[16], compact: p[17],
    phases: [p[18], p[19], p[20], p[21], p[22], p[23], p[24], p[25]],
  };
}

export function getLunarCopy(lang: Lang): LunarCopy {
  const builtIn = LUNAR_CORE[lang];
  if (builtIn) return builtIn;
  const cached = PARSED_LUNAR_COPY.get(lang);
  if (cached) return cached;
  const packed = getLunarLocalePacked(lang);
  if (packed) {
    const parsed = parseLunarCopy(packed);
    if (parsed) {
      PARSED_LUNAR_COPY.set(lang, parsed);
      return parsed;
    }
  }
  return LUNAR_CORE.en!;
}

export function formatApolloSiteLabel(mission: number, lang: Lang): string {
  return getLunarCopy(lang).apolloLabel.replace('{mission}', String(mission));
}

export function formatApolloLocationCopy(site: readonly [number, number, number] | undefined, lang: Lang): string {
  const copy = getLunarCopy(lang);
  if (!site) return copy.apolloEmpty;
  const lat = `${Math.abs(site[1])}°${site[1] < 0 ? 'S' : 'N'}`;
  const lon = `${Math.abs(site[2])}°${site[2] < 0 ? 'W' : 'E'}`;
  return `${copy.apolloPrefix.replace('{mission}', String(site[0]))} · ${lat} ${lon}`;
}

export function formatLunarNoteCopy(mode: string, mapOn: boolean, lang: Lang): string {
  const copy = getLunarCopy(lang);
  return mode === 'moon' || mapOn ? copy.noteBase : copy.noteBase + copy.noteHint;
}

export function lunarPhaseIndex(elongationDeg: number): number {
  const normalized = ((elongationDeg % 360) + 360) % 360;
  return Math.floor((normalized + 22.5) / 45) % 8;
}

export function formatLunarReadoutCopy(
  lunar: Pick<LunarSystem, 'elongationDeg' | 'moonDistanceKm' | 'illumination'>,
  lang: Lang,
): { phaseName: string; distance: string; illumination: number; readout: string; compact: string } {
  const copy = getLunarCopy(lang);
  const idx = lunarPhaseIndex(lunar.elongationDeg);
  const phaseName = copy.phases[idx];
  const distance = Math.round(lunar.moonDistanceKm).toLocaleString(copy.locale);
  const illumination = Math.round(lunar.illumination * 100);
  const fill = (tpl: string) => tpl
    .replace('{distance}', distance)
    .replace('{phase}', phaseName)
    .replace('{lit}', String(illumination));
  return { phaseName, distance, illumination, readout: fill(copy.readout), compact: fill(copy.compact) };
}
