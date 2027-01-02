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
