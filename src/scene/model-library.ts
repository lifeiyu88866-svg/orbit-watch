import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface ModelInfo {
  id: string;
  en: string;
  zh: string;
  kind: 'reference' | 'representative' | 'planet';
  /** Physical metres per glTF unit; planets are stored normalized for orbit rendering. */
  metresPerUnit: number;
}

export const MODELS = [
  { id: 'iss', en: 'International Space Station', zh: '国际空间站', kind: 'reference', metresPerUnit: 1 },
  { id: 'tiangong', en: 'Tiangong', zh: '中国空间站 · 天宫', kind: 'reference', metresPerUnit: 1 },
  { id: 'hubble', en: 'Hubble Space Telescope', zh: '哈勃空间望远镜', kind: 'reference', metresPerUnit: 1 },
  { id: 'earth', en: 'Earth', zh: '地球', kind: 'planet', metresPerUnit: 6_378_137 },
  { id: 'moon', en: 'Moon', zh: '月球', kind: 'planet', metresPerUnit: 6_378_137 },
  { id: 'starlink', en: 'Starlink · V2 Mini example', zh: '星链 · V2 Mini 示例', kind: 'representative', metresPerUnit: 1 },
  { id: 'navsat', en: 'Navigation satellite', zh: '导航卫星', kind: 'representative', metresPerUnit: 1 },
  { id: 'comsat', en: 'Communications satellite', zh: '通信卫星', kind: 'representative', metresPerUnit: 1 },
  { id: 'weather', en: 'Weather satellite', zh: '气象卫星', kind: 'representative', metresPerUnit: 1 },
  { id: 'eo', en: 'Earth observation satellite', zh: '对地观测卫星', kind: 'representative', metresPerUnit: 1 },
  { id: 'rocket', en: 'Inactive civil upper stage', zh: '退役民用上面级', kind: 'representative', metresPerUnit: 1 },
  { id: 'cubesat', en: '3U CubeSat example', zh: '3U 立方星示例', kind: 'representative', metresPerUnit: 1 },
  { id: 'relay', en: 'Data relay satellite', zh: '数据中继卫星', kind: 'representative', metresPerUnit: 1 },
] as const satisfies readonly ModelInfo[];

export type ModelId = typeof MODELS[number]['id'];
export type SpacecraftId = Exclude<ModelId, 'earth' | 'moon'>;

export function spacecraftModelFor(noradId: number, name = ''): SpacecraftId {
  const upper = name.toUpperCase();
  if (noradId === 25544) return 'iss';
  if (noradId === 48274 || /\bCSS\b|TIANHE/.test(upper)) return 'tiangong';
  if (noradId === 20580 || /\bHST\b|HUBBLE/.test(upper)) return 'hubble';
  if (upper.includes('STARLINK')) return 'starlink';
  if (/\bR\/B\b|\bROCKET\b|\bDEB\b/.test(upper)) return 'rocket';
  if (/GPS|GALILEO|BEIDOU|GLONASS|NAVSTAR|QZSS|IRNSS/.test(upper)) return 'navsat';
  if (/GOES|HIMAWARI|FENGYUN|NOAA|METOP|METEOSAT/.test(upper)) return 'weather';
  if (/LANDSAT|SENTINEL|TERRA|AQUA|WORLDVIEW|GAOFEN|PLEIADES/.test(upper)) return 'eo';
  if (/TDRS|RELAY|EDRS/.test(upper)) return 'relay';
  if (/CUBESAT|FLOCK|LEMUR|DOVE/.test(upper)) return 'cubesat';
  return 'comsat';
}

export type ModelAssetId = ModelId | 'iss-preview';

let loaderTask: Promise<GLTFLoader> | null = null;
const assets = new Map<ModelAssetId, Promise<THREE.Group>>();

function getLoader(): Promise<GLTFLoader> {
  if (!loaderTask) {
    loaderTask = Promise.all([
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/libs/meshopt_decoder.module.js'),
    ])
      .then(([{ GLTFLoader: Loader }, { MeshoptDecoder }]) => new Loader().setMeshoptDecoder(MeshoptDecoder))
      .catch((error) => {
        loaderTask = null;
        throw error;
      });
  }
  return loaderTask;
}

export async function loadModel(id: ModelAssetId): Promise<THREE.Group> {
  let task = assets.get(id);
  if (!task) {
    task = getLoader().then((loader) => loader.loadAsync(`/models/${id}.glb?v=2`)).then(({ scene }) => scene).catch((error) => {
      assets.delete(id);
      throw error;
    });
    assets.set(id, task);
  }
  return (await task).clone(true);
}

/** Scale to a readable display size without changing the stored physical proportions. */
export function frameModel(content: THREE.Object3D, span: number): { wrapper: THREE.Group; size: THREE.Vector3 } {
  const box = new THREE.Box3().setFromObject(content);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const max = Math.max(size.x, size.y, size.z);
  if (!Number.isFinite(max) || max <= 0) throw new Error('Empty model');
  const wrapper = new THREE.Group();
  wrapper.add(content);
  content.position.sub(center);
  wrapper.scale.setScalar(span / max);
  return { wrapper, size };
}

/** Decode positional attributes before applying glTF node transforms (including mesh quantization). */
export function planetGeometry(scene: THREE.Group): THREE.BufferGeometry {
  scene.updateWorldMatrix(true, true);
  const mesh = scene.getObjectByProperty('isMesh', true) as THREE.Mesh<THREE.BufferGeometry> | undefined;
  if (!mesh) throw new Error('No planetary mesh');
  const g = mesh.geometry.clone();
  for (const name of ['position', 'normal', 'tangent']) {
    const original = g.getAttribute(name);
    if (!original) continue;
    const decoded = new Float32Array(original.count * original.itemSize);
    for (let i = 0; i < original.count; i += 1) {
      const at = i * original.itemSize;
      decoded[at] = original.getX(i);
      decoded[at + 1] = original.getY(i);
      decoded[at + 2] = original.getZ(i);
      if (original.itemSize > 3) decoded[at + 3] = original.getW(i);
    }
    g.setAttribute(name, new THREE.BufferAttribute(decoded, original.itemSize));
  }
  return g.applyMatrix4(mesh.matrixWorld);
}
