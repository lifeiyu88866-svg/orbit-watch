import type { Omm } from '../types';
import { latLonAltToScene } from './geo';
import { satrecFromOmm, propagateState } from './propagate';
import { gstime, type SatRec } from './sgp4';

let records: SatRec[] = [];

self.onmessage = (event: MessageEvent<{ type: string; omms?: Omm[]; timeMs?: number }>) => {
  const message = event.data;
  if (message.type === 'init') {
    const started = performance.now();
    records = (message.omms ?? []).map((omm) => satrecFromOmm(omm));
    self.postMessage({ type: 'ready', count: records.length, elapsedMs: performance.now() - started });
    return;
  }
  if (message.type === 'propagate') {
    const started = performance.now();
    const date = new Date(message.timeMs ?? Date.now());
    const gmst = gstime(date);
    const count = records.length;
    const lat = new Float32Array(count);
    const lon = new Float32Array(count);
    const alt = new Float32Array(count);
    const xyz = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const state = propagateState(records[i], date, gmst);
      if (!state) {
        lat[i] = Number.NaN;
        lon[i] = Number.NaN;
        alt[i] = Number.NaN;
        continue;
      }
      lat[i] = state.latDeg;
      lon[i] = state.lonDeg;
      alt[i] = state.altKm;
      const scene = latLonAltToScene(state.latDeg, state.lonDeg, state.altKm);
      xyz[i * 3] = scene.x;
      xyz[i * 3 + 1] = scene.y;
      xyz[i * 3 + 2] = scene.z;
    }
    self.postMessage(
      { type: 'positions', timeMs: date.getTime(), elapsedMs: performance.now() - started, count, lat, lon, alt, xyz },
      { transfer: [lat.buffer, lon.buffer, alt.buffer, xyz.buffer] },
    );
  }
};
