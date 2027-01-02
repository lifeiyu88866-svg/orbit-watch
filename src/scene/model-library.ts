import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { ModelId, ModelInfo } from './model-catalog';

export type { ModelId, ModelInfo };
export type SpacecraftId = Exclude<ModelId, 'earth' | 'moon' | 'jwst' | 'voyager1' | 'cassini' | 'parker' | 'juno' | 'osirisrex' | 'perseverance' | 'ingenuity' | 'rosetta' | 'insight' | 'chandra' | 'dawn' | 'messenger' | 'magellan' | 'pioneer10' | 'kepler' | 'lro' | 'stardust' | 'ds1' | 'odyssey' | 'ulysses' | 'mgs' | 'clementine' | 'near' | 'themis' | 'ibex' | 'cluster2' | 'maven' | 'sentinel6' | 'cloudsat' | 'aquarius' | 'gateway' | 'icesat2' | 'apollo-soyuz' | 'dsn70' | 'mro' | 'gemini' | 'quikscat' | 'tess' | 'aqua' | 'aura' | 'tdrs' | 'landsat45' | 'dsn34' | 'landsat123' | 'sev' | 'grace' | 'cygnss' | 'acrimsat'>;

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
interface LoadedModelAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}
const assets = new Map<ModelAssetId, Promise<LoadedModelAsset>>();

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

export async function loadModelWithClips(id: ModelAssetId): Promise<LoadedModelAsset> {
  let task = assets.get(id);
  if (!task) {
    task = getLoader()
      .then((loader) => loader.loadAsync(`/models/${id}.glb?v=2`))
      .then(({ scene, animations }) => ({ scene, animations }))
      .catch((error) => {
        assets.delete(id);
        throw error;
      });
    assets.set(id, task);
  }
  const loaded = await task;
  return { scene: loaded.scene.clone(true), animations: loaded.animations };
}

export async function loadModel(id: ModelAssetId): Promise<THREE.Group> {
  return (await loadModelWithClips(id)).scene;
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
