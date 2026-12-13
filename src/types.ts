export interface Omm {
  OBJECT_NAME: string;
  OBJECT_ID: string;
  EPOCH: string;
  MEAN_MOTION: number | string;
  ECCENTRICITY: number | string;
  INCLINATION: number | string;
  RA_OF_ASC_NODE: number | string;
  ARG_OF_PERICENTER: number | string;
  MEAN_ANOMALY: number | string;
  NORAD_CAT_ID: number | string;
  BSTAR: number | string;
  MEAN_MOTION_DOT: number | string;
  MEAN_MOTION_DDOT: number | string;
  EPHEMERIS_TYPE?: number | string;
  CLASSIFICATION_TYPE?: string;
  ELEMENT_SET_NO?: number | string;
  REV_AT_EPOCH?: number | string;
  [key: string]: unknown;
}

export type ElementOrigin = 'live' | 'cached' | 'bundled';

export interface SatEntry {
  noradId: number;
  name: string;
  objectId: string;
  group: string;
  omm: Omm;
  epochMs: number;
  origin: ElementOrigin;
  fetchedAt: string | null;
  sourceUrl: string;
}

export interface GeoPoint {
  lat: number;
  lon: number;
  altKm: number;
}

export interface City {
  id: number;
  name: string;
  ascii: string;
  country: string;
  lat: number;
  lon: number;
  pop: number;
  tz: string;
  elev: number;
  aliases: string[];
}

export interface Pass {
  kind: 'pass' | 'continuous' | 'clipped';
  riseMs: number | null;
  riseExact: boolean;
  culminationMs: number;
  setMs: number | null;
  setExact: boolean;
  durationSec: number | null;
  maxElevationDeg: number;
  azimuthDeg: number;
  minGroundKm: number;
  inProgress: boolean;
  /** At culmination: satellite outside Earth's shadow. */
  sunlit: boolean;
  /** At culmination: sun elevation at the observer, degrees. */
  observerSunElDeg: number;
  /** Sunlit while the observer is in civil twilight or darker. Weather excluded. */
  visibleLikely: boolean;
}

export type PassMode = 'sky' | 'region';

export interface LookSample {
  tMs: number;
  elDeg: number;
  azDeg: number;
  groundKm: number;
  rangeKm: number;
  sunlit: boolean;
  observerSunElDeg: number;
}
