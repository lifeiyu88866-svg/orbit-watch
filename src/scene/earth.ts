import type { Feed, FeedPoint } from '../data/point-feeds';
import type { Radar } from './radar';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';

import { frameModel, loadModel, planetGeometry, spacecraftModelFor, type SpacecraftId, type ModelAssetId } from './model-library';
import { imageTileUrl, mercatorPixel, metresPerPixel, pixelLatLon, runTileQueue, tileImage, TILE_SIZE, wrapTileX } from './imagery-tiles';
import type { GeoPoint } from '../types';
import { EARTH_RADIUS_KM, adaptivePixelRatio, footprintRing, isVisibleFromCamera, latLonAltToScene } from '../orbit/geo';
import type { LunarSystem } from '../orbit/lunar-system';
import { shellColor } from '../orbit/shells';
import { createCooldownGate } from '../data/retry';

let smaaModulePromise: Promise<typeof import('three/addons/postprocessing/SMAAPass.js')> | null = null;
function loadSmaaPass(): Promise<typeof import('three/addons/postprocessing/SMAAPass.js')> {
  if (!smaaModulePromise) {
    smaaModulePromise = import('three/addons/postprocessing/SMAAPass.js').catch((error) => {
      smaaModulePromise = null;
      throw error;
    });
  }
  return smaaModulePromise;
}

export interface Marker {
  id: number;
  lat: number;
  lon: number;
  altKm: number;
  role: 'iss' | 'selected' | 'sat';
  selected: boolean;
  name?: string;
}

export interface TrackSet {
  ellipse: GeoPoint[];
  ground: GeoPoint[][];
  footprintLat: number;
  footprintLon: number;
  footprintAltKm: number;
}

export type LunarView = 'globe' | 'pair' | 'moon' | 'orbit';

const EARTH_VS = `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const EARTH_FS = `
  uniform sampler2D dayMap;
  uniform sampler2D nightMap;
  uniform vec3 sunDirection;
  uniform vec3 cameraPos;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vWorld;
  void main() {
    vec3 normal = normalize(vNormalW);
    float light = dot(normal, normalize(sunDirection));
    float dayMix = smoothstep(-0.12, 0.28, light);
    vec3 dayCol = texture2D(dayMap, vUv).rgb;
    vec3 nightCol = texture2D(nightMap, vUv).rgb;
    nightCol *= vec3(0.55, 0.82, 1.35) * 1.7;
    vec3 color = mix(nightCol, dayCol, dayMix);
    float terminator = exp(-8.0 * abs(light));
    color += vec3(0.30, 0.13, 0.05) * terminator * 0.55 + vec3(0.05, 0.16, 0.28) * terminator * 0.6;
    vec3 viewDir = normalize(cameraPos - vWorld);
    float ocean = smoothstep(0.02, 0.16, dayCol.b - max(dayCol.r, dayCol.g));
    vec3 halfDir = normalize(viewDir + normalize(sunDirection));
    float glint = pow(max(dot(normal, halfDir), 0.0), 90.0) * ocean * dayMix;
    color += vec3(1.0, 0.95, 0.85) * glint * 0.55;
    float rim = pow(1.0 - max(dot(normal, viewDir), 0.0), 3.2);
    color += vec3(0.10, 0.28, 0.45) * rim * 0.35;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const ATMOS_VS = `
  varying vec3 vNormalW;
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const ATMOS_FS = `
  uniform vec3 cameraPos;
  varying vec3 vNormalW;
  varying vec3 vWorld;
  void main() {
    vec3 normal = normalize(vNormalW);
    vec3 viewDir = normalize(cameraPos - vWorld);
    float fresnel = pow(1.0 - abs(dot(normal, viewDir)), 3.4);
    float inner = pow(1.0 - abs(dot(normal, viewDir)), 1.6);
    vec3 col = mix(vec3(0.10, 0.35, 0.85), vec3(0.45, 0.75, 1.0), fresnel);
    gl_FragColor = vec4(col, fresnel * 1.05 + inner * 0.10);
  }
`;

const CLOUD_VS = `
  varying vec3 vNormalW;
  varying vec3 vLocal;
  void main() {
    vLocal = position;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CLOUD_FS = `
  uniform vec3 sunDirection;
  uniform float time;
  varying vec3 vNormalW;
  varying vec3 vLocal;
  float hash(vec3 p) {
    return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
  }
  float noise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x),
          mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
          mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
      f.z);
  }
  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 6; i++) {
      v += a * noise(p);
      p = p * 2.03 + vec3(11.3);
      a *= 0.55;
    }
    return v;
  }
  void main() {
    vec3 dir = normalize(vLocal);
    float drift = time * 0.004;
    float c = fbm(dir * 4.2 + vec3(drift, 0.0, drift * 0.6));
    c = c * 0.62 + 0.26 * fbm(dir * 11.0 - vec3(drift * 1.7, 0.0, 0.0))
      + 0.12 * fbm(dir * 26.0 + vec3(0.0, drift * 2.3, 0.0));
    float cover = smoothstep(0.58, 0.86, c);
    float light = dot(normalize(vNormalW), normalize(sunDirection));
    float dayMix = smoothstep(-0.18, 0.30, light);
    float alpha = cover * (0.08 + 0.50 * dayMix);
    vec3 col = mix(vec3(0.35, 0.45, 0.60), vec3(1.02), dayMix);
    gl_FragColor = vec4(col, alpha);
  }
`;

const POINT_VS = `
  attribute float aSize;
  attribute vec3 aColor;
  varying vec3 vColor;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * (120.0 / max(-mv.z, 0.55)), 3.0, 20.0);
  }
`;

const POINT_FS = `
  varying vec3 vColor;
  void main() {
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = length(d) * 2.0;
    if (r > 1.0) discard;
    float core = smoothstep(0.55, 0.18, r);
    float halo = pow(max(1.0 - r, 0.0), 2.4) * 0.55;
    float ring = smoothstep(0.06, 0.0, abs(r - 0.78)) * 0.5;
    float sparkle = pow(max(1.0 - abs(d.x) * 9.0, 0.0), 3.0)
                  + pow(max(1.0 - abs(d.y) * 9.0, 0.0), 3.0);
    sparkle *= pow(max(1.0 - r, 0.0), 1.6) * 0.8;
    vec3 col = mix(vColor, vec3(1.0), core * 0.65 + sparkle * 0.4);
    gl_FragColor = vec4(col, clamp(core + halo + ring + sparkle, 0.0, 1.0));
  }
`;

function vec3(lat: number, lon: number, altKm: number, hug = false): THREE.Vector3 {
  const v = latLonAltToScene(lat, lon, hug ? 0 : altKm, hug ? 1.004 : 1);
  return new THREE.Vector3(v.x, v.y, v.z);
}

function makeLine(points: GeoPoint[], color: number, hug: boolean, opacity: number, dashed: boolean): THREE.Line {
  const positions = new Float32Array(points.length * 3);
  points.forEach((point, index) => {
    const v = vec3(point.lat, point.lon, point.altKm, hug);
    positions[index * 3] = v.x;
    positions[index * 3 + 1] = v.y;
    positions[index * 3 + 2] = v.z;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = dashed
    ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: 0.018, gapSize: 0.012 })
    : new THREE.LineBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  const line = new THREE.Line(geometry, material);
  if (dashed) line.computeLineDistances();
  const glow = new THREE.Line(geometry, new THREE.LineBasicMaterial({
    color, transparent: true, opacity: opacity * 0.22,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow.scale.setScalar(1.0015);
  line.add(glow);
  return line;
}

function disposeLine(line: THREE.Line | null): void {
  if (!line) return;
  line.geometry.dispose();
  const material = line.material;
  if (Array.isArray(material)) material.forEach((item) => item.dispose());
  else material.dispose();
}

function panelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#16386e';
  ctx.fillRect(0, 0, 256, 128);
  for (let x = 0; x < 256; x += 16) {
    for (let y = 0; y < 128; y += 16) {
      const grad = ctx.createLinearGradient(x, y, x + 16, y + 16);
      grad.addColorStop(0, '#2a5fae');
      grad.addColorStop(0.5, '#1c4f9e');
      grad.addColorStop(1, '#123a7a');
      ctx.fillStyle = grad;
      ctx.fillRect(x + 1, y + 1, 14, 14);
    }
  }
  ctx.strokeStyle = 'rgba(190,220,255,0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 254, 126);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function foilTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#c9932f';
  ctx.fillRect(0, 0, 128, 128);
  const rand = mulberry32(42);
  for (let i = 0; i < 260; i += 1) {
    const shade = 150 + Math.floor(rand() * 105);
    ctx.fillStyle = `rgba(${shade},${Math.floor(shade * 0.72)},40,0.5)`;
    ctx.beginPath();
    const x = rand() * 128;
    const y = rand() * 128;
    ctx.moveTo(x, y);
    ctx.lineTo(x + rand() * 22 - 11, y + rand() * 22 - 11);
    ctx.lineTo(x + rand() * 22 - 11, y + rand() * 22 - 11);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}


export function shouldLoadSpacecraftModel(modelsReady: boolean, highQuality: boolean): boolean {
  return modelsReady || highQuality;
}

/** Adaptive post-processing tiers: keep full EffectComposer + SMAA in high-quality
 *  mode and tier 0; drop SMAA at tier 1 (>45 ms EMA) and bypass EffectComposer
 *  entirely at tier 2 (>90 ms EMA) so struggling/mobile GPUs stay responsive. */
export function postProcessProfile(qualityTier: number, highQuality: boolean): { composer: boolean; smaa: boolean } {
  if (highQuality) return { composer: true, smaa: true };
  return {
    composer: qualityTier < 2,
    smaa: qualityTier < 1,
  };
}

export interface QualityHints {
  saveData?: boolean;
  deviceMemory?: number;
}

/** Start low-memory (<= 2 GB) or data-saver devices at tier 1 (skips 3-pass SMAA
 *  and clouds on boot) while leaving regular desktops at tier 0 (full composer). */
export function initialQualityTier(hints: QualityHints): 0 | 1 {
  if (hints.saveData === true) return 1;
  if (typeof hints.deviceMemory === 'number' && hints.deviceMemory > 0 && hints.deviceMemory <= 2) return 1;
  return 0;
}

/** Hide both procedural cloud layers when the user disables clouds or on tier >= 1. */
export function cloudLayersVisible(cloudsOn: boolean, qualityTier: number): boolean {
  return cloudsOn && qualityTier < 1;
}

interface Disposable {
  dispose: () => void;
}

const TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'bumpMap',
  'specularMap',
  'alphaMap',
] as const;

/** Traverse an Object3D subtree and dispose each unique geometry, material, and
 *  texture exactly once (including textures referenced in ShaderMaterial uniforms). */
export function disposeObjectTree(root: { traverse: (cb: (obj: unknown) => void) => void }): {
  geometries: number;
  materials: number;
  textures: number;
} {
  const geometries = new Set<Disposable>();
  const materials = new Set<Disposable>();
  const textures = new Set<Disposable>();
  const collectTex = (val: unknown) => {
    if (val && typeof val === 'object' && (val as { isTexture?: boolean }).isTexture && typeof (val as Disposable).dispose === 'function') {
      textures.add(val as Disposable);
    }
  };
  const collectMat = (mat: unknown) => {
    if (!mat || typeof mat !== 'object' || typeof (mat as Disposable).dispose !== 'function') return;
    materials.add(mat as Disposable);
    const record = mat as Record<string, unknown>;
    for (const slot of TEXTURE_SLOTS) collectTex(record[slot]);
    const uniforms = record.uniforms;
    if (uniforms && typeof uniforms === 'object') {
      for (const entry of Object.values(uniforms as Record<string, { value?: unknown }>)) {
        collectTex(entry?.value);
      }
    }
  };
  root.traverse((obj) => {
    if (!obj || typeof obj !== 'object') return;
    const node = obj as { geometry?: unknown; material?: unknown };
    if (node.geometry && typeof node.geometry === 'object' && typeof (node.geometry as Disposable).dispose === 'function') {
      geometries.add(node.geometry as Disposable);
    }
    if (Array.isArray(node.material)) node.material.forEach(collectMat);
    else collectMat(node.material);
  });
  for (const tex of textures) tex.dispose();
  for (const mat of materials) mat.dispose();
  for (const geom of geometries) geom.dispose();
  return { geometries: geometries.size, materials: materials.size, textures: textures.size };
}

function readQualityHints(): QualityHints {
  const nav = typeof navigator !== 'undefined'
    ? (navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number })
    : undefined;
  return {
    saveData: nav?.connection?.saveData,
    deviceMemory: nav?.deviceMemory,
  };
}

/** Procedural Moon: displaced sphere geometry, no photo texture.
 *  Craters are real vertex displacement (bowl + raised rim); maria are
 *  flattened, darkened vertex-colour plains; fine noise adds regolith relief. */
export function buildMoonGeometry(): THREE.BufferGeometry {
  const radius = 1737.4 / EARTH_RADIUS_KM;
  const geometry = new THREE.SphereGeometry(radius, 220, 160);
  const rand = mulberry32(20261213);
  const craterCount = 260;
  const cX = new Float32Array(craterCount);
  const cY = new Float32Array(craterCount);
  const cZ = new Float32Array(craterCount);
  const cInvAng = new Float32Array(craterCount);
  const cCosOuter = new Float32Array(craterCount);
  const cDepth = new Float32Array(craterCount);
  const cOuter = new Float32Array(craterCount);
  for (let i = 0; i < craterCount; i += 1) {
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    const ang = 0.02 + Math.pow(rand(), 2.2) * 0.16;
    const outer = ang * 1.35;
    cX[i] = r * Math.cos(theta);
    cY[i] = u;
    cZ[i] = r * Math.sin(theta);
    cInvAng[i] = 1 / ang;
    cCosOuter[i] = Math.cos(outer);
    cDepth[i] = 0.004 + rand() * 0.012;
    cOuter[i] = outer;
  }
  const mareCount = 14;
  const mX = new Float32Array(mareCount);
  const mY = new Float32Array(mareCount);
  const mZ = new Float32Array(mareCount);
  const mInvAng = new Float32Array(mareCount);
  const mCosAng = new Float32Array(mareCount);
  for (let i = 0; i < mareCount; i += 1) {
    const u = (rand() * 2 - 1) * 0.75;
    const theta = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    const ang = 0.35 + rand() * 0.55;
    mX[i] = r * Math.cos(theta);
    mY[i] = u;
    mZ[i] = r * Math.sin(theta);
    mInvAng[i] = 1 / ang;
    mCosAng[i] = Math.cos(ang);
  }
  // Conservative Y-band buckets (chord |Δy| ≤ great-circle arc outer) keep output identical.
  const BANDS = 32;
  const bands: number[][] = Array.from({ length: BANDS }, () => []);
  for (let i = 0; i < craterCount; i += 1) {
    const b0 = Math.max(0, Math.floor(((cY[i] - cOuter[i]) + 1) * 0.5 * BANDS));
    const b1 = Math.min(BANDS - 1, Math.floor(((cY[i] + cOuter[i]) + 1) * 0.5 * BANDS));
    for (let b = b0; b <= b1; b += 1) bands[b].push(i);
  }
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  const arr = pos.array as Float32Array;
  const colors = new Float32Array(pos.count * 3);
  const base = new THREE.Color(0xc4c8cc);
  const mareCol = new THREE.Color(0x6d7278);
  const br = base.r;
  const bg = base.g;
  const bb = base.b;
  const dr = mareCol.r - br;
  const dg = mareCol.g - bg;
  const db = mareCol.b - bb;
  for (let i = 0; i < pos.count; i += 1) {
    const i3 = i * 3;
    const px = arr[i3];
    const py = arr[i3 + 1];
    const pz = arr[i3 + 2];
    const invLen = 1 / Math.hypot(px, py, pz);
    const vx = px * invLen;
    const vy = py * invLen;
    const vz = pz * invLen;
    let disp = 0;
    let mareMix = 0;
    for (let j = 0; j < mareCount; j += 1) {
      const cosD = vx * mX[j] + vy * mY[j] + vz * mZ[j];
      if (cosD <= mCosAng[j]) continue;
      const d = Math.acos(cosD > 1 ? 1 : cosD < -1 ? -1 : cosD);
      const mix = (1 - d * mInvAng[j]) * 1.6;
      if (mix > mareMix) mareMix = mix > 1 ? 1 : mix;
    }
    const mareScale = 1 - mareMix * 0.6;
    const bi = Math.max(0, Math.min(BANDS - 1, Math.floor((vy + 1) * 0.5 * BANDS)));
    const bucket = bands[bi];
    for (let k = 0; k < bucket.length; k += 1) {
      const j = bucket[k];
      const cosD = vx * cX[j] + vy * cY[j] + vz * cZ[j];
      if (cosD < cCosOuter[j]) continue;
      const d = Math.acos(cosD > 1 ? 1 : cosD < -1 ? -1 : cosD) * cInvAng[j];
      if (d < 1) {
        // Bowl depression with a flat floor.
        disp -= cDepth[j] * (0.55 + 0.45 * Math.cos(d * Math.PI)) * mareScale;
      } else if (d < 1.35) {
        // Raised rim.
        const t = (d - 1) / 0.35;
        disp += cDepth[j] * 0.55 * Math.sin(t * Math.PI) * mareScale;
      }
    }
    // Regolith micro-relief.
    disp += (Math.sin(vx * 90) * Math.sin(vy * 83) * Math.sin(vz * 97)) * 0.0009;
    const rr = radius + disp;
    arr[i3] = vx * rr;
    arr[i3 + 1] = vy * rr;
    arr[i3 + 2] = vz * rr;
    const m85 = mareMix * 0.85;
    const shade = 1 + disp * 6;
    colors[i3] = (br + dr * m85) * shade;
    colors[i3 + 1] = (bg + dg * m85) * shade;
    colors[i3 + 2] = (bb + db * m85) * shade;
  }
  pos.needsUpdate = true;
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function buildSatelliteModel(): THREE.Group {
  const group = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ map: foilTexture(), metalness: 0.75, roughness: 0.42 });
  const silver = new THREE.MeshStandardMaterial({ color: 0xd6e0e8, metalness: 0.92, roughness: 0.22 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x4a5560, metalness: 0.85, roughness: 0.4 });
  const white = new THREE.MeshStandardMaterial({ color: 0xeef2f5, metalness: 0.25, roughness: 0.5 });
  const panelMat = new THREE.MeshStandardMaterial({
    map: panelTexture(), metalness: 0.55, roughness: 0.32,
    emissive: 0x14407e, emissiveIntensity: 0.95, side: THREE.DoubleSide,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.95), gold);
  group.add(body);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.1, 0.6), darkMetal);
  deck.position.y = 0.3;
  group.add(deck);
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.24, 0.75, 24), silver);
  bus.rotation.x = Math.PI / 2;
  bus.position.z = 0.8;
  group.add(bus);
  const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.34, 24, 1, true), darkMetal);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.z = -0.68;
  group.add(nozzle);
  const dish = new THREE.Mesh(new THREE.SphereGeometry(0.46, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2.6), white);
  dish.rotation.x = Math.PI / 2 + Math.PI;
  dish.position.z = 1.32;
  group.add(dish);
  const feedArm = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 6), darkMetal);
  feedArm.rotation.x = Math.PI / 2;
  feedArm.position.z = 1.45;
  group.add(feedArm);
  const feed = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), gold);
  feed.position.z = 1.66;
  group.add(feed);
  const trussGeom = new THREE.CylinderGeometry(0.05, 0.05, 1.15, 8);
  const braceGeom = new THREE.CylinderGeometry(0.018, 0.018, 0.34, 6);
  const panelGeom = new THREE.BoxGeometry(1.55, 0.035, 0.66);
  const frameGeom = new THREE.BoxGeometry(1.59, 0.02, 0.05);
  const radiatorGeom = new THREE.BoxGeometry(0.04, 0.72, 0.5);
  const whipGeom = new THREE.CylinderGeometry(0.008, 0.008, 0.85, 5);
  for (const side of [-1, 1]) {
    const truss = new THREE.Mesh(trussGeom, silver);
    truss.rotation.z = Math.PI / 2;
    truss.position.x = side * 0.82;
    group.add(truss);
    for (let i = 0; i < 3; i += 1) {
      const brace = new THREE.Mesh(braceGeom, darkMetal);
      brace.rotation.z = Math.PI / 2;
      brace.rotation.y = (i / 3) * Math.PI;
      brace.position.x = side * (0.45 + i * 0.36);
      group.add(brace);
    }
    for (const zOff of [-0.36, 0.36]) {
      const panel = new THREE.Mesh(panelGeom, panelMat);
      panel.name = 'panel';
      panel.position.set(side * 2.15, 0, zOff);
      group.add(panel);
      const frame = new THREE.Mesh(frameGeom, silver);
      frame.position.set(side * 2.15, 0, zOff + (zOff > 0 ? 0.35 : -0.35));
      group.add(frame);
    }
    const radiator = new THREE.Mesh(radiatorGeom, white);
    radiator.position.set(side * 0.34, -0.42, -0.1);
    group.add(radiator);
    const whip = new THREE.Mesh(whipGeom, silver);
    whip.position.set(side * 0.22, 0.68, -0.3);
    whip.rotation.z = side * -0.28;
    group.add(whip);
  }
  const rcsGeom = new THREE.ConeGeometry(0.07, 0.16, 10, 1, true);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const rcs = new THREE.Mesh(rcsGeom, darkMetal);
      rcs.position.set(sx * 0.3, sy * 0.3, -0.42);
      rcs.rotation.x = Math.PI / 2;
      group.add(rcs);
    }
  }
  const ringGeom = new THREE.TorusGeometry(0.23, 0.025, 10, 28);
  for (let i = 0; i < 3; i += 1) {
    const ring = new THREE.Mesh(ringGeom, silver);
    ring.position.z = 0.55 + i * 0.28;
    group.add(ring);
  }
  // Fine detail: seams, hinges, dish rim, star tracker, nav light.
  const seamGeom = new THREE.BoxGeometry(0.515, 0.515, 0.025);
  for (let i = 0; i < 4; i += 1) {
    const seam = new THREE.Mesh(seamGeom, darkMetal);
    seam.position.z = -0.36 + i * 0.24;
    group.add(seam);
  }
  const dishRim = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.018, 8, 36), silver);
  dishRim.position.z = 1.32;
  group.add(dishRim);
  const tracker = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.22, 12), darkMetal);
  tracker.position.set(0.18, 0.42, 0.25);
  tracker.rotation.z = -0.5;
  group.add(tracker);
  const trackerLens = new THREE.Mesh(
    new THREE.CircleGeometry(0.055, 16),
    new THREE.MeshBasicMaterial({ color: 0x66ccff }),
  );
  trackerLens.position.set(0.235, 0.515, 0.25);
  trackerLens.rotation.x = -Math.PI / 2;
  trackerLens.rotation.z = -0.5;
  group.add(trackerLens);
  const hingeGeom = new THREE.CylinderGeometry(0.09, 0.09, 0.8, 14);
  const cableGeom = new THREE.CylinderGeometry(0.016, 0.016, 1.5, 6);
  const tipLightGeom = new THREE.SphereGeometry(0.045, 10, 8);
  for (const side of [-1, 1]) {
    const hinge = new THREE.Mesh(hingeGeom, gold);
    hinge.rotation.x = Math.PI / 2;
    hinge.position.x = side * 1.38;
    group.add(hinge);
    const cable = new THREE.Mesh(cableGeom, darkMetal);
    cable.rotation.z = Math.PI / 2;
    cable.position.set(side * 1.15, 0.09, 0);
    group.add(cable);
    const tipLight = new THREE.Mesh(
      tipLightGeom,
      new THREE.MeshBasicMaterial({ color: side > 0 ? 0x33ff88 : 0xff4455 }),
    );
    tipLight.position.set(side * 2.95, 0, 0.36);
    group.add(tipLight);
  }
  // More detail: panel ribs, blanket patches, phased-array tiles.
  const ribGeom = new THREE.BoxGeometry(0.03, 0.045, 0.66);
  const patchGeom = new THREE.BoxGeometry(0.02, 0.3, 0.24);
  for (const side of [-1, 1]) {
    for (const zOff of [-0.36, 0.36]) {
      for (let i = 0; i < 5; i += 1) {
        const rib = new THREE.Mesh(ribGeom, silver);
        rib.position.set(side * (1.5 + i * 0.32), 0, zOff);
        group.add(rib);
      }
    }
    for (let i = 0; i < 3; i += 1) {
      const patch = new THREE.Mesh(patchGeom, i % 2 ? white : darkMetal);
      patch.position.set(side * 0.26, -0.05 + (i % 2) * 0.12, -0.28 + i * 0.28);
      group.add(patch);
    }
  }
  const tileGeom = new THREE.BoxGeometry(0.13, 0.03, 0.13);
  for (let ix = 0; ix < 3; ix += 1) {
    for (let iz = 0; iz < 3; iz += 1) {
      const tile = new THREE.Mesh(tileGeom, darkMetal);
      tile.position.set(-0.16 + ix * 0.16, 0.37, -0.16 + iz * 0.16);
      group.add(tile);
    }
  }
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xff4455 }),
  );
  beacon.name = 'beacon';
  beacon.position.y = 0.42;
  group.add(beacon);
  return group;
}

function sunSprite(): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(256, 256, 0, 256, 256, 256);
  grad.addColorStop(0, 'rgba(255,252,235,1)');
  grad.addColorStop(0.12, 'rgba(255,236,180,0.95)');
  grad.addColorStop(0.35, 'rgba(255,200,110,0.35)');
  grad.addColorStop(1, 'rgba(255,180,80,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
  // corona rays
  ctx.translate(256, 256);
  for (let i = 0; i < 24; i++) {
    ctx.rotate(Math.PI / 12);
    const ray = ctx.createLinearGradient(0, 0, 250, 0);
    ray.addColorStop(0, 'rgba(255,230,170,0.20)');
    ray.addColorStop(1, 'rgba(255,200,110,0)');
    ctx.fillStyle = ray;
    ctx.fillRect(30, -1.5, 220, 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  sprite.scale.setScalar(12);
  return sprite;
}

const MARKER_COLOR_ISS = new THREE.Color('#ffc14a');
const MARKER_COLOR_SELECTED = new THREE.Color('#ffffff');
const MARKER_COLOR_DEFAULT = new THREE.Color('#7eebff');

export class EarthView {
  readonly renderer: THREE.WebGLRenderer;
  readonly dayPreview: Promise<HTMLImageElement | null>;
  readonly controls: OrbitControls;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly labels: CSS2DRenderer;
  private readonly canvas: HTMLCanvasElement;
  private readonly stage: HTMLElement;
  private readonly sunDir = new THREE.Vector3(1, 0.2, 0.4);
  private readonly tempEye = new THREE.Vector3();
  private readonly tempFocusPos = new THREE.Vector3();
  private readonly tempFocusLook = new THREE.Vector3();
  private readonly tempFlyFrom = new THREE.Vector3();
  private readonly tempFlyTo = new THREE.Vector3();
  private readonly earthMat: THREE.ShaderMaterial;
  private readonly earthSurface: THREE.Mesh;
  private earthDetailStarted = false;
  private moonDetailStarted = false;
  private readonly cloudMat: THREE.ShaderMaterial;
  private readonly satModel = new THREE.Group();
  private readonly satFallback = buildSatelliteModel();
  private readonly satAssets = new Map<ModelAssetId, THREE.Group>();
  private readonly satLoading = new Set<ModelAssetId>();
  private readonly satFailed = new Set<ModelAssetId>();
  private activeSatAsset: ModelAssetId | null = null;
  private spacecraftModelsReady = false;
  private readonly moon = new THREE.Mesh(
    buildMoonGeometry(),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, emissive: 0x141a24 }),
  );
  private readonly sunGlow = sunSprite();
  private readonly auroraMats: THREE.ShaderMaterial[] = [];
  private composer: EffectComposer | null = null;
  private smaaPass: SMAAPass | null = null;
  private smaaLoading = false;
  private readonly smaaCooldown = createCooldownGate(15_000);
  private earthStdMat: THREE.MeshStandardMaterial | null = null;
  private earthBaseTex: THREE.Texture | null = null;
  private tileCanvas: HTMLCanvasElement | null = null;
  private tileTex: THREE.CanvasTexture | null = null;
  private tileZoom = -1;
  private tileKeys = new Set<string>();
  private tileCheckAt = 0;
  private patchMesh: THREE.Mesh | null = null;
  private patchKey = '';
  private patchEpoch = 0;
  private patchRetryAt = 0;
  private lunarView: LunarView = 'globe';
  private moonShown = true;
  private moonFrame: number | null = null;
  private readonly earthSystemTag = new CSS2DObject(document.createElement('div'));
  private sunLight: THREE.DirectionalLight | null = null;
  private moonOrbit: THREE.Line | null = null;
  private readonly satPanels: THREE.Object3D[] = [];
  private satBeacon: THREE.Object3D | null = null;
  private cloudMesh!: THREE.Mesh;
  private cloudMesh2!: THREE.Mesh;
  private graticule!: THREE.LineSegments;
  private stars!: THREE.Points;
  setStarsVisible(on: boolean): void {
    this.stars.visible = on;
  }
  setGraticuleVisible(on: boolean): void {
    this.graticule.visible = on;
  }
  private atmosMesh!: THREE.Mesh;
  private qualityTier = 0;
  private highQuality = false;
  private readonly atmosMat: THREE.ShaderMaterial;
  private readonly satGeom = new THREE.BufferGeometry();
  private readonly sats: THREE.Points;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly ground = new THREE.Group();
  private readonly observer = new THREE.Group();
  private readonly issEl = document.createElement('div');
  private readonly selEl = document.createElement('div');
  private readonly cityEl = document.createElement('div');
  private readonly moonEl = document.createElement('div');
  private readonly tileEl = document.createElement('div');
  private readonly issLabel: CSS2DObject;
  private readonly selLabel: CSS2DObject;
  private readonly cityLabel: CSS2DObject;
  private readonly moonLabel: CSS2DObject;
  private readonly tileLabel: CSS2DObject;
  private ellipse: THREE.Line | null = null;
  private footprint: THREE.Line | null = null;
  private historyLine: THREE.Line | null = null;
  private projectionLines: THREE.Line[] = [];
  private nadirPoint: THREE.Points | null = null;
  private readonly compareTracks = new THREE.Group();
  private shellPoints: THREE.Points;
  private shellCount = -1;
  private stationPoints: THREE.Points | null = null;
  private stationIds: number[] = [];
  private maxPixelRatio = 1;
  private pixelRatio = 1;
  private frameEmaMs = 16;
  private lastRenderAt = 0;
  private framesSinceRatioChange = 0;
  private ids: number[] = [];
  private roles: string[] = [];
  private selectedFlags: boolean[] = [];
  private resizeObserver: ResizeObserver;
  private disposed = false;
  private readonly onCanvasDblClick: (event: MouseEvent) => void;

  constructor(canvas: HTMLCanvasElement, labelRoot: HTMLElement) {
    this.canvas = canvas;
    this.stage = canvas.parentElement ?? labelRoot;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.debug.checkShaderErrors = Boolean(import.meta.env?.DEV);
    if (!this.renderer.getContext()) throw new Error('WebGL unavailable');
    this.renderer.setClearColor(0x02040a, 1);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.qualityTier = initialQualityTier(readQualityHints());
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
    this.pixelRatio = this.maxPixelRatio;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.02, 80);
    this.camera.position.set(2.15, 1.05, 2.35);
    // Deep link: ?cam=lat,lon,dist positions the camera (e.g. street view).
    this.onCanvasDblClick = (event: MouseEvent) => {
      if (this.lunarView !== 'globe') return;
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const sphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1);
      const hit = new THREE.Vector3();
      if (this.raycaster.ray.intersectSphere(sphere, hit)) {
        const lat = (Math.asin(hit.y) * 180) / Math.PI;
        const lon = (Math.atan2(-hit.z, hit.x) * 180) / Math.PI;
        this.focus(lat, lon, 1.05);
      }
    };
    this.canvas.addEventListener('dblclick', this.onCanvasDblClick);
    const camParam = new URLSearchParams(window.location.search).get('cam');
    if (camParam) {
      const [latDeg, lonDeg, dist] = camParam.split(',').map(Number);
      if ([latDeg, lonDeg, dist].every(Number.isFinite)) {
        const la = (latDeg * Math.PI) / 180;
        const lo = (lonDeg * Math.PI) / 180;
        this.camera.position.set(
          Math.cos(la) * Math.cos(lo) * dist,
          Math.sin(la) * dist,
          -Math.cos(la) * Math.sin(lo) * dist,
        );
      }
    }
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 1.02;
    this.controls.maxDistance = 8;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.7;
    this.controls.target.set(0, 0, 0);
    this.labels = new CSS2DRenderer();
    this.labels.domElement.style.position = 'absolute';
    this.labels.domElement.style.inset = '0';
    this.labels.domElement.style.pointerEvents = 'none';
    labelRoot.appendChild(this.labels.domElement);

    this.earthMat = new THREE.ShaderMaterial({
      uniforms: {
        dayMap: { value: this.placeholder(0x0c4d86) },
        nightMap: { value: this.placeholder(0x07111c) },
        sunDirection: { value: this.sunDir.clone() },
        cameraPos: { value: this.camera.position.clone() },
      },
      vertexShader: EARTH_VS,
      fragmentShader: EARTH_FS,
    });
    const earth: THREE.Mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), this.earthMat);
    this.scene.add(earth);
    this.earthSurface = earth;
    this.dayPreview = this.loadTextures();

    this.atmosMat = new THREE.ShaderMaterial({
      uniforms: { cameraPos: { value: this.camera.position.clone() } },
      vertexShader: ATMOS_VS,
      fragmentShader: ATMOS_FS,
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.atmosMesh = new THREE.Mesh(new THREE.SphereGeometry(1.045, 96, 64), this.atmosMat);
    this.scene.add(this.atmosMesh);
    // Sunset terminator band.
    const terminator = new THREE.Mesh(
      new THREE.SphereGeometry(1.004, 96, 64),
      new THREE.ShaderMaterial({
        uniforms: { sunDirection: { value: this.sunDir } },
        vertexShader: `varying vec3 vN; void main(){
          vN=normalize(mat3(modelMatrix)*normal);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 sunDirection; varying vec3 vN;
          void main(){ float d=dot(normalize(vN),normalize(sunDirection));
          float band=exp(-pow(d*6.5,2.0));
          vec3 col=mix(vec3(0.85,0.32,0.10),vec3(1.0,0.62,0.25),band);
          gl_FragColor=vec4(col,band*0.34); }`,
        transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.scene.add(terminator);
    // Aurora ovals around both magnetic poles.
    const auroraGeom = new THREE.TorusGeometry(0.34, 0.045, 16, 96);
    const auroraMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform float time; varying vec2 vUv;
        void main(){ float wave=0.55+0.45*sin(vUv.x*44.0+time*0.7);
        float edge=sin(vUv.y*3.14159);
        vec3 col=mix(vec3(0.1,0.9,0.45),vec3(0.45,0.25,0.9),vUv.y);
        gl_FragColor=vec4(col, wave*edge*0.30); }`,
      transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.auroraMats.push(auroraMat);
    for (const sign of [1, -1]) {
      const aurora = new THREE.Mesh(auroraGeom, auroraMat);
      aurora.rotation.x = Math.PI / 2 + sign * 0.18;
      aurora.position.y = sign * 0.94;
      aurora.name = 'aurora';
      this.scene.add(aurora);
    }
    this.cloudMat = new THREE.ShaderMaterial({
      uniforms: {
        sunDirection: { value: this.sunDir.clone() },
        time: { value: 0 },
      },
      vertexShader: CLOUD_VS,
      fragmentShader: CLOUD_FS,
      transparent: true,
      depthWrite: false,
    });
    this.cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(1.009, 160, 120), this.cloudMat);
    const showClouds = cloudLayersVisible(this.cloudsOn, this.qualityTier);
    this.cloudMesh.visible = showClouds;
    this.scene.add(this.cloudMesh);
    const cloud2 = new THREE.Mesh(
      new THREE.SphereGeometry(1.02, 96, 72),
      new THREE.ShaderMaterial({
        uniforms: { sunDirection: { value: this.sunDir }, time: { value: 40 } },
        vertexShader: CLOUD_VS, fragmentShader: CLOUD_FS,
        transparent: true, depthWrite: false, opacity: 0.5,
      }),
    );
    cloud2.name = 'cloud-layer-2';
    cloud2.visible = showClouds;
    this.cloudMesh2 = cloud2;
    this.scene.add(cloud2);
    this.graticule = this.buildGraticule();
    this.scene.add(this.graticule);
    const sunLight = new THREE.DirectionalLight(0xffffff, 2.6);
    sunLight.position.set(5, 2, 3);
    this.sunLight = sunLight;
    this.scene.add(sunLight);
    this.scene.add(new THREE.AmbientLight(0xaabbdd, 0.30));
    this.scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x1a2436, 0.55));
    const earthshine = new THREE.PointLight(0x7fb2e8, 6, 12, 1.6);
    earthshine.position.set(0, 0, 0);
    this.scene.add(earthshine);
    this.satModel.visible = false;
    this.scene.add(this.satModel);
    // Load only the current orbit model; all other assets are requested on demand.
    this.satModel.add(this.satFallback);
    this.satFallback.traverse((child) => {
      if (child.name === 'panel') this.satPanels.push(child);
      if (child.name === 'beacon') this.satBeacon = child;
    });
    this.scene.add(this.moon);
    this.moonOrbit = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x8fb8d8, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    this.moonOrbit.visible = false;
    this.scene.add(this.moonOrbit);
    this.scene.add(this.sunGlow);
    this.stars = this.buildStars();
    this.scene.add(this.stars);

    const pointMat = new THREE.ShaderMaterial({
      uniforms: {},
      vertexShader: POINT_VS,
      fragmentShader: POINT_FS,
      transparent: true,
      depthWrite: false,
    });
    this.satGeom.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    this.satGeom.setAttribute('aSize', new THREE.Float32BufferAttribute([], 1));
    this.satGeom.setAttribute('aColor', new THREE.Float32BufferAttribute([], 3));
    this.sats = new THREE.Points(this.satGeom, pointMat);
    this.scene.add(this.sats);
    const shellGeom = new THREE.BufferGeometry();
    shellGeom.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    shellGeom.setAttribute('aColor', new THREE.Float32BufferAttribute([], 3));
    shellGeom.setAttribute('aSize', new THREE.Float32BufferAttribute([], 1));
    this.shellPoints = new THREE.Points(shellGeom, pointMat.clone());
    this.shellPoints.visible = false;
    this.scene.add(this.shellPoints);
    this.scene.add(this.ground);
    this.scene.add(this.compareTracks);
    this.scene.add(this.observer);
    this.raycaster.params.Points.threshold = 0.05;

    this.issEl.className = 'tag iss-tag';
    this.selEl.className = 'tag sat-tag';
    this.cityEl.className = 'tag city-tag';
    this.issLabel = new CSS2DObject(this.issEl);
    this.selLabel = new CSS2DObject(this.selEl);
    this.cityLabel = new CSS2DObject(this.cityEl);
    this.moonEl.className = 'tag city-tag lunar-moon-tag';
    this.earthSystemTag.element.className = 'tag city-tag lunar-earth-tag';
    this.earthSystemTag.element.textContent = 'Earth · 地球';
    this.earthSystemTag.visible = false;
    this.earthSystemTag.center.set(0.5, 1.6);
    this.scene.add(this.earthSystemTag);
    this.moonEl.textContent = 'Moon · 月球';
    this.moonLabel = new CSS2DObject(this.moonEl);
    this.moonLabel.center.set(0.5, 1.4);
    this.issLabel.center.set(0, 1.05);
    this.selLabel.center.set(0, 1.05);
    this.cityLabel.center.set(0.5, 1.2);
    this.tileEl.className = 'tag city-tag';
    this.tileLabel = new CSS2DObject(this.tileEl);
    this.tileLabel.center.set(0.5, -0.6);
    this.tileEl.style.display = 'none';
    this.scene.add(this.issLabel, this.selLabel, this.cityLabel, this.moonLabel, this.tileLabel);
    this.issEl.style.display = 'none';
    this.selEl.style.display = 'none';
    this.cityEl.style.display = 'none';

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.stage);
    this.resize();
    const enableSpacecraftModels = () => {
      this.spacecraftModelsReady = true;
    };
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number }).requestIdleCallback;
    if (typeof ric === 'function') ric(enableSpacecraftModels, { timeout: 2500 });
    else window.setTimeout(enableSpacecraftModels, 1500);
  }

  private placeholder(color: number): THREE.Texture {
    const data = new Uint8Array([
      (color >> 16) & 255,
      (color >> 8) & 255,
      color & 255,
      255,
    ]);
    const texture = new THREE.DataTexture(data, 1, 1);
    texture.needsUpdate = true;
    texture.colorSpace = THREE.NoColorSpace;
    return texture;
  }

  private loadEarthDetail(): void {
    if (this.earthDetailStarted) return;
    this.earthDetailStarted = true;
    const earth = this.earthSurface;
    // Retain the shader sphere if the terrain asset cannot be loaded.
    void loadModel('earth').then((scene) => {
          const geometry = planetGeometry(scene);
          earth.geometry.dispose();
          earth.geometry = geometry;
          const mat = new THREE.MeshStandardMaterial({
            vertexColors: true, roughness: 0.82, metalness: 0.05,
            emissive: 0x060a12,
          });
          earth.material = mat;
          this.earthStdMat = mat;
          // Night-lights shell: city lights fade in on the dark side.
          new THREE.TextureLoader().load('/textures/earth-night.jpg', (nightTex) => {
            nightTex.colorSpace = THREE.SRGBColorSpace;
            const nightMat = new THREE.ShaderMaterial({
              uniforms: {
                map: { value: nightTex },
                sunDirection: { value: this.sunDir },
              },
              vertexShader: `varying vec2 vUv; varying vec3 vN;
                void main(){ vUv=uv; vN=normalize(mat3(modelMatrix)*normal);
                gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
              fragmentShader: `uniform sampler2D map; uniform vec3 sunDirection;
                varying vec2 vUv; varying vec3 vN;
                void main(){ float d=dot(normalize(vN),normalize(sunDirection));
                float night=1.0-smoothstep(-0.25,0.12,d);
                vec3 c=texture2D(map,vUv).rgb;
                gl_FragColor=vec4(c*2.3, night*0.98); }`,
              transparent: true, depthWrite: false,
              blending: THREE.AdditiveBlending,
            });
            const nightMesh = new THREE.Mesh(earth.geometry, nightMat);
            nightMesh.scale.setScalar(1.003);
            this.scene.add(nightMesh);
          });
          new THREE.TextureLoader().load('/textures/earth-normal.jpg', (normalTex) => {
            mat.normalMap = normalTex;
            mat.normalScale = new THREE.Vector2(0.85, 0.85);
            mat.needsUpdate = true;
          });
          new THREE.TextureLoader().load('/textures/earth-roughness.jpg', (roughTex) => {
            mat.roughnessMap = roughTex;
            mat.roughness = 1.0;
            mat.metalness = 0.12;
            mat.needsUpdate = true;
          });
          new THREE.TextureLoader().load('/textures/earth-day.jpg', (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
            mat.map = tex;
            this.earthBaseTex = tex;
            mat.vertexColors = false;
            mat.needsUpdate = true;
          });
    }).catch(() => { /* keep fallback */ });
  }

  private loadMoonDetail(): void {
    if (this.moonDetailStarted) return;
    this.moonDetailStarted = true;
    // The procedural geometry remains the fallback if this GLB cannot load.
    void loadModel('moon').then((scene) => {
          const geometry = planetGeometry(scene);
          this.moon.geometry.dispose();
          this.moon.geometry = geometry;
          const mat = new THREE.MeshStandardMaterial({
            vertexColors: true, roughness: 0.96, metalness: 0, emissive: 0x0b0e13,
          });
          this.moon.material = mat;
          new THREE.TextureLoader().load('/textures/moon-normal.jpg', (normalTex) => {
            mat.normalMap = normalTex;
            mat.normalScale = new THREE.Vector2(1.1, 1.1);
            mat.needsUpdate = true;
          });
          new THREE.TextureLoader().load('/textures/moon-nasa.jpg', (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
            mat.map = tex;
            mat.vertexColors = false;
            mat.needsUpdate = true;
            this.onMoonReady?.();
          });
    }).catch(() => { /* keep fallback */ });
  }

  private loadTextures() {
    const loader = new THREE.TextureLoader();
    const apply = (url: string, uniform: string, fallbackUrl: string) =>
      loader.loadAsync(url).then(
        (texture) => {
          texture.colorSpace = THREE.NoColorSpace;
          texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
          texture.needsUpdate = true;
          this.earthMat.uniforms[uniform].value = texture;
          return texture.image;
        },
        () => {
          // Repository checkouts may not carry the binary textures; use the
          // same NASA imagery from a public CDN instead of a blank globe.
          loader.load(fallbackUrl, (texture) => {
            texture.colorSpace = THREE.NoColorSpace;
            texture.needsUpdate = true;
            this.earthMat.uniforms[uniform].value = texture;
          });
          return null;
        },
      );
    const day = apply(
      '/textures/earth-day-preview.webp',
      'dayMap',
      'https://unpkg.com/three-globe@2.41.12/example/img/earth-blue-marble.jpg',
    );
    apply(
      '/textures/earth-night-preview.webp',
      'nightMap',
      'https://unpkg.com/three-globe@2.41.12/example/img/earth-night.jpg',
    );
    return day;
  }

  private buildGraticule(): THREE.LineSegments {
    const positions: number[] = [];
    const push = (lat: number, lon: number, lat2: number, lon2: number) => {
      const a = vec3(lat, lon, 0, true);
      const b = vec3(lat2, lon2, 0, true);
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
    };
    for (let lat = -75; lat <= 75; lat += 15) {
      for (let lon = -180; lon < 180; lon += 6) push(lat, lon, lat, lon + 6);
    }
    for (let lon = -180; lon < 180; lon += 15) {
      for (let lat = -90; lat < 90; lat += 6) push(lat, lon, Math.min(90, lat + 6), lon);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    return new THREE.LineSegments(
      geometry,
      new THREE.LineBasicMaterial({ color: 0x6adfff, transparent: true, opacity: 0.22 }),
    );
  }

  private buildStars(): THREE.Points {
    const rand = mulberry32(25544);
    const count = 11000;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const theta = rand() * Math.PI * 2;
      // 45% of stars concentrated in a tilted Milky Way band.
      const phi = i % 20 < 9
        ? Math.PI / 2 + (rand() + rand() + rand() - 1.5) * 0.16
        : Math.acos(2 * rand() - 1);
      const radius = 46;
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.cos(phi) + (i % 20 < 9 ? radius * 0.35 * Math.sin(theta) : 0);
      positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
      const tint = 0.55 + rand() * 0.45;
      const warm = rand() < 0.22;
      colors[i * 3] = tint * (warm ? 1.0 : 0.78);
      colors[i * 3 + 1] = tint * 0.9;
      colors[i * 3 + 2] = tint * (warm ? 0.82 : 1.0);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ size: 0.11, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false }),
    );
  }

  setSun(direction: { x: number; y: number; z: number }): void {
    this.sunDir.set(direction.x, direction.y, direction.z).normalize();
    this.earthMat.uniforms.sunDirection.value.copy(this.sunDir);
    this.cloudMat.uniforms.sunDirection.value.copy(this.sunDir);
  }

  setAutoRotate(on: boolean): void {
    if (this.controls.autoRotate === on) return;
    this.controls.autoRotate = on;
    this.controls.autoRotateSpeed = 0.4;
    if (!on && this.controls.enableDamping) {
      // Flush OrbitControls' damped rotation without jumping to the end of the coast.
      const position = this.camera.position.clone();
      const target = this.controls.target.clone();
      this.controls.enableDamping = false;
      this.controls.update();
      this.controls.enableDamping = true;
      this.camera.position.copy(position);
      this.controls.target.copy(target);
      this.controls.update();
    }
  }

  syncMarkers(markers: Marker[], count = markers.length): void {
    let same = count === this.ids.length;
    if (same) {
      for (let i = 0; i < count; i += 1) {
        const marker = markers[i];
        if (marker.id !== this.ids[i] || marker.role !== this.roles[i] || marker.selected !== this.selectedFlags[i]) {
          same = false;
          break;
        }
      }
    }
    if (!same) this.rebuildMarkers(markers, count);
    const position = this.satGeom.getAttribute('position') as THREE.BufferAttribute;
    const array = position.array as Float32Array;
    let focusSelected: Marker | undefined;
    let focusSelectedIdx = -1;
    let focusIss: Marker | undefined;
    let focusIssIdx = -1;
    for (let i = 0; i < count; i += 1) {
      // Inline latLonAltToScene: this runs for every marker every frame.
      const marker = markers[i];
      const radius = (EARTH_RADIUS_KM + marker.altKm) / EARTH_RADIUS_KM;
      const lat = (marker.lat * Math.PI) / 180;
      const lon = (marker.lon * Math.PI) / 180;
      const cosLat = Math.cos(lat);
      array[i * 3] = cosLat * Math.cos(lon) * radius;
      array[i * 3 + 1] = Math.sin(lat) * radius;
      array[i * 3 + 2] = -cosLat * Math.sin(lon) * radius;
      if (!focusSelected && marker.selected) { focusSelected = marker; focusSelectedIdx = i; }
      if (!focusIss && marker.role === 'iss') { focusIss = marker; focusIssIdx = i; }
    }
    position.needsUpdate = true;
    const focus = focusSelected ?? focusIss;
    const focusIdx = focusSelected ? focusSelectedIdx : focusIssIdx;
    if (focus && this.modelOn && this.lunarView === 'globe') {
      if (shouldLoadSpacecraftModel(this.spacecraftModelsReady, this.highQuality)) {
        this.showSpacecraft(spacecraftModelFor(focus.id, focus.name));
      }
      const lon = (focus.lon * Math.PI) / 180;
      this.tempFocusPos.set(array[focusIdx * 3], array[focusIdx * 3 + 1], array[focusIdx * 3 + 2]);
      this.satModel.visible = true;
      this.satModel.position.copy(this.tempFocusPos);
      this.satModel.up.copy(this.tempFocusPos).normalize();
      this.tempFocusLook.set(
        this.tempFocusPos.x - Math.sin(lon),
        this.tempFocusPos.y,
        this.tempFocusPos.z - Math.cos(lon),
      );
      this.satModel.lookAt(this.tempFocusLook);
    } else {
      this.satModel.visible = false;
    }
  }

  private showSpacecraft(id: SpacecraftId): void {
    const asset: ModelAssetId = id === 'iss' && !this.highQuality ? 'iss-preview' : id;
    if (asset !== this.activeSatAsset) {
      this.activeSatAsset = asset;
      for (const [key, model] of this.satAssets) model.visible = key === asset;
      this.satFallback.visible = !this.satAssets.has(asset);
    }
    if (this.satAssets.has(asset) || this.satLoading.has(asset) || this.satFailed.has(asset)) return;
    this.satLoading.add(asset);
    void loadModel(asset).then((scene) => {
      const { wrapper } = frameModel(scene, id === 'iss' || id === 'tiangong' ? 7.6 : 3.4);
      wrapper.name = `${id}-model`;
      wrapper.visible = this.activeSatAsset === asset;
      this.satAssets.set(asset, wrapper);
      this.satModel.add(wrapper);
      if (wrapper.visible) this.satFallback.visible = false;
    }).catch(() => { this.satFailed.add(asset); }).finally(() => { this.satLoading.delete(asset); });
  }

  private rebuildMarkers(markers: Marker[], count = markers.length): void {
    this.ids = new Array<number>(count);
    this.roles = new Array<Marker['role']>(count);
    this.selectedFlags = new Array<boolean>(count);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    for (let index = 0; index < count; index += 1) {
      const marker = markers[index];
      this.ids[index] = marker.id;
      this.roles[index] = marker.role;
      this.selectedFlags[index] = marker.selected;
      const iss = marker.role === 'iss';
      const size = iss && marker.selected ? 0.48 : iss ? 0.36 : marker.selected ? 0.26 : 0.14;
      sizes[index] = size;
      const color = iss ? MARKER_COLOR_ISS : marker.selected ? MARKER_COLOR_SELECTED : MARKER_COLOR_DEFAULT;
      colors[index * 3] = color.r;
      colors[index * 3 + 1] = color.g;
      colors[index * 3 + 2] = color.b;
    }
    this.satGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.satGeom.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    this.satGeom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  }

  setLabel(which: 'iss' | 'selected', text: string | null, lat?: number, lon?: number, altKm?: number): void {
    const el = which === 'iss' ? this.issEl : this.selEl;
    const label = which === 'iss' ? this.issLabel : this.selLabel;
    if (!text || lat == null || lon == null || altKm == null) {
      if (el.style.display !== 'none') el.style.display = 'none';
      return;
    }
    if (el.style.display !== 'block') el.style.display = 'block';
    if (el.textContent !== text) el.textContent = text;
    const v = vec3(lat, lon, altKm);
    label.position.set(v.x, v.y, v.z);
  }

  setTracks(tracks: TrackSet | null): void {
    if (this.ellipse) {
      this.scene.remove(this.ellipse);
      disposeLine(this.ellipse);
      this.ellipse = null;
    }
    this.clearGroup(this.ground);
    if (this.footprint) {
      this.scene.remove(this.footprint);
      disposeLine(this.footprint);
      this.footprint = null;
    }
    if (!tracks) return;
    if (tracks.ellipse.length > 2) {
      this.ellipse = makeLine(tracks.ellipse, 0x7af4ff, false, 0.95, false);
      this.scene.add(this.ellipse);
    }
    for (const segment of tracks.ground) {
      if (segment.length < 2) continue;
      this.ground.add(makeLine(segment, 0x4d8cff, true, 0.8, false));
    }
    const ring = footprintRing(tracks.footprintLat, tracks.footprintLon, tracks.footprintAltKm);
    if (ring.length > 2) {
      this.footprint = makeLine(ring, 0xb8fbff, true, 0.9, true);
      this.scene.add(this.footprint);
      // Translucent footprint fill (fan from sub-satellite point).
      const center = vec3(tracks.footprintLat, tracks.footprintLon, 0, true);
      const verts: number[] = [];
      for (let i = 0; i < ring.length; i += 1) {
        const a = vec3(ring[i].lat, ring[i].lon, 0, true);
        const b = vec3(ring[(i + 1) % ring.length].lat, ring[(i + 1) % ring.length].lon, 0, true);
        verts.push(center.x, center.y, center.z, a.x, a.y, a.z, b.x, b.y, b.z);
      }
      const fillGeo = new THREE.BufferGeometry();
      fillGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      const fill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({
        color: 0x3fa8d8, transparent: true, opacity: 0.13,
        side: THREE.DoubleSide, depthWrite: false,
      }));
      fill.name = 'footprint-fill';
      this.ground.add(fill);
    }
  }

  setObserver(place: { lat: number; lon: number; label: string } | null, radiusKm: number | null): void {
    this.clearGroup(this.observer);
    if (!place) {
      this.cityEl.style.display = 'none';
      return;
    }
    const bottom = vec3(place.lat, place.lon, 0, true);
    const top = vec3(place.lat, place.lon, 220);
    const geometry = new THREE.BufferGeometry().setFromPoints([bottom, top]);
    this.observer.add(new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0xffd36a })));
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.012, 0.024, 40),
      new THREE.MeshBasicMaterial({ color: 0xffd36a, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }),
    );
    const normal = bottom.clone().normalize();
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    ring.position.copy(normal).multiplyScalar(1.006);
    this.observer.add(ring);
    const ring2 = new THREE.Mesh(
      new THREE.RingGeometry(0.03, 0.037, 48),
      new THREE.MeshBasicMaterial({ color: 0xffd36a, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }),
    );
    ring2.quaternion.copy(ring.quaternion);
    ring2.position.copy(normal).multiplyScalar(1.006);
    this.observer.add(ring2);
    const pin = new THREE.Mesh(
      new THREE.ConeGeometry(0.014, 0.05, 24),
      new THREE.MeshStandardMaterial({ color: 0xffd36a, emissive: 0x664d00, roughness: 0.35 }),
    );
    pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    pin.position.copy(normal).multiplyScalar(1.045);
    this.observer.add(pin);
    const pinBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.013, 24, 16),
      new THREE.MeshStandardMaterial({ color: 0xfff2c4, emissive: 0x886600, roughness: 0.25 }),
    );
    pinBall.position.copy(normal).multiplyScalar(1.075);
    this.observer.add(pinBall);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.002, 0.016, 0.16, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffd36a, transparent: true, opacity: 0.16,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    beam.position.copy(normal).multiplyScalar(1.085);
    this.observer.add(beam);
    if (radiusKm && radiusKm > 0) {
      const pts = groundCirclePoints(place.lat, place.lon, radiusKm);
      this.observer.add(makeLine(pts, 0xffd36a, true, 0.85, false));
    }
    this.cityEl.style.display = 'block';
    this.cityEl.textContent = place.label;
    this.cityLabel.position.copy(top);
  }

  setShellPositions(xyz: Float32Array, incl: Float32Array): void {
    const count = Math.min(incl.length, Math.floor(xyz.length / 3));
    const geometry = this.shellPoints.geometry;
    if (count !== this.shellCount) {
      this.shellCount = count;
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      for (let i = 0; i < count; i += 1) {
        const tint = shellColor(incl[i] ?? 0);
        colors[i * 3] = tint[0];
        colors[i * 3 + 1] = tint[1];
        colors[i * 3 + 2] = tint[2];
        sizes[i] = 0.08;
      }
      geometry.setAttribute('position', new THREE.BufferAttribute(xyz.slice(0, count * 3), 3));
      geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
      geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
    } else if (count > 0) {
      const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
      (positions.array as Float32Array).set(xyz.subarray(0, count * 3));
      positions.needsUpdate = true;
    }
    this.shellPoints.visible = count > 0;
    this.shellPoints.frustumCulled = false;
  }

  syncShell(lat: Float32Array, lon: Float32Array, alt: Float32Array, ready: Uint8Array, incl: Float32Array): void {
    let count = 0;
    for (let i = 0; i < ready.length; i += 1) if (ready[i]) count += 1;
    const geometry = this.shellPoints.geometry;
    if (count !== this.shellCount) {
      this.shellCount = count;
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      let write = 0;
      for (let i = 0; i < ready.length; i += 1) {
        if (!ready[i]) continue;
        const tint = shellColor(incl[i] ?? 0);
        colors[write * 3] = tint[0];
        colors[write * 3 + 1] = tint[1];
        colors[write * 3 + 2] = tint[2];
        sizes[write] = 0.08;
        const v = latLonAltToScene(lat[i], lon[i], alt[i]);
        positions[write * 3] = v.x;
        positions[write * 3 + 1] = v.y;
        positions[write * 3 + 2] = v.z;
        write += 1;
      }
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
      geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    } else if (count > 0) {
      const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
      const array = positions.array as Float32Array;
      let write = 0;
      for (let i = 0; i < ready.length; i += 1) {
        if (!ready[i]) continue;
        const v = latLonAltToScene(lat[i], lon[i], alt[i]);
        array[write * 3] = v.x;
        array[write * 3 + 1] = v.y;
        array[write * 3 + 2] = v.z;
        write += 1;
      }
      positions.needsUpdate = true;
    }
    this.shellPoints.visible = count > 0;
  }

  setStations(stations: { id: number; lat: number; lon: number; online: boolean }[] | null): void {
    if (this.stationPoints) {
      this.scene.remove(this.stationPoints);
      this.stationPoints.geometry.dispose();
      const material = this.stationPoints.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else material.dispose();
      this.stationPoints = null;
    }
    this.stationIds = [];
    if (!stations?.length) return;
    this.stationIds = stations.map((station) => station.id);
    const positions = new Float32Array(stations.length * 3);
    const colors = new Float32Array(stations.length * 3);
    stations.forEach((station, index) => {
      const v = latLonAltToScene(station.lat, station.lon, 0, 1.008);
      positions[index * 3] = v.x;
      positions[index * 3 + 1] = v.y;
      positions[index * 3 + 2] = v.z;
      const color = station.online ? [0.78, 1, 0.42] : [0.35, 0.48, 0.32];
      colors[index * 3] = color[0];
      colors[index * 3 + 1] = color[1];
      colors[index * 3 + 2] = color[2];
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.2);
    this.stationPoints = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ size: 0.042, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false }),
    );
    this.stationPoints.frustumCulled = false;
    this.scene.add(this.stationPoints);
    // 3D dish antennas at each ground station.
    const dish = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.011, 0.014, 20, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0xdfe9f2, metalness: 0.55, roughness: 0.4,
        emissive: 0x2a4a22, side: THREE.DoubleSide,
      }),
      stations.length,
    );
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    stations.forEach((station, index) => {
      const raw = latLonAltToScene(station.lat, station.lon, 0, 1.012);
      const v = new THREE.Vector3(raw.x, raw.y, raw.z);
      quaternion.setFromUnitVectors(up, v.clone().normalize());
      matrix.compose(v, quaternion, new THREE.Vector3(1, 1, 1));
      dish.setMatrixAt(index, matrix);
    });
    dish.instanceMatrix.needsUpdate = true;
    dish.frustumCulled = false;
    this.stationPoints.add(dish);
  }

  pickStation(clientX: number, clientY: number): number | null {
    if (!this.stationPoints) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const previous = this.raycaster.params.Points.threshold;
    this.raycaster.params.Points.threshold = 0.03;
    const hits = this.raycaster.intersectObject(this.stationPoints);
    this.raycaster.params.Points.threshold = previous;
    const positions = this.stationPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (const hit of hits) {
      if (hit.index == null) continue;
      const point = { x: positions.getX(hit.index), y: positions.getY(hit.index), z: positions.getZ(hit.index) };
      if (!isVisibleFromCamera(point, this.camera.position)) continue;
      return this.stationIds[hit.index] ?? null;
    }
    return null;
  }

  setGroundProjection(segments: GeoPoint[][], nadir: GeoPoint | null): void {
    for (const line of this.projectionLines) {
      this.scene.remove(line);
      disposeLine(line);
    }
    this.projectionLines = [];
    if (this.nadirPoint) {
      this.scene.remove(this.nadirPoint);
      this.nadirPoint.geometry.dispose();
      const material = this.nadirPoint.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else material.dispose();
      this.nadirPoint = null;
    }
    for (const segment of segments) {
      if (segment.length < 2) continue;
      const line = makeLine(segment, 0xffe08a, true, 0.95, false);
      this.projectionLines.push(line);
      this.scene.add(line);
    }
    if (!nadir) return;
    const position = vec3(nadir.lat, nadir.lon, 0, true);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([position.x, position.y, position.z], 3));
    this.nadirPoint = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ color: 0xffe08a, size: 0.04, transparent: true, opacity: 0.95, depthWrite: false }),
    );
    this.scene.add(this.nadirPoint);
  }

  setCompareTracks(tracks: { color: number; segments: GeoPoint[][] }[]): void {
    this.clearGroup(this.compareTracks);
    for (const track of tracks) {
      for (const segment of track.segments) {
        if (segment.length < 2) continue;
        this.compareTracks.add(makeLine(segment, track.color, true, 0.9, true));
      }
    }
  }

  setHistory(points: GeoPoint[] | null): void {
    if (this.historyLine) {
      this.scene.remove(this.historyLine);
      disposeLine(this.historyLine);
      this.historyLine = null;
    }
    if (!points || points.length < 2) return;
    this.historyLine = makeLine(points, 0xff6eb4, false, 0.9, false);
    this.scene.add(this.historyLine);
  }

  focus(lat: number, lon: number, dist = 2.4): void {
    if (this.lunarView !== 'globe') this.setLunarView('globe');
    const v = vec3(lat, lon, 0);
    const len = Math.hypot(v.x, v.y, v.z) || 1;
    this.flyFrom = this.camera.position.clone();
    this.flyToPos = new THREE.Vector3((v.x / len) * dist, (v.y / len) * dist, (v.z / len) * dist);
    this.flyStart = performance.now();
    this.controls.target.set(0, 0, 0);
  }

  setLabelsVisible(on: boolean): void {
    this.labelsOn = on;
    this.patchKey = '';
  }

  private radar?: Radar;

  setRadar(layer?: Radar): void {
    this.radar?.dispose();
    this.radar = layer;
    if (layer) this.scene.add(layer.mesh);
  }

  private readonly feedPoints: Partial<Record<Feed, THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>>> = {};

  setFeedPoints(key: Feed, points: FeedPoint[] = []): void {
    const old = this.feedPoints[key];
    if (old) {
      this.scene.remove(old);
      old.geometry.dispose();
      old.material.dispose();
      delete this.feedPoints[key];
    }
    if (!points.length) return;
    const flight = key === 'flights', quake = key === 'quakes';
    const positions = new Float32Array(points.length * 3);
    const colors = flight ? null : new Float32Array(positions.length);
    points.forEach(([lon, lat, value], i) => {
      const r = flight ? 1.012 + Math.min(0.02, value / 600000) : quake ? 1.008 : 1.03;
      vec3(lat, lon, 0).setLength(r).toArray(positions, i * 3);
      if (quake) {
        colors!.set(value >= 6 ? [1, 0.15, 0.1] : value >= 5.5 ? [1, 0.45, 0.1] : [1, 0.8, 0.25], i * 3);
      } else if (colors) {
        const p = Math.min(1, value / 60);
        colors.set([0.2 + 0.5 * p, 1, 0.45 + 0.4 * p], i * 3);
      }
    });
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    if (colors) geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const layer = new THREE.Points(geom, new THREE.PointsMaterial({
      size: flight ? 0.008 : quake ? 0.018 : 0.02, opacity: flight ? 0.9 : quake ? 0.95 : 0.55,
      color: flight ? 0x7fd4ff : 0xffffff, vertexColors: !!colors, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    layer.frustumCulled = false;
    this.feedPoints[key] = layer;
    this.scene.add(layer);
  }

  getView(): { lat: number; lon: number; dist: number } {
    const dir = this.camera.position.clone().normalize();
    return {
      lat: (Math.asin(dir.y) * 180) / Math.PI,
      lon: (Math.atan2(-dir.z, dir.x) * 180) / Math.PI,
      dist: this.camera.position.length(),
    };
  }

  pick(clientX: number, clientY: number): number | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObject(this.sats);
    const positions = this.satGeom.getAttribute('position') as THREE.BufferAttribute;
    for (const hit of hits) {
      if (hit.index == null) continue;
      const point = { x: positions.getX(hit.index), y: positions.getY(hit.index), z: positions.getZ(hit.index) };
      if (!isVisibleFromCamera(point, this.camera.position)) continue;
      return this.ids[hit.index] ?? null;
    }
    return null;
  }

  resize(): void {
    const width = this.stage.clientWidth;
    const height = this.stage.clientHeight;
    if (width < 2 || height < 2) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.composer?.setSize(width, height);
    this.labels.setSize(width, height);
  }

  private flyFrom: THREE.Vector3 | null = null;
  private flyToPos: THREE.Vector3 | null = null;
  private flyStart = 0;
  labelsOn = true;
  private modelOn = true;
  private cloudsOn = true;
  private atmosOn = true;
  onMoonReady?: () => void;
  get moonReady() { return !!this.moon.material.map; }
  private sitePin?: CSS2DObject;

  clearMoonSite(): void {
    if (!this.sitePin) return;
    this.sitePin.removeFromParent();
    this.sitePin = undefined;
    this.refreshMoonVisibility();
  }

  centerMoonSite(lat: number, east: number): void {
    if (this.lunarView !== 'moon' || !this.moonReady) return;
    this.clearMoonSite();
    // Drain any pan or rotation left by a preceding drag.
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = true;
    // Moon GLB local axes: prime +Z, north +Y, 90°E +X.
    const direction = new THREE.Vector3().setFromSphericalCoords(1,
      THREE.MathUtils.degToRad(90 - lat), THREE.MathUtils.degToRad(east)).applyQuaternion(this.moon.quaternion);
    this.controls.target.copy(this.moon.position);
    this.camera.position.copy(this.moon.position).addScaledVector(direction, .5);
    this.controls.update();

    // Intersect the actual relief once and carry that point with the Moon.
    this.moon.updateMatrixWorld();
    const origin = this.moon.position.clone().add(direction);
    const ray = new THREE.Raycaster(origin, direction.negate());
    const hit = ray.intersectObject(this.moon, false)[0];
    if (!hit) return;
    const pin = new CSS2DObject(document.createElement('div'));
    pin.element.className = 'lunar-site-pin';
    pin.position.copy(this.moon.worldToLocal(hit.point));
    this.moon.add(pin);
    this.sitePin = pin;
  }

  setLunarView(mode: LunarView): void {
    this.clearMoonSite();
    this.lunarView = mode;
    this.flyFrom = this.flyToPos = null;
    this.stage.dataset.lunarView = mode;
    const wide = mode === 'pair' || mode === 'orbit';
    const system = mode !== 'globe';
    this.camera.near = wide ? 0.5 : 0.02;
    this.camera.far = wide ? 1000 : 180;
    this.controls.minDistance = mode === 'moon' ? 0.36 : wide ? 3 : 1.02;
    this.controls.maxDistance = wide ? 800 : mode === 'moon' ? 9 : 8;
    this.camera.updateProjectionMatrix();
    this.earthSystemTag.visible = wide;
    if (this.moonOrbit) this.moonOrbit.visible = wide;
    this.sunGlow.visible = !system;
    this.satModel.visible = false;
    this.refreshMoonVisibility();

    const moon = this.moon.position;
    const radius = moon.length() || 60;
    if (mode === 'moon') {
      this.loadMoonDetail();
      this.controls.target.copy(moon);
      const nearSide = moon.clone().normalize().negate();
      this.camera.position.copy(moon).addScaledVector(nearSide, 1.5).add(new THREE.Vector3(0, .25, 0));
    } else if (wide) {
      const lunarDir = moon.clone().normalize();
      const outside = lunarDir.clone().cross(new THREE.Vector3(0, 1, 0));
      if (outside.lengthSq() < 0.05) outside.set(0, 0, 1);
      outside.normalize().add(new THREE.Vector3(0, mode === 'orbit' ? 1.7 : .28, 0)).normalize();
      const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
      const fittingFov = Math.min(halfFov, Math.atan(Math.tan(halfFov) * this.camera.aspect));
      this.controls.target.copy(moon).multiplyScalar(mode === 'pair' ? .5 : 0);
      const frameRadius = mode === 'pair' ? radius * .54 : Math.max(radius, 65) * 1.02;
      this.camera.position.copy(this.controls.target).addScaledVector(outside, frameRadius / Math.sin(fittingFov));
    } else {
      this.camera.position.set(2.15, 1.05, 2.35);
      this.controls.target.set(0, 0, 0);
    }
    this.camera.up.set(0, 1, 0);
    this.controls.update();
  }

  focusMoon(): void {
    this.setLunarView('moon');
  }

  resetView(): void {
    this.setLunarView('globe');
  }

  private refreshMoonVisibility(): void {
    this.moon.visible = this.moonShown || this.lunarView !== 'globe';
    this.moonLabel.visible = this.moon.visible;
  }

  setMoonVisible(on: boolean): void {
    this.moonShown = on;
    this.refreshMoonVisibility();
  }

  setLunarSystem(system: LunarSystem, frameRotation: number): void {
    const previous = this.moon.position.clone();
    this.moon.position.set(system.moon.x, system.moon.y, system.moon.z);
    this.moon.up.set(system.moonNorth.x, system.moonNorth.y, system.moonNorth.z);
    this.moon.lookAt(this.moon.position.clone().add(new THREE.Vector3(system.moonPrime.x, system.moonPrime.y, system.moonPrime.z)));
    this.moonLabel.position.copy(this.moon.position);
    if (this.lunarView === 'moon' || this.lunarView === 'pair') {
      const shift = this.moon.position.clone().sub(previous).multiplyScalar(this.lunarView === 'pair' ? .5 : 1);
      this.camera.position.add(shift);
      this.controls.target.add(shift);
    }
    if (this.moonOrbit && this.moonFrame != null) {
      this.moonOrbit.rotation.y = this.moonFrame - frameRotation;
    }
    this.setSun(system.sunDirection);
  }

  setLunarOrbit(points: ReadonlyArray<{ x: number; y: number; z: number }>, frameRotation: number): void {
    if (!this.moonOrbit || !points.length) return;
    const geometry = new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(p.x, p.y, p.z)));
    this.moonOrbit.geometry.dispose();
    this.moonOrbit.geometry = geometry;
    this.moonFrame = frameRotation;
    this.moonOrbit.rotation.y = 0;
  }

  setAtmosVisible(on: boolean): void {
    this.atmosOn = on;
    this.atmosMesh.visible = on && this.qualityTier < 2;
  }
  setCloudsVisible(on: boolean): void {
    this.cloudsOn = on;
    const showClouds = cloudLayersVisible(on, this.qualityTier);
    this.cloudMesh.visible = showClouds;
    this.cloudMesh2.visible = showClouds;
  }
  setModelVisible(on: boolean): void {
    this.modelOn = on;
    if (!on) this.satModel.visible = false;
  }

  /** 4K mode: full internal resolution (up to 2x), no adaptive downgrade below 1.5. */
  setQuality(high: boolean): void {
    this.highQuality = high;
    this.maxPixelRatio = high
      ? Math.min((window.devicePixelRatio || 1) * 1.5, 3)
      : Math.min(window.devicePixelRatio || 1, 1.25);
    this.pixelRatio = this.maxPixelRatio;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.qualityTier = high ? 0 : initialQualityTier(readQualityHints());
    const showClouds = cloudLayersVisible(this.cloudsOn, this.qualityTier);
    this.cloudMesh.visible = showClouds;
    this.cloudMesh2.visible = showClouds;
    this.atmosMesh.visible = this.atmosOn && this.qualityTier < 2;
    if (high) this.smaaCooldown.reset();
    if (this.smaaPass) this.smaaPass.enabled = postProcessProfile(this.qualityTier, this.highQuality).smaa;
    this.resize();
  }

  private updateTiles(now: number): void {
    if (now - this.tileCheckAt < 600 || !this.earthStdMat || !this.earthBaseTex) return;
    this.tileCheckAt = now;
    const dist = this.camera.position.length();
    const zoom = dist > 2.6 ? -1 : dist > 2.0 ? 5 : dist > 1.6 ? 6
      : dist > 1.35 ? 7 : dist > 1.18 ? 8 : dist > 1.1 ? 9 : 10;
    if (zoom < 0) {
      if (this.tileZoom >= 0) {
        this.tileZoom = -1;
        this.earthStdMat.map = this.earthBaseTex;
        this.earthStdMat.needsUpdate = true;
      }
      return;
    }
    if (!this.tileCanvas) {
      this.tileCanvas = document.createElement('canvas');
      this.tileCanvas.width = 4096;
      this.tileCanvas.height = 2048;
      this.tileTex = new THREE.CanvasTexture(this.tileCanvas);
      this.tileTex.colorSpace = THREE.SRGBColorSpace;
      this.tileTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    }
    const ctx = this.tileCanvas.getContext('2d');
    if (!ctx || !this.tileTex) return;
    if (zoom !== this.tileZoom) {
      this.tileZoom = zoom;
      this.tileKeys.clear();
      const base = this.earthBaseTex.image as CanvasImageSource;
      ctx.drawImage(base, 0, 0, 4096, 2048);
      this.tileTex.needsUpdate = true;
    }
    if (this.earthStdMat.map !== this.tileTex) {
      this.earthStdMat.map = this.tileTex;
      this.earthStdMat.needsUpdate = true;
    }
    const dir = this.camera.position.clone().normalize();
    const lat = (Math.asin(dir.y) * 180) / Math.PI;
    const lon = (Math.atan2(-dir.z, dir.x) * 180) / Math.PI;
    const n = 2 ** zoom;
    const cx = Math.floor(((lon + 180) / 360) * n);
    const latRad = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
    const cy = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
    const range = Math.min(10, Math.max(3, Math.floor(n / 6)));
    for (let dy = -range; dy <= range; dy += 1) {
      for (let dx = -range; dx <= range; dx += 1) {
        const tx = ((cx + dx) % n + n) % n;
        const ty = cy + dy;
        if (ty < 0 || ty >= n) continue;
        const key = `${zoom}/${ty}/${tx}`;
        if (this.tileKeys.has(key)) continue;
        this.tileKeys.add(key);
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          if (this.tileZoom !== zoom || !this.tileCanvas || !this.tileTex) return;
          const c2 = this.tileCanvas.getContext('2d');
          if (!c2) return;
          const latTop = (Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / n))) * 180) / Math.PI;
          const latBot = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (ty + 1)) / n))) * 180) / Math.PI;
          const px = (tx / n) * 4096;
          const pw = 4096 / n;
          const py = ((90 - latTop) / 180) * 2048;
          const ph = ((latTop - latBot) / 180) * 2048;
          c2.drawImage(img, px, py, pw + 1, ph + 1);
          this.tileTex.needsUpdate = true;
        };
        img.onerror = () => { this.tileKeys.delete(key); };
        img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${ty}/${tx}`;
      }
    }
  }

  private updateStreetPatch(): void {
    const dist = this.camera.position.length();
    if (dist >= 1.14) {
      this.patchKey = '';
      this.patchEpoch += 1;
      if (this.patchMesh) this.patchMesh.visible = false;
      this.tileEl.style.display = 'none';
      return;
    }
    const zoom = dist > 1.10 ? 13 : dist > 1.07 ? 14 : dist > 1.05 ? 15 : dist > 1.04 ? 16 : dist > 1.03 ? 17 : 18;
    const dir = this.camera.position.clone().normalize();
    const lat = THREE.MathUtils.radToDeg(Math.asin(dir.y));
    const lon = THREE.MathUtils.radToDeg(Math.atan2(-dir.z, dir.x));
    const n = 2 ** zoom;
    const pix = mercatorPixel(lat, lon, zoom);
    const cx = Math.floor(pix.x / TILE_SIZE);
    const cy = Math.min(n - 1, Math.max(0, Math.floor(pix.y / TILE_SIZE)));
    const grid = this.highQuality ? 12 : 8;
    const key = `${zoom}/${cy}/${cx}/${grid}/${this.labelsOn}`;
    if (key === this.patchKey && (!this.patchRetryAt || performance.now() < this.patchRetryAt)) return;
    this.patchKey = key;
    this.patchRetryAt = 0;
    const epoch = ++this.patchEpoch;
    const current = () => this.patchEpoch === epoch && this.patchKey === key && this.lunarView === 'globe';
    const canvas = document.createElement('canvas');
    canvas.width = grid * TILE_SIZE;
    canvas.height = grid * TILE_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Unavailable cells remain transparent. The imagery already on Earth
    // shows through while a new close-up patch loads.
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    const centre = pixelLatLon(cx * TILE_SIZE, cy * TILE_SIZE, zoom);
    const cLat = THREE.MathUtils.degToRad(centre.lat);
    const cLon = THREE.MathUtils.degToRad(centre.lon);
    const centreDir = new THREE.Vector3(Math.cos(cLat) * Math.cos(cLon), Math.sin(cLat), -Math.cos(cLat) * Math.sin(cLon));
    const north = new THREE.Vector3(-Math.sin(cLat) * Math.cos(cLon), Math.cos(cLat), Math.sin(cLat) * Math.sin(cLon));
    const east = new THREE.Vector3().crossVectors(north, centreDir).normalize();
    const mPerPixel = metresPerPixel(centre.lat, zoom);
    const size = mPerPixel * TILE_SIZE * grid / (1000 * EARTH_RADIUS_KM);
    let attached = false;
    let uploadTimer: ReturnType<typeof setTimeout> | null = null;
    const redraw = () => {
      if (!attached) {
        if (this.patchMesh) {
          this.scene.remove(this.patchMesh);
          this.patchMesh.geometry.dispose();
          const oldMat = this.patchMesh.material as THREE.MeshBasicMaterial;
          oldMat.map?.dispose();
          oldMat.dispose();
        }
        this.patchMesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size),
          new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
        this.patchMesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(east, north, centreDir));
        this.patchMesh.position.copy(centreDir).multiplyScalar(1.004);
        this.scene.add(this.patchMesh);
        this.tileEl.textContent = `Esri · z${zoom} · ~${mPerPixel.toFixed(1)} m/px (map scale)`;
        this.tileEl.style.display = '';
        this.tileLabel.position.copy(centreDir).multiplyScalar(1.012);
        tex.needsUpdate = true;
        attached = true;
      } else if (!uploadTimer) {
        uploadTimer = setTimeout(() => {
          uploadTimer = null;
          if (current()) tex.needsUpdate = true;
        }, 110);
      }
    };
    const jobs: { x: number; y: number; dx: number; dy: number }[] = [];
    for (let dy = 0; dy < grid; dy += 1) {
      for (let dx = 0; dx < grid; dx += 1) {
        const x = wrapTileX(cx - grid / 2 + dx, zoom);
        const y = cy - grid / 2 + dy;
        if (y >= 0 && y < n) jobs.push({ x, y, dx, dy });
      }
    }
    jobs.sort((a, b) => (a.dx - grid / 2 + .5) ** 2 + (a.dy - grid / 2 + .5) ** 2
      - (b.dx - grid / 2 + .5) ** 2 - (b.dy - grid / 2 + .5) ** 2);
    const drawn = new Set<(typeof jobs)[number]>();
    void runTileQueue(jobs, 6, current, async (tile) => {
      const image = await tileImage(imageTileUrl('imagery', zoom, tile.x, tile.y), true);
      if (!image || !current()) return;
      ctx.drawImage(image, tile.dx * TILE_SIZE, tile.dy * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      drawn.add(tile);
      redraw();
    }).then(async () => {
      if (!attached) {
        tex.dispose();
        if (current()) this.patchRetryAt = performance.now() + 12_000;
        return;
      }
      if (this.labelsOn && current()) {
        await runTileQueue(jobs.filter((tile) => drawn.has(tile)), 4, current, async (tile) => {
          for (const kind of ['road', 'place'] as const) {
            if (!current()) return;
            const image = await tileImage(imageTileUrl(kind, zoom, tile.x, tile.y), true);
            if (!image || !current()) continue;
            ctx.drawImage(image, tile.dx * TILE_SIZE, tile.dy * TILE_SIZE, TILE_SIZE, TILE_SIZE);
            redraw();
          }
        });
      }
    });
  }

  // Keep time spent behind a dialog out of the adaptive quality estimate.
  resetFrameTiming(): void {
    this.lastRenderAt = 0;
  }

  private ensureSmaaPass(now: number): void {
    if (this.smaaPass || this.smaaLoading || this.disposed || !this.composer || !this.smaaCooldown.canAttempt(now)) return;
    this.smaaLoading = true;
    void loadSmaaPass()
      .then(({ SMAAPass: SmaaPassCtor }) => {
        if (this.disposed || !this.composer || this.smaaPass) return;
        const pass = new SmaaPassCtor();
        pass.enabled = postProcessProfile(this.qualityTier, this.highQuality).smaa;
        this.smaaPass = pass;
        this.composer.addPass(pass);
      })
      .catch(() => {
        this.smaaCooldown.fail();
      })
      .finally(() => {
        this.smaaLoading = false;
      });
  }

  render(): void {
    const now = performance.now();
    if (this.flyFrom && this.flyToPos) {
      const t = Math.min(1, (now - this.flyStart) / 1600);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;
      // Slerp direction, lerp distance: smooth arc over the globe.
      const fromDir = this.tempFlyFrom.copy(this.flyFrom).normalize();
      const toDir = this.tempFlyTo.copy(this.flyToPos).normalize();
      const dir = fromDir.lerp(toDir, ease).normalize();
      const dist = this.flyFrom.length() + (this.flyToPos.length() - this.flyFrom.length()) * ease;
      this.camera.position.copy(dir.multiplyScalar(dist));
      if (Math.abs(dir.y) > 0.92) this.camera.up.set(0, 0, 1);
      else this.camera.up.set(0, 1, 0);
      this.controls.update();
      if (t >= 1) { this.flyFrom = null; this.flyToPos = null; }
    }
    if (this.lastRenderAt > 0) {
      const frameMs = Math.min(250, now - this.lastRenderAt);
      this.frameEmaMs = this.frameEmaMs * 0.92 + frameMs * 0.08;
      this.framesSinceRatioChange += 1;
      if (this.framesSinceRatioChange >= 45) {
        const next = this.highQuality ? this.maxPixelRatio : adaptivePixelRatio(this.pixelRatio, this.frameEmaMs, this.maxPixelRatio);
        const tier = this.highQuality ? 0 : this.frameEmaMs > 90 ? 2 : this.frameEmaMs > 45 ? 1 : this.frameEmaMs < 24 ? 0 : this.qualityTier;
        if (tier !== this.qualityTier) {
          this.qualityTier = tier;
          const showClouds = cloudLayersVisible(this.cloudsOn, tier);
          this.cloudMesh.visible = showClouds;
          this.cloudMesh2.visible = showClouds;
          this.atmosMesh.visible = tier < 2 && this.atmosOn;
          if (this.smaaPass) this.smaaPass.enabled = postProcessProfile(tier, this.highQuality).smaa;
        }
        if (next !== this.pixelRatio) {
          this.pixelRatio = next;
          this.renderer.setPixelRatio(next);
          this.resize();
          this.framesSinceRatioChange = 0;
        }
      }
    }
    this.lastRenderAt = now;
    this.earthMat.uniforms.cameraPos.value.copy(this.camera.position);
    this.atmosMat.uniforms.cameraPos.value.copy(this.camera.position);
    this.cloudMat.uniforms.time.value = now / 1000;
    for (const m of this.auroraMats) m.uniforms.time.value = now / 1000;
    const modelScale = Math.max(0.012, this.camera.position.length() * 0.016);
    this.satModel.scale.setScalar(modelScale);
    const globe = this.lunarView === 'globe';
    if (globe) {
      const near = this.camera.position.length() < 1.12 ? .003 : .02;
      if (this.camera.near !== near) {
        this.camera.near = near;
        this.camera.updateProjectionMatrix();
      }
    }
    if (globe && (this.highQuality || this.camera.position.length() < 2.15)) this.loadEarthDetail();
    this.sats.visible = globe;
    this.shellPoints.visible = globe && this.shellCount > 0;
    this.ground.visible = globe;
    if (!globe && this.patchMesh) {
      this.patchMesh.visible = false;
      this.patchKey = '';
      this.tileEl.style.display = 'none';
    }
    this.compareTracks.visible = globe;
    if (this.ellipse) this.ellipse.visible = globe;
    if (this.footprint) this.footprint.visible = globe;
    if (this.historyLine) this.historyLine.visible = globe;
    if (this.sunLight) this.sunLight.position.copy(this.sunDir).multiplyScalar(175);
    this.sunGlow.position.copy(this.sunDir).multiplyScalar(34);
    const panelTilt = Math.sin(now / 1000 * 0.35) * 0.38;
    for (const panel of this.satPanels) panel.rotation.x = panelTilt;
    if (this.satBeacon) this.satBeacon.visible = Math.floor(now / 700) % 2 === 0;
    this.controls.update();
    // Bloom and vignette obscure the tiny true-scale discs and require
    // full-viewport render passes; bypass them in the Earth–Moon views.
    if (!globe) {
      if (this.sitePin) {
        // CSS labels have no depth test. Withdraw the ring before the limb.
        const site = this.sitePin.position;
        const eye = this.moon.worldToLocal(this.tempEye.copy(this.camera.position)).sub(site).normalize();
        this.sitePin.visible = site.dot(eye) > .2 * site.length();
        this.moonLabel.visible = !this.sitePin.visible;
      }
      // Centre the decorative background on the camera, so zooming out
      // cannot reveal a finite star shell around Earth.
      this.stars.position.copy(this.camera.position);
      this.stars.scale.setScalar(this.lunarView === 'moon' ? 2 : 8);
      this.renderer.render(this.scene, this.camera);
      this.labels.render(this.scene, this.camera);
      return;
    }
    this.stars.position.set(0, 0, 0);
    this.stars.scale.setScalar(1);
    const pp = postProcessProfile(this.qualityTier, this.highQuality);
    this.updateTiles(now);
    if (now - this.tileCheckAt < 50) this.updateStreetPatch();
    if (!pp.composer) {
      this.renderer.render(this.scene, this.camera);
      this.labels.render(this.scene, this.camera);
      return;
    }
    if (!this.composer) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      const bloomW = Math.max(1, Math.floor((this.canvas.clientWidth || 1280) / 2));
      const bloomH = Math.max(1, Math.floor((this.canvas.clientHeight || 800) / 2));
      const bloom = new UnrealBloomPass(
        new THREE.Vector2(bloomW, bloomH),
        0.55, 0.65, 0.82,
      );
      const resizeBloom = bloom.setSize.bind(bloom);
      bloom.setSize = (w: number, h: number) => {
        resizeBloom(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
      };
      this.composer.addPass(bloom);
      const vignette = new ShaderPass({
        uniforms: { tDiffuse: { value: null } },
        vertexShader: `varying vec2 vUv; void main(){ vUv=uv;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
          void main(){ vec4 c=texture2D(tDiffuse,vUv);
          float d=distance(vUv,vec2(0.5));
          c.rgb*=smoothstep(0.95,0.45,d)*0.28+0.72;
          gl_FragColor=c; }`,
      });
      this.composer.addPass(vignette);
    }
    if (pp.smaa && !this.smaaPass) this.ensureSmaaPass(now);
    this.composer.render();
    this.labels.render(this.scene, this.camera);
  }

  private clearGroup(group: THREE.Group): void {
    for (const child of [...group.children]) {
      group.remove(child);
      const mesh = child as THREE.Mesh;
      mesh.geometry?.dispose();
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else material?.dispose();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.moonFrame !== null) {
      cancelAnimationFrame(this.moonFrame);
      this.moonFrame = null;
    }
    this.canvas.removeEventListener('dblclick', this.onCanvasDblClick);
    this.resizeObserver.disconnect();
    this.radar?.dispose();
    this.radar = undefined;
    this.smaaPass?.dispose();
    this.smaaPass = null;
    this.composer?.dispose();
    this.composer = null;
    this.earthBaseTex?.dispose();
    this.earthBaseTex = null;
    this.tileTex?.dispose();
    this.tileTex = null;
    disposeObjectTree(this.scene);
    this.controls.dispose();
    this.renderer.dispose();
  }
}

function groundCirclePoints(lat: number, lon: number, radiusKm: number): GeoPoint[] {
  const ang = radiusKm / 6371.0088;
  const latR = (lat * Math.PI) / 180;
  const lonR = (lon * Math.PI) / 180;
  const points: GeoPoint[] = [];
  for (let i = 0; i <= 96; i += 1) {
    const bearing = (i / 96) * Math.PI * 2;
    const lat2 = Math.asin(Math.sin(latR) * Math.cos(ang) + Math.cos(latR) * Math.sin(ang) * Math.cos(bearing));
    const lon2 =
      lonR +
      Math.atan2(
        Math.sin(bearing) * Math.sin(ang) * Math.cos(latR),
        Math.cos(ang) - Math.sin(latR) * Math.sin(lat2),
      );
    let deg = (lon2 * 180) / Math.PI;
    while (deg > 180) deg -= 360;
    while (deg < -180) deg += 360;
    points.push({ lat: (lat2 * 180) / Math.PI, lon: deg, altKm: 0 });
  }
  return points;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
