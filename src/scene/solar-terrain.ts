import * as THREE from 'three';
import type { SolarBody, SolarId } from '../orbit/solar-system';

export type TerrainFactor = 0 | 1 | 4;
export const DEFAULT_TERRAIN_FACTOR: TerrainFactor = 4;
export interface PlanetaryTerrain {
  lo: number;
  hi: number;
  source: string;
}
export const SOLAR_TERRAIN: Readonly<Partial<Record<SolarId, PlanetaryTerrain>>> = {
  mars: { lo: -9000, hi: 22000, source: 'NASA MGS / MOLA' },
  mercury: { lo: -6000, hi: 5500, source: 'NASA MESSENGER / USGS' },
};

export function setTerrainFactor(material: THREE.MeshStandardMaterial, terrain: PlanetaryTerrain, radiusKm: number, factor: TerrainFactor) {
  const perMetre = factor / (1000 * radiusKm);
  material.displacementScale = (terrain.hi - terrain.lo) * perMetre;
  material.displacementBias = terrain.lo * perMetre;
  material.normalScale.setScalar(factor);
}

export function applyPlanetTerrain(material: THREE.MeshStandardMaterial, heights: THREE.Texture, slopes: THREE.Texture) {
  // Encoded bytes are linear data. Both longitudinal edges are neighbours.
  for (const map of [heights, slopes]) {
    map.colorSpace = THREE.NoColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.needsUpdate = true;
  }
  material.displacementMap = heights;
  material.normalMap = slopes;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <displacementmap_vertex>', /* glsl */ `
      #ifdef USE_DISPLACEMENTMAP
        vec2 heightBytes = texture2D(displacementMap, vDisplacementMapUv).rg;
        float fraction = dot(heightBytes, vec2(65280.0, 255.0)) / 65535.0;
        transformed += normalize(objectNormal) * (fraction * displacementScale + displacementBias);
      #endif
    `);
  };
  material.customProgramCacheKey = () => 'solar-dem-16bit-v1';
  material.needsUpdate = true;
}

export function terrainLocation(body: SolarBody, latitude: number, longitudeEast: number) {
  const lat = THREE.MathUtils.degToRad(latitude);
  const lon = THREE.MathUtils.degToRad(longitudeEast);
  return new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat) * body.polar / body.radius,
    -Math.cos(lat) * Math.sin(lon));
}
