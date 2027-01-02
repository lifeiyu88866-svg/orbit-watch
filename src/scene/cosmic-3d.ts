import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  COSMIC_DEEP_OBJECTS,
  COSMIC_LAYER_MAX_LY,
  LY_IN_AU,
  cosmicDeepLabels,
  cosmicLayerPosition,
  formatCosmicDistance,
  type CosmicLayerId,
  type CosmicObjectId,
  type OuterSolarScaleMode,
} from '../orbit/cosmic-scale';
import type { Lang } from '../i18n';

export interface Cosmic3DApi {
  localize(lang: Lang): void;
  setLayer(layer: CosmicLayerId): void;
  setScaleMode(mode: OuterSolarScaleMode): void;
  focus(id: CosmicObjectId | null): void;
  dispose(): void;
}

const SPAN = 48;

const PLAY_LABELS: Record<Lang, [string, string]> = {
  en: ['Play', 'Pause'],
  zh: ['播放', '暂停'],
  ja: ['再生', '一時停止'],
  ko: ['재생', '일시정지'],
  ru: ['Пуск', 'Пауза'],
  es: ['Reprod.', 'Pausa'],
  pt: ['Reprod.', 'Pausar'],
  fr: ['Lire', 'Pause'],
};

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeGlowSprite(hex: string, size: number, opacity = 0.92): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.28, hex);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(size, size, 1);
  return sprite;
}

function makeDiffractionSpikeSprite(hex: string, size: number, opacity = 0.85): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const cx = 64;
    const cy = 64;
    const core = ctx.createRadialGradient(cx, cy, 1, cx, cy, 34);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(0.25, hex);
    core.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = core;
    ctx.fillRect(0, 0, 128, 128);
    // Crisp subtle 4-point diffraction spikes (horizontal & vertical)
    for (const [rx, ry] of [[60, 2.2], [2.2, 60]] as const) {
      const grad = rx > ry
        ? ctx.createLinearGradient(cx - rx, cy, cx + rx, cy)
        : ctx.createLinearGradient(cx, cy - ry, cx, cy + ry);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.35, hex);
      grad.addColorStop(0.5, '#ffffff');
      grad.addColorStop(0.65, hex);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(size, size, 1);
  return sprite;
}

function makeRing(radius: number, color: string, opacity: number, segments = 96, dashed = false): THREE.Line {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  const geom = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = dashed
    ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: radius * 0.05, gapSize: radius * 0.035 })
    : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  const line = new THREE.Line(geom, mat);
  if (dashed) line.computeLineDistances();
  return line;
}

function makeVolumetricPointMaterial(additive: boolean, sizeAttenuated = true): THREE.ShaderMaterial {
  const dpr = Math.min(typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1, 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uScale: { value: sizeAttenuated ? 360.0 * dpr : dpr },
      uAtten: { value: sizeAttenuated ? 1.0 : 0.0 },
    },
    vertexShader: `
      attribute vec3 color;
      attribute float aSize;
      attribute float aAlpha;
      varying vec3 vColor;
      varying float vAlpha;
      uniform float uScale;
      uniform float uAtten;
      void main() {
        vColor = color;
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float rawSize = uAtten > 0.5 ? aSize * (uScale / max(-mv.z, 1.5)) : aSize * uScale;
        gl_PointSize = clamp(rawSize, 1.2, 160.0);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
        if (d > 1.0) discard;
        float falloff = exp(-d * d * 2.9) * (1.0 - smoothstep(0.68, 1.0, d));
        gl_FragColor = vec4(vColor, vAlpha * falloff);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  mat.userData.sizeAttenuated = sizeAttenuated;
  return mat;
}

function makeCosmicWebPointMaterial(): THREE.ShaderMaterial {
  const dpr = Math.min(typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1, 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uScale: { value: 360.0 * dpr },
      uTime: { value: 0 },
    },
    vertexShader: `
      attribute vec3 color;
      attribute float aSize;
      attribute float aAlpha;
      attribute float aPhase;
      varying vec3 vColor;
      varying float vAlpha;
      uniform float uScale;
      uniform float uTime;
      void main() {
        float pulse = 0.72 + 0.28 * sin(uTime * 1.15 + aPhase);
        vColor = mix(color, vec3(0.86, 0.94, 1.0), 0.18 * (pulse - 0.72) / 0.28);
        vAlpha = aAlpha * (0.68 + 0.54 * (0.5 + 0.5 * sin(uTime * 1.45 + aPhase * 1.3)));
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float rawSize = aSize * pulse * (uScale / max(-mv.z, 1.5));
        gl_PointSize = clamp(rawSize, 1.4, 160.0);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
        if (d > 1.0) discard;
        float falloff = exp(-d * d * 2.6) * (1.0 - smoothstep(0.66, 1.0, d));
        gl_FragColor = vec4(vColor, vAlpha * falloff);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  mat.userData.sizeAttenuated = true;
  return mat;
}

function makeCosmicFilamentMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      attribute vec3 color;
      attribute float aProg;
      attribute float aPhase;
      varying vec3 vColor;
      varying float vProg;
      varying float vPhase;
      void main() {
        vColor = color;
        vProg = aProg;
        vPhase = aPhase;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vColor;
      varying float vProg;
      varying float vPhase;
      void main() {
        // Traveling luminous wave pulsing along each supercluster filament bridge
        float wave = 0.5 + 0.5 * sin(vProg * 12.56637 - uTime * 2.0 + vPhase);
        float crest = pow(wave, 2.4);
        float alpha = 0.14 + 0.28 * crest;
        vec3 col = mix(vColor, vec3(0.86, 0.94, 1.0), crest * 0.45);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function makeSpiralGalaxy(
  radius: number,
  coreColor: string,
  armColor: string,
  arms: number,
  count: number,
  seed: number,
  opts: {
    barFactor?: number;
    armTwist?: number;
    bulgeRatio?: number;
    knotTint?: string;
    haloOpacity?: number;
    coreOpacity?: number;
    innerCoreOpacity?: number;
    armSpreadScale?: number;
    cloudAlphaScale?: number;
    starAlphaScale?: number;
    dustCountScale?: number;
    dustAlphaScale?: number;
    dustWarmColor?: string;
  } = {},
): THREE.Group {
  const group = new THREE.Group();
  const rng = mulberry32(seed);
  const barFactor = opts.barFactor ?? 0;
  const armTwist = opts.armTwist ?? 2.85;
  const bulgeRatio = opts.bulgeRatio ?? 0.24;
  const armSpreadScale = opts.armSpreadScale ?? 1;
  const cloudAlphaScale = opts.cloudAlphaScale ?? 1;
  const starAlphaScale = opts.starAlphaScale ?? 1;
  const dustCountScale = opts.dustCountScale ?? 1;
  const dustAlphaScale = opts.dustAlphaScale ?? 1;
  const cCore = new THREE.Color(coreColor);
  const cArm = new THREE.Color(armColor);
  const cBlue = new THREE.Color('#9ad1ff');
  const cKnot = new THREE.Color(opts.knotTint ?? '#f472b6');
  const cHalo = new THREE.Color('#2d4d88');
  const tmp = new THREE.Color();
  const gauss = () => ((rng() + rng() + rng()) / 3 - 0.5) * 2.2;

  // Layer 1: Faint outer halo glow + warm golden core sprite
  group.add(makeGlowSprite('#4e78c4', radius * 1.92, opts.haloOpacity ?? 0.12));
  group.add(makeGlowSprite(coreColor, radius * 0.82, opts.coreOpacity ?? 0.48));
  group.add(makeGlowSprite('#fff4dc', radius * 0.28, opts.innerCoreOpacity ?? 0.72));

  // Layer 2: Diffuse volumetric nebula arm ribbons (continuous cloudy luminosity, zero dotted gaps)
  const cloudCount = Math.max(300, Math.floor(count * 0.13));
  const cPos = new Float32Array(cloudCount * 3);
  const cCol = new Float32Array(cloudCount * 3);
  const cSize = new Float32Array(cloudCount);
  const cAlpha = new Float32Array(cloudCount);
  for (let i = 0; i < cloudCount; i++) {
    const rNorm = Math.pow(rng(), 0.72);
    const r = (0.05 + rNorm * 0.88) * radius;
    const arm = i % arms;
    const spin = Math.log(1 + rNorm * 4.2) * armTwist;
    const spread = gauss() * (0.19 + rNorm * 0.24) * armSpreadScale;
    const angle = (arm / arms) * Math.PI * 2 + spin + spread;
    const thick = radius * 0.03 * (1 - rNorm * 0.55);
    cPos[i * 3] = Math.cos(angle) * r;
    cPos[i * 3 + 1] = gauss() * thick;
    cPos[i * 3 + 2] = Math.sin(angle) * r;
    tmp.lerpColors(cCore, cArm, Math.min(1, rNorm * 1.15));
    if (rng() < 0.18 && rNorm > 0.22) tmp.lerp(cKnot, 0.50);
    else if (rNorm > 0.72) tmp.lerp(cHalo, 0.32);
    cCol[i * 3] = tmp.r;
    cCol[i * 3 + 1] = tmp.g;
    cCol[i * 3 + 2] = tmp.b;
    cSize[i] = radius * (0.16 + rng() * 0.18) * (0.72 + rNorm * 0.55);
    cAlpha[i] = (0.05 + 0.07 * Math.exp(-rNorm * 0.85)) * (0.72 + rng() * 0.45) * cloudAlphaScale;
  }
  const cloudGeom = new THREE.BufferGeometry();
  cloudGeom.setAttribute('position', new THREE.BufferAttribute(cPos, 3));
  cloudGeom.setAttribute('color', new THREE.BufferAttribute(cCol, 3));
  cloudGeom.setAttribute('aSize', new THREE.BufferAttribute(cSize, 1));
  cloudGeom.setAttribute('aAlpha', new THREE.BufferAttribute(cAlpha, 1));
  const cloudPts = new THREE.Points(cloudGeom, makeVolumetricPointMaterial(true, true));
  cloudPts.userData.spinRate = 0.048;
  group.add(cloudPts);

  // Layer 3: Warm-dark reddish-brown dust lanes along concave inner spiral edges & backlit outer wisps
  const dustCount = Math.max(180, Math.floor(count * 0.07 * dustCountScale));
  const dPos = new Float32Array(dustCount * 3);
  const dCol = new Float32Array(dustCount * 3);
  const dSize = new Float32Array(dustCount);
  const dAlpha = new Float32Array(dustCount);
  const cDustA = new THREE.Color('#1a0a06');
  const cDustB = new THREE.Color(opts.dustWarmColor ?? '#5b2616');
  const cDustWarm = new THREE.Color('#7a3820');
  for (let i = 0; i < dustCount; i++) {
    const rNorm = 0.14 + Math.pow(rng(), 0.78) * 0.72;
    const r = rNorm * radius;
    const arm = i % arms;
    const isOuterWisp = i % 3 === 0;
    const spin = Math.log(1 + rNorm * 4.2) * armTwist - (isOuterWisp ? 0.09 : 0.16);
    const spread = gauss() * (isOuterWisp ? 0.13 + rNorm * 0.15 : 0.08 + rNorm * 0.10);
    const angle = (arm / arms) * Math.PI * 2 + spin + spread;
    dPos[i * 3] = Math.cos(angle) * r;
    dPos[i * 3 + 1] = gauss() * radius * (isOuterWisp ? 0.020 : 0.013);
    dPos[i * 3 + 2] = Math.sin(angle) * r;
    if (isOuterWisp) tmp.lerpColors(cDustB, cDustWarm, rng() * 0.72);
    else tmp.lerpColors(cDustA, cDustB, rng() * 0.65);
    dCol[i * 3] = tmp.r;
    dCol[i * 3 + 1] = tmp.g;
    dCol[i * 3 + 2] = tmp.b;
    dSize[i] = radius * (isOuterWisp ? 0.11 + rng() * 0.10 : 0.09 + rng() * 0.09);
    dAlpha[i] = (isOuterWisp ? 0.18 + rng() * 0.14 : 0.30 + rng() * 0.20) * dustAlphaScale;
  }
  const dustGeom = new THREE.BufferGeometry();
  dustGeom.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dustGeom.setAttribute('color', new THREE.BufferAttribute(dCol, 3));
  dustGeom.setAttribute('aSize', new THREE.BufferAttribute(dSize, 1));
  dustGeom.setAttribute('aAlpha', new THREE.BufferAttribute(dAlpha, 1));
  const dustPts = new THREE.Points(dustGeom, makeVolumetricPointMaterial(false, true));
  dustPts.userData.spinRate = 0.046;
  group.add(dustPts);

  // Layer 4: Multi-population glowing starfield (golden bulge, blue-white OB clusters, pink H-II knots)
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const alphas = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    if (i < count * bulgeRatio) {
      const u = gauss() * radius * (0.19 + barFactor * 0.13);
      const v = gauss() * radius * (0.13 - barFactor * 0.045);
      const h = gauss() * radius * 0.068 * Math.max(0.35, 1 - Math.abs(u) / (radius * 0.55));
      pos[i * 3] = u;
      pos[i * 3 + 1] = h;
      pos[i * 3 + 2] = v;
      tmp.copy(cCore);
      if (rng() < 0.24) tmp.lerp(new THREE.Color('#fff5e1'), 0.65);
      const bright = 0.72 + rng() * 0.28;
      col[i * 3] = tmp.r * bright;
      col[i * 3 + 1] = tmp.g * bright;
      col[i * 3 + 2] = tmp.b * bright;
      sizes[i] = radius * (0.012 + Math.pow(rng(), 2.2) * 0.032);
      alphas[i] = 0.30 + rng() * 0.48;
    } else {
      const rNorm = Math.pow(rng(), 0.76);
      const r = (0.08 + rNorm * 0.92) * radius;
      const arm = i % arms;
      const spin = Math.log(1 + rNorm * 4.2) * armTwist;
      const roll = rng();
      const isKnot = roll < 0.065 && rNorm > 0.16;
      const isInterArm = roll > 0.80;
      const spread = gauss() * (isKnot ? 0.09 * armSpreadScale : isInterArm ? 0.78 : (0.22 + rNorm * 0.25) * armSpreadScale);
      const angle = (arm / arms) * Math.PI * 2 + spin + spread;
      const thickness = radius * 0.028 * (1 - rNorm * 0.55);
      pos[i * 3] = Math.cos(angle) * r;
      pos[i * 3 + 1] = gauss() * thickness;
      pos[i * 3 + 2] = Math.sin(angle) * r;
      tmp.lerpColors(cCore, cArm, Math.min(1, rNorm * 1.2));
      if (isKnot) tmp.lerp(cKnot, 0.75);
      else if (!isInterArm && rng() < 0.42) tmp.lerp(cBlue, 0.55);
      const fade = 0.34 + 0.66 * Math.exp(-rNorm * 0.9);
      const bright = fade * (isKnot ? 1.0 : isInterArm ? 0.52 : 0.66 + rng() * 0.34);
      col[i * 3] = tmp.r * bright;
      col[i * 3 + 1] = tmp.g * bright;
      col[i * 3 + 2] = tmp.b * bright;
      sizes[i] = radius * (isKnot ? 0.036 + rng() * 0.028 : 0.011 + Math.pow(rng(), 2.3) * 0.026);
      alphas[i] = (isKnot ? 0.58 + rng() * 0.3 : isInterArm ? 0.20 + rng() * 0.18 : 0.28 + rng() * 0.48) * starAlphaScale;
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geom.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  const starPts = new THREE.Points(geom, makeVolumetricPointMaterial(true, true));
  starPts.userData.spinRate = 0.056;
  group.add(starPts);
  return group;
}

function makeCMBTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(W, H);
    const d = img.data;
    const stops: Array<[number, number, number, number]> = [
      [0.00, 12, 26, 62],
      [0.24, 30, 72, 120],
      [0.44, 62, 122, 146],
      [0.58, 174, 162, 122],
      [0.76, 192, 128, 70],
      [1.00, 124, 58, 50],
    ];
    const sampleColor = (t: number): [number, number, number] => {
      const c = Math.max(0, Math.min(1, t));
      for (let i = 0; i < stops.length - 1; i++) {
        const a = stops[i];
        const b = stops[i + 1];
        if (c >= a[0] && c <= b[0]) {
          const f = (c - a[0]) / (b[0] - a[0]);
          return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f];
        }
      }
      return [124, 58, 50];
    };
    const waves: Array<[number, number, number, number, number]> = [
      [2.1, 1.7, 2.3, 0.4, 0.34],
      [3.7, -2.9, 1.9, 1.1, 0.28],
      [-4.3, 3.1, -3.5, 2.3, 0.23],
      [6.1, 5.2, -4.1, 0.9, 0.19],
      [-7.8, -4.7, 6.3, 3.1, 0.15],
      [10.3, -8.1, 7.2, 1.7, 0.12],
      [13.7, 11.4, -9.8, 4.2, 0.09],
      [-18.2, 14.3, 15.6, 2.6, 0.07],
    ];
    for (let y = 0; y < H; y++) {
      const phi = ((y + 0.5) / H) * Math.PI;
      const sp = Math.sin(phi);
      const cp = Math.cos(phi);
      for (let x = 0; x < W; x++) {
        const theta = (x / W) * Math.PI * 2;
        const nx = sp * Math.cos(theta);
        const ny = cp;
        const nz = sp * Math.sin(theta);
        let v = 0;
        for (const [fx, fy, fz, ph, amp] of waves) {
          v += Math.sin(nx * fx + ny * fy + nz * fz + ph + Math.sin(nz * fx * 0.6) * 0.5) * amp;
        }
        const t = 0.5 + v * 0.52;
        const [r, g, b] = sampleColor(t);
        const idx = (y * W + x) * 4;
        d[idx] = r;
        d[idx + 1] = g;
        d[idx + 2] = b;
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function makeCMBShell(radius: number): THREE.Group {
  const group = new THREE.Group();
  const cmbTex = makeCMBTexture();
  // Back bowl renders far CMB horizon behind the luminous cosmic web without muddy overlap
  const backMat = new THREE.MeshBasicMaterial({
    map: cmbTex,
    transparent: true,
    opacity: 0.44,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const backMesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 72, 48), backMat);
  backMesh.userData.cmbDrift = 0.025;
  group.add(backMesh);
  // Delicate front veil with faint Planck fluctuations
  const frontMat = new THREE.MeshBasicMaterial({
    map: cmbTex,
    transparent: true,
    opacity: 0.14,
    side: THREE.FrontSide,
    depthWrite: false,
  });
  const frontMesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 72, 48), frontMat);
  frontMesh.userData.cmbDrift = -0.018;
  group.add(frontMesh);
  // Smooth Fresnel horizon rim glow (replaces rigid wireframe sphere!)
  const rimMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCool: { value: new THREE.Color('#64b5ff') },
      uWarm: { value: new THREE.Color('#f0ae72') },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uCool;
      uniform vec3 uWarm;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndotv = abs(dot(normalize(vNormal), viewDir));
        float fresnel = pow(1.0 - ndotv, 2.7);
        float mixBand = 0.5 + 0.5 * sin(vWorldPos.y * 0.075 + vWorldPos.x * 0.055 + uTime * 1.15);
        float breathe = 0.86 + 0.14 * sin(uTime * 1.8 + vWorldPos.z * 0.08);
        vec3 col = mix(uCool, uWarm, mixBand * 0.72 + 0.14);
        gl_FragColor = vec4(col, fresnel * 0.78 * breathe);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
  });
  const rimMesh = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.012, 72, 48), rimMat);
  rimMesh.userData.rimMat = rimMat;
  group.add(rimMesh);
  return group;
}

function makeBackdropStars(radius: number): THREE.Points {
  const rng = mulberry32(46500);
  const count = 1100;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const alphas = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    const r = radius * (0.9 + rng() * 0.1);
    pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = r * Math.cos(phi);
    pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const t = 0.68 + rng() * 0.32;
    const temp = rng();
    col[i * 3] = t * (temp < 0.25 ? 1.0 : temp > 0.7 ? 0.78 : 0.95);
    col[i * 3 + 1] = t * (temp < 0.25 ? 0.87 : temp > 0.7 ? 0.88 : 0.96);
    col[i * 3 + 2] = t * (temp < 0.25 ? 0.70 : 1.0);
    sizes[i] = 1.6 + Math.pow(rng(), 2.8) * 4.2;
    alphas[i] = 0.32 + rng() * 0.62;
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geom.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  return new THREE.Points(geom, makeVolumetricPointMaterial(false, false));
}

function disposeGroup(group: THREE.Object3D) {
  const seenMaps = new Set<THREE.Texture>();
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshBasicMaterial && m.map && !seenMaps.has(m.map)) {
          seenMaps.add(m.map);
          m.map.dispose();
        }
        m.dispose();
      }
    } else if (obj instanceof THREE.Sprite) {
      obj.material.map?.dispose();
      obj.material.dispose();
    }
  });
}

interface PinEntry {
  id: CosmicObjectId;
  pos: THREE.Vector3;
  distLy: number;
}

function buildLayerScene(layer: CosmicLayerId, mode: OuterSolarScaleMode) {
  const group = new THREE.Group();
  const pins: PinEntry[] = [];
  const twinkleSprites: Array<{ sprite: THREE.Sprite; baseScale: number; baseOpacity: number; phase: number; speed: number; baseColor?: THREE.Color; altColor?: THREE.Color }> = [];
  const galaxies: Array<{ obj: THREE.Object3D; speed: number; sunPin?: { entry: PinEntry; localVec: THREE.Vector3; parent: THREE.Object3D } }> = [];
  let cmbGroup: THREE.Group | null = null;
  let webPts: THREE.Points | null = null;
  let webFilaments: THREE.LineSegments | null = null;
  let tidalArcPts: THREE.Points | null = null;
  let tidalArcLines: THREE.LineSegments | null = null;
  let sgraRingMat: THREE.ShaderMaterial | null = null;
  let sgraHaloMat: THREE.ShaderMaterial | null = null;
  let starSystem: THREE.Group | null = null;
  let starFieldPts: THREE.Points | null = null;
  const starPinAnchors: Array<{ entry: PinEntry; localVec: THREE.Vector3 }> = [];
  const starPulseMats: THREE.ShaderMaterial[] = [];

  if (layer === 'stars') {
    starSystem = new THREE.Group();
    group.add(starSystem);
    for (const r of [12, 24, 36, 48]) {
      starSystem.add(makeRing(r, '#3d6e8f', 0.25, 96, r === 48));
    }
    // Faint blackbody-colored background field stars inside the local interstellar neighborhood
    const rngStars = mulberry32(4246501);
    const fCount = 460;
    const fPos = new Float32Array(fCount * 3);
    const fCol = new Float32Array(fCount * 3);
    const fSize = new Float32Array(fCount);
    const fAlpha = new Float32Array(fCount);
    const fPhase = new Float32Array(fCount);
    for (let i = 0; i < fCount; i++) {
      const r = 10 + Math.cbrt(rngStars()) * 56;
      const theta = rngStars() * Math.PI * 2;
      const flat = rngStars() < 0.55 ? 0.34 : 1.0;
      const phi = Math.acos(Math.max(-1, Math.min(1, (2 * rngStars() - 1) * flat)));
      fPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      fPos[i * 3 + 1] = r * Math.cos(phi);
      fPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      const temp = rngStars();
      if (temp < 0.24) {
        // Cool M/K orange-coral dwarf field stars
        fCol[i * 3] = 1.0; fCol[i * 3 + 1] = 0.62 + rngStars() * 0.22; fCol[i * 3 + 2] = 0.44 + rngStars() * 0.16;
      } else if (temp > 0.72) {
        // Hot A/B blue-white stars
        fCol[i * 3] = 0.72 + rngStars() * 0.18; fCol[i * 3 + 1] = 0.86 + rngStars() * 0.12; fCol[i * 3 + 2] = 1.0;
      } else {
        // Solar G/F cream-gold stars
        fCol[i * 3] = 1.0; fCol[i * 3 + 1] = 0.93 + rngStars() * 0.06; fCol[i * 3 + 2] = 0.76 + rngStars() * 0.16;
      }
      fSize[i] = 1.15 + Math.pow(rngStars(), 2.2) * 2.6;
      fAlpha[i] = 0.18 + rngStars() * 0.32;
      fPhase[i] = rngStars() * Math.PI * 2;
    }
    const fGeom = new THREE.BufferGeometry();
    fGeom.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
    fGeom.setAttribute('color', new THREE.BufferAttribute(fCol, 3));
    fGeom.setAttribute('aSize', new THREE.BufferAttribute(fSize, 1));
    fGeom.setAttribute('aAlpha', new THREE.BufferAttribute(fAlpha, 1));
    fGeom.setAttribute('aPhase', new THREE.BufferAttribute(fPhase, 1));
    starFieldPts = new THREE.Points(fGeom, makeCosmicWebPointMaterial());
    starSystem.add(starFieldPts);

    const makeNeighborPulseHalo = (hex: string, radius: number, phase: number, speed: number, alpha: number) => {
      const col = new THREE.Color(hex);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: col },
          uPhase: { value: phase },
          uSpeed: { value: speed },
          uAlpha: { value: alpha },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uColor;
          uniform float uPhase;
          uniform float uSpeed;
          uniform float uAlpha;
          varying vec2 vUv;
          void main() {
            float d = length(vUv - vec2(0.5)) * 2.0;
            if (d > 1.0) discard;
            float ring1 = fract(uTime * uSpeed + uPhase);
            float ring2 = fract(uTime * uSpeed + uPhase + 0.5);
            float w1 = exp(-pow((d - (0.18 + ring1 * 0.78)) / 0.085, 2.0)) * (1.0 - ring1);
            float w2 = exp(-pow((d - (0.18 + ring2 * 0.78)) / 0.085, 2.0)) * (1.0 - ring2);
            float core = exp(-d * d * 8.5) * 0.28;
            float a = (w1 * 0.85 + w2 * 0.58 + core) * uAlpha * (1.0 - smoothstep(0.86, 1.0, d));
            gl_FragColor = vec4(uColor, a);
          }
        `,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      starPulseMats.push(mat);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
      mesh.rotation.x = Math.PI / 2;
      mesh.renderOrder = 2;
      return mesh;
    };
    const makeBlackbodyShift = (tempK?: number) => {
      if (tempK !== undefined && tempK < 4000) return new THREE.Color('#ffd3a8');
      if (tempK !== undefined && tempK >= 8000) return new THREE.Color('#7ec8ff');
      return new THREE.Color('#fff9ea');
    }
    const items = COSMIC_DEEP_OBJECTS.filter((o) => o.layer === 'stars');
    let idx = 0;
    for (const item of items) {
      const phase = idx * 1.37;
      idx += 1;
      const p = cosmicLayerPosition(item, layer, mode, SPAN);
      const v = new THREE.Vector3(p.x, p.y, p.z);
      const baseCol = new THREE.Color(item.color);
      const altCol = makeBlackbodyShift(item.tempK);
      const isRedDwarf = item.tempK !== undefined && item.tempK < 3400;
      const isGiant = item.id === 'betelgeuse' || item.id === 'arcturus';
      const isSirius = item.id === 'sirius';
      const isKeyNeighbor = item.id === 'proxima' || item.id === 'alphacen' || isSirius;
      const dotR = item.id === 'sun' ? 0.85 : isGiant ? 0.68 : isSirius ? 0.62 : isRedDwarf ? 0.34 : 0.48;
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(dotR, 14, 12),
        new THREE.MeshBasicMaterial({ color: item.color }),
      );
      dot.position.copy(v);
      starSystem.add(dot);
      // Outer wide magnitude halo for luminous stars & closest neighbors; tight subtle glow for faint M-dwarfs
      if (isGiant || isSirius || item.id === 'vega' || item.id === 'alphacen' || item.id === 'proxima' || item.id === 'sun') {
        const outerScale = item.size * (isGiant ? 7.6 : item.id === 'proxima' ? 5.6 : 6.4);
        const outerOp = isRedDwarf ? 0.34 : 0.38;
        const outerHalo = makeGlowSprite(item.color, outerScale, outerOp);
        outerHalo.position.copy(v);
        starSystem.add(outerHalo);
        twinkleSprites.push({ sprite: outerHalo, baseScale: outerScale, baseOpacity: outerOp, phase, speed: item.id === 'proxima' ? 1.95 : 1.5, baseColor: baseCol, altColor: altCol });
      }
      const glow = makeGlowSprite(item.color, item.size * (isRedDwarf ? 2.6 : 4.2), isRedDwarf ? 0.72 : 0.95);
      glow.position.copy(v);
      starSystem.add(glow);
      twinkleSprites.push({ sprite: glow, baseScale: item.size * (isRedDwarf ? 2.6 : 4.2), baseOpacity: isRedDwarf ? 0.72 : 0.95, phase: phase + 0.5, speed: isRedDwarf ? 2.7 : 2.3, baseColor: baseCol, altColor: altCol });
      if (isKeyNeighbor) {
        const pulseR = isSirius ? 5.6 : item.id === 'proxima' ? 4.8 : 4.2;
        const pulseRing = makeNeighborPulseHalo(item.color, pulseR, phase * 0.27, isSirius ? 0.28 : 0.34, isSirius ? 0.52 : 0.62);
        pulseRing.position.copy(v);
        starSystem.add(pulseRing);
      }
      if (isSirius) {
        const spikes = makeDiffractionSpikeSprite(item.color, 11.5, 0.9);
        spikes.position.copy(v);
        starSystem.add(spikes);
        twinkleSprites.push({ sprite: spikes, baseScale: 11.5, baseOpacity: 0.9, phase: 0.8, speed: 3.1, baseColor: baseCol, altColor: altCol });
      }
      if (item.id !== 'sun') {
        starSystem.add(new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), v]),
          new THREE.LineBasicMaterial({ color: item.color, transparent: true, opacity: 0.3 }),
        ));
      }
      const entry: PinEntry = { id: item.id, pos: v.clone(), distLy: item.distLy };
      pins.push(entry);
      starPinAnchors.push({ entry, localVec: v.clone() });
    }
    return { group, pins, camOffset: new THREE.Vector3(64, 28, 102), focus: new THREE.Vector3(0, 9, 0), twinkleSprites, galaxies, cmbGroup, webPts, webFilaments, starSystem, starFieldPts, starPinAnchors, starPulseMats };
  }

  if (layer === 'milky-way') {
    const sgraItem = COSMIC_DEEP_OBJECTS.find((o) => o.id === 'sgra')!;
    // Barred spiral Milky Way centered at Sgr A*, tilted to expose spiral structure & galactic bar
    const diskR = mode === 'true' ? (52_850 / COSMIC_LAYER_MAX_LY['milky-way']) * SPAN : 24;
    const sgraVec = new THREE.Vector3(0, 0, 0);
    const mwSystem = new THREE.Group();
    mwSystem.rotation.set(0.52, 0.36, -0.28);
    group.add(mwSystem);
    const disk = makeSpiralGalaxy(diskR, '#ffdfa3', '#84c5ff', 4, 6200, 105700, {
      barFactor: 0.65,
      armTwist: 3.15,
      bulgeRatio: 0.25,
      knotTint: '#f9a8d4',
      dustCountScale: 1.65,
      dustAlphaScale: 1.38,
    });
    mwSystem.add(disk);
    const mwSpinner = new THREE.Group();
    mwSystem.add(mwSpinner);

    const ring = makeRing(diskR, '#c4b5fd', 0.13, 128, true);
    mwSystem.add(ring);

    // Sgr A* core glow
    const core = makeGlowSprite('#ff9c42', 6.4, 0.38);
    core.position.copy(sgraVec);
    group.add(core);
    // Subtle event-horizon shadow pinhole inside the accretion micro-ring
    const sgraShadow = new THREE.Mesh(
      new THREE.SphereGeometry(1.06, 20, 16),
      new THREE.MeshBasicMaterial({ color: '#09060a', transparent: true, opacity: 0.9, depthWrite: false }),
    );
    sgraShadow.renderOrder = 2;
    mwSystem.add(sgraShadow);
    // Restrained warm-gold swirling Sgr A* accretion micro-ring (synced to Play/Pause & 1x/3x/8x)
    const makeAccretionShader = (innerR: number, outerR: number, alpha: number, speed: number) =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uInner: { value: innerR },
          uOuter: { value: outerR },
          uAlpha: { value: alpha },
          uSpeed: { value: speed },
        },
        vertexShader: `
          varying vec2 vLocal;
          void main() {
            vLocal = position.xy;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uInner;
          uniform float uOuter;
          uniform float uAlpha;
          uniform float uSpeed;
          varying vec2 vLocal;
          void main() {
            float r = length(vLocal);
            float t = clamp((r - uInner) / max(0.001, uOuter - uInner), 0.0, 1.0);
            float ang = atan(vLocal.y, vLocal.x);
            float edgeIn = smoothstep(0.0, 0.16, t);
            float edgeOut = 1.0 - smoothstep(0.30, 1.0, t);
            float swirl = 0.56 + 0.44 * sin(ang * 2.0 - uTime * uSpeed + t * 8.2);
            float doppler = 0.68 + 0.32 * cos(ang - uTime * uSpeed * 0.45 - 0.8);
            float breathe = 0.84 + 0.16 * sin(uTime * 1.9 + t * 4.2);
            float photonRing = exp(-pow((t - 0.13) / 0.085, 2.0)) * 0.92;
            vec3 hotCol = vec3(1.0, 0.90, 0.62);
            vec3 goldCol = vec3(1.0, 0.58, 0.18);
            vec3 amberCol = vec3(0.92, 0.30, 0.10);
            vec3 col = mix(hotCol, mix(goldCol, amberCol, smoothstep(0.22, 0.92, t)), smoothstep(0.0, 0.56, t));
            float a = (edgeIn * edgeOut * swirl * doppler + photonRing * edgeIn) * breathe * uAlpha;
            gl_FragColor = vec4(col, a);
          }
        `,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
    sgraRingMat = makeAccretionShader(1.16, 5.1, 0.96, 1.75);
    const sgraRing = new THREE.Mesh(new THREE.RingGeometry(1.16, 5.1, 96), sgraRingMat);
    sgraRing.rotation.x = Math.PI / 2;
    sgraRing.renderOrder = 3;
    mwSystem.add(sgraRing);
    sgraHaloMat = makeAccretionShader(1.22, 3.6, 0.58, -1.35);
    const sgraHalo = new THREE.Mesh(new THREE.RingGeometry(1.22, 3.6, 72), sgraHaloMat);
    sgraHalo.rotation.set(0.38, -0.22, 0.18);
    sgraHalo.renderOrder = 3;
    mwSystem.add(sgraHalo);
    pins.push({ id: 'sgra', pos: sgraVec, distLy: sgraItem.distLy });

    // Place the Sun strictly inside the tilted spiral disk at its real 26.7 / 52.85 kly radius on an arm
    const sunFrac = 26_700 / 52_850;
    const sunR = diskR * sunFrac;
    const sunRNorm = (sunFrac - 0.08) / 0.92;
    const sunAngle = (1 / 4) * Math.PI * 2 + Math.log(1 + sunRNorm * 4.2) * 3.15;
    const sunLocal = new THREE.Vector3(Math.cos(sunAngle) * sunR, 0, Math.sin(sunAngle) * sunR);
    // Restrained warm-gold solar galactocentric orbit micro-arc (~26.7 kly radius, both log & true modes)
    const arcPts: THREE.Vector3[] = [];
    const arcSpan = Math.PI * 1.48;
    const arcSegs = 88;
    for (let i = 0; i <= arcSegs; i++) {
      const a = sunAngle - arcSpan * 0.62 + (i / arcSegs) * arcSpan;
      arcPts.push(new THREE.Vector3(Math.cos(a) * sunR, 0, Math.sin(a) * sunR));
    }
    const orbitArc = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(arcPts),
      new THREE.LineDashedMaterial({ color: '#ffd888', transparent: true, opacity: 0.62, dashSize: sunR * 0.12, gapSize: sunR * 0.068 }),
    );
    orbitArc.computeLineDistances();
    mwSpinner.add(orbitArc);
    const sunDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 14, 12),
      new THREE.MeshBasicMaterial({ color: '#ffd888' }),
    );
    sunDot.position.copy(sunLocal);
    mwSpinner.add(sunDot);
    const sunGlow = makeGlowSprite('#ffd888', 5.2, 0.95);
    sunGlow.position.copy(sunLocal);
    mwSpinner.add(sunGlow);
    const sunVec = sunLocal.clone().applyEuler(mwSystem.rotation);
    const sunPin: PinEntry = { id: 'sun', pos: sunVec, distLy: 0 };
    pins.push(sunPin);
    galaxies.push({ obj: disk, speed: 0.06 });
    galaxies.push({ obj: mwSpinner, speed: 0.056, sunPin: { entry: sunPin, localVec: sunLocal, parent: mwSpinner } });

    // Line from Sun to Galactic Center
    mwSpinner.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([sunLocal, sgraVec]),
      new THREE.LineBasicMaterial({ color: '#ffbf76', transparent: true, opacity: 0.48 }),
    ));
    // Include LMC edge reference
    const lmcItem = COSMIC_DEEP_OBJECTS.find((o) => o.id === 'lmc')!;
    const lmcP = cosmicLayerPosition(lmcItem, layer, mode, SPAN);
    const lmcDir = new THREE.Vector3(lmcP.x, lmcP.y, lmcP.z).normalize();
    const lmcDist = mode === 'true' ? (lmcItem.distLy / COSMIC_LAYER_MAX_LY['milky-way']) * SPAN : diskR * 1.28;
    const lmcVec = lmcDir.multiplyScalar(lmcDist);
    const lmcGlow = makeGlowSprite(lmcItem.color, 5.5, 0.72);
    lmcGlow.position.copy(lmcVec);
    group.add(lmcGlow);
    pins.push({ id: 'lmc', pos: lmcVec, distLy: lmcItem.distLy });

    const camOffset = mode === 'true' ? new THREE.Vector3(24, 22, 36) : new THREE.Vector3(34, 34, 50);
    return { group, pins, camOffset, focus: sgraVec.clone(), twinkleSprites, galaxies, cmbGroup, webPts, webFilaments, tidalArcPts, tidalArcLines, sgraRingMat, sgraHaloMat };
  }

  if (layer === 'local-group') {
    for (const r of [16, 32, 48]) group.add(makeRing(r, '#3e6e87', 0.14, 96, r === 48));
    // Milky Way at origin
    const mw = makeSpiralGalaxy(mode === 'true' ? 3.2 : 7.2, '#f5dec2', '#86bfff', 4, 2600, 10200, {
      barFactor: 0.55,
      armTwist: 3.0,
      bulgeRatio: 0.26,
      dustCountScale: 1.45,
      dustAlphaScale: 1.3,
    });
    mw.rotation.set(0.55, 0.2, -0.35);
    group.add(mw);
    galaxies.push({ obj: mw, speed: 0.055 });
    pins.push({ id: 'sgra', pos: new THREE.Vector3(0, 0, 0), distLy: 0 });

    const items = COSMIC_DEEP_OBJECTS.filter((o) => o.layer === 'local-group');
    for (const item of items) {
      const p = cosmicLayerPosition(item, layer, mode, SPAN);
      const v = new THREE.Vector3(p.x, p.y, p.z);
      if (item.id === 'm31' || item.id === 'm33') {
        const isM31 = item.id === 'm31';
        const gal = makeSpiralGalaxy(
          isM31 ? (mode === 'true' ? 5.2 : 9.4) : (mode === 'true' ? 2.6 : 5.2),
          isM31 ? '#ffe8b5' : '#fef3c7',
          isM31 ? '#9dc1db' : item.color,
          2,
          isM31 ? 3600 : 1600,
          isM31 ? 3100 : 3300,
          {
            bulgeRatio: isM31 ? 0.3 : 0.22,
            armTwist: isM31 ? 2.9 : 2.5,
            knotTint: '#f9a8d4',
            haloOpacity: isM31 ? 0.055 : 0.055,
            coreOpacity: isM31 ? 0.27 : 0.28,
            innerCoreOpacity: isM31 ? 0.48 : 0.48,
            armSpreadScale: isM31 ? 1.52 : 1.0,
            cloudAlphaScale: isM31 ? 0.68 : 1.0,
            starAlphaScale: isM31 ? 0.78 : 1.0,
            dustCountScale: isM31 ? 1.85 : 1.4,
            dustAlphaScale: isM31 ? 1.45 : 1.25,
          },
        );
        gal.position.copy(v);
        // Andromeda M31 inclined ~77° (1.34 rad) relative to our line of sight; M33 ~54° (0.94 rad)
        gal.rotation.set(isM31 ? 1.18 : 0.72, isM31 ? 0.42 : 0.25, isM31 ? 0.52 : -0.35);
        group.add(gal);
        galaxies.push({ obj: gal, speed: isM31 ? 0.042 : 0.068 });
        if (isM31) {
          const core = makeGlowSprite('#ffe4ad', mode === 'true' ? 3.0 : 4.2, 0.32);
          core.position.copy(v);
          group.add(core);
        }
      } else {
        const cloud = makeGlowSprite(item.color, mode === 'true' ? 3.5 : 5.2, 0.85);
        cloud.position.copy(v);
        group.add(cloud);
      }
      group.add(new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), v]),
        new THREE.LineBasicMaterial({ color: item.color, transparent: true, opacity: 0.28 }),
      ));
      pins.push({ id: item.id, pos: v, distLy: item.distLy });
    }
    const m31Pin = pins.find((p) => p.id === 'm31');
    if (m31Pin) {
      // Mutual gravitational-approach tidal arcs (~110 km/s Milky Way ↔ M31 toward ~4.5 Gyr merger)
      const end = m31Pin.pos;
      const mid = end.clone().multiplyScalar(0.5);
      const up = new THREE.Vector3(0, 1, 0);
      const sideDir = new THREE.Vector3().crossVectors(end, up).normalize();
      if (sideDir.lengthSq() < 0.01) sideDir.set(1, 0, 0);
      const arcSpan = Math.max(4.5, end.length() * 0.14);
      const arcCurveA = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0, 0, 0),
        mid.clone().addScaledVector(sideDir, arcSpan).addScaledVector(up, arcSpan * 0.35),
        end.clone(),
      );
      const arcCurveB = new THREE.QuadraticBezierCurve3(
        end.clone(),
        mid.clone().addScaledVector(sideDir, -arcSpan).addScaledVector(up, -arcSpan * 0.28),
        new THREE.Vector3(0, 0, 0),
      );
      const cMW = new THREE.Color('#86c8ff');
      const cM31 = new THREE.Color('#f9d494');
      const segs = 40;
      const linePos = new Float32Array(segs * 2 * 2 * 3);
      const lineCol = new Float32Array(segs * 2 * 2 * 3);
      const lineProg = new Float32Array(segs * 2 * 2);
      const linePhase = new Float32Array(segs * 2 * 2);
      let li = 0;
      const pushCurve = (curve: THREE.QuadraticBezierCurve3, colA: THREE.Color, colB: THREE.Color, phase: number) => {
        const pts = curve.getPoints(segs);
        for (let i = 0; i < segs; i++) {
          const t0 = i / segs;
          const t1 = (i + 1) / segs;
          const p0 = pts[i];
          const p1 = pts[i + 1];
          const c0 = colA.clone().lerp(colB, t0);
          const c1 = colA.clone().lerp(colB, t1);
          linePos[li * 3] = p0.x; linePos[li * 3 + 1] = p0.y; linePos[li * 3 + 2] = p0.z;
          lineCol[li * 3] = c0.r; lineCol[li * 3 + 1] = c0.g; lineCol[li * 3 + 2] = c0.b;
          lineProg[li] = t0; linePhase[li] = phase; li += 1;
          linePos[li * 3] = p1.x; linePos[li * 3 + 1] = p1.y; linePos[li * 3 + 2] = p1.z;
          lineCol[li * 3] = c1.r; lineCol[li * 3 + 1] = c1.g; lineCol[li * 3 + 2] = c1.b;
          lineProg[li] = t1; linePhase[li] = phase; li += 1;
        }
      };
      pushCurve(arcCurveA, cMW, cM31, 0.0);
      pushCurve(arcCurveB, cM31, cMW, 2.4);
      const lGeom = new THREE.BufferGeometry();
      lGeom.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
      lGeom.setAttribute('color', new THREE.BufferAttribute(lineCol, 3));
      lGeom.setAttribute('aProg', new THREE.BufferAttribute(lineProg, 1));
      lGeom.setAttribute('aPhase', new THREE.BufferAttribute(linePhase, 1));
      tidalArcLines = new THREE.LineSegments(lGeom, makeCosmicFilamentMaterial());
      group.add(tidalArcLines);

      // Luminous drifting tidal particles flowing along both approach arcs toward the shared barycenter
      const rngTide = mulberry32(31045);
      const pCount = 160;
      const tPos = new Float32Array(pCount * 3);
      const tCol = new Float32Array(pCount * 3);
      const tSize = new Float32Array(pCount);
      const tAlpha = new Float32Array(pCount);
      const tPhase = new Float32Array(pCount);
      const baseMeta: Array<{ u: number; speed: number; curveIdx: number; off: THREE.Vector3 }> = [];
      for (let i = 0; i < pCount; i++) {
        const curveIdx = i % 2;
        const curve = curveIdx === 0 ? arcCurveA : arcCurveB;
        const u = rngTide();
        const speed = 0.045 + rngTide() * 0.04;
        const spread = 0.8 + rngTide() * 2.1;
        const ang = rngTide() * Math.PI * 2;
        const off = new THREE.Vector3(Math.cos(ang) * spread, (rngTide() - 0.5) * spread * 0.7, Math.sin(ang) * spread);
        const pt = curve.getPoint(u).add(off);
        tPos[i * 3] = pt.x; tPos[i * 3 + 1] = pt.y; tPos[i * 3 + 2] = pt.z;
        const col = (curveIdx === 0 ? cMW : cM31).clone().lerp(curveIdx === 0 ? cM31 : cMW, u);
        tCol[i * 3] = col.r; tCol[i * 3 + 1] = col.g; tCol[i * 3 + 2] = col.b;
        tSize[i] = 1.0 + rngTide() * 1.45;
        tAlpha[i] = 0.34 + rngTide() * 0.42;
        tPhase[i] = rngTide() * Math.PI * 2;
        baseMeta.push({ u, speed, curveIdx, off });
      }
      const pGeom = new THREE.BufferGeometry();
      pGeom.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
      pGeom.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
      pGeom.setAttribute('aSize', new THREE.BufferAttribute(tSize, 1));
      pGeom.setAttribute('aAlpha', new THREE.BufferAttribute(tAlpha, 1));
      pGeom.setAttribute('aPhase', new THREE.BufferAttribute(tPhase, 1));
      tidalArcPts = new THREE.Points(pGeom, makeCosmicWebPointMaterial());
      tidalArcPts.userData.tidalCurves = [arcCurveA, arcCurveB];
      tidalArcPts.userData.tidalMeta = baseMeta;
      group.add(tidalArcPts);
    }
    const lgFocus = m31Pin ? m31Pin.pos.clone().multiplyScalar(0.46) : new THREE.Vector3(0, 6, 0);
    return { group, pins, camOffset: new THREE.Vector3(70, 34, 74), focus: lgFocus, twinkleSprites, galaxies, cmbGroup, webPts, webFilaments, tidalArcPts, tidalArcLines };
  }

  // Observable Universe CMB horizon (46.5 Gly / 465 亿光年): Planck-style fluctuation sphere + Fresnel rim (zero wireframe!)
  cmbGroup = makeCMBShell(SPAN);
  group.add(cmbGroup);

  // Glowing cosmic-web filaments & supercluster knots inside the CMB sphere
  const rngWeb = mulberry32(4650102);
  const webNodes: THREE.Vector3[] = [];
  for (let i = 0; i < 34; i++) {
    const r = SPAN * (0.14 + Math.cbrt(rngWeb()) * 0.76);
    const theta = rngWeb() * Math.PI * 2;
    const phi = Math.acos(2 * rngWeb() - 1);
    webNodes.push(new THREE.Vector3(r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta)));
  }
  const wPosList: number[] = [];
  const wColList: number[] = [];
  const wSizeList: number[] = [];
  const wAlphaList: number[] = [];
  const wPhaseList: number[] = [];
  const fPosList: number[] = [];
  const fColList: number[] = [];
  const fProgList: number[] = [];
  const fPhaseList: number[] = [];
  const cA = new THREE.Color('#5da8ff');
  const cB = new THREE.Color('#e09f66');
  const cC = new THREE.Color('#a78bfa');
  const tmp = new THREE.Color();
  const superclusterAnchors: THREE.Vector3[] = [];
  for (const item of COSMIC_DEEP_OBJECTS.filter((o) => o.layer === 'observable' && o.id !== 'cmb')) {
    const p = cosmicLayerPosition(item, layer, mode, SPAN);
    superclusterAnchors.push(new THREE.Vector3(p.x, p.y, p.z));
  }
  const webAllNodes = [...webNodes, ...superclusterAnchors];
  for (let i = 0; i < webNodes.length; i++) {
    const a = webNodes[i];
    wPosList.push(a.x, a.y, a.z);
    tmp.lerpColors(cB, cC, rngWeb());
    wColList.push(tmp.r, tmp.g, tmp.b);
    wSizeList.push(5.6 + rngWeb() * 5.6);
    wAlphaList.push(0.22 + rngWeb() * 0.16);
    wPhaseList.push(rngWeb() * Math.PI * 2);
    for (let j = i + 1; j < webNodes.length; j++) {
      const b = webNodes[j];
      if (a.distanceTo(b) > SPAN * 0.56) continue;
      const steps = 28;
      const linkPhase = rngWeb() * Math.PI * 2;
      const jitterDir = new THREE.Vector3(rngWeb() - 0.5, rngWeb() - 0.5, rngWeb() - 0.5).normalize().multiplyScalar(2.4);
      let prevX = a.x;
      let prevY = a.y;
      let prevZ = a.z;
      let prevT = 0;
      let prevInside = true;
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const bulge = Math.sin(t * Math.PI);
        const px = a.x + (b.x - a.x) * t + jitterDir.x * bulge + (rngWeb() - 0.5) * 1.4;
        const py = a.y + (b.y - a.y) * t + jitterDir.y * bulge + (rngWeb() - 0.5) * 1.4;
        const pz = a.z + (b.z - a.z) * t + jitterDir.z * bulge + (rngWeb() - 0.5) * 1.4;
        if (px * px + py * py + pz * pz > (SPAN * 0.95) ** 2) {
          prevInside = false;
          continue;
        }
        wPosList.push(px, py, pz);
        tmp.lerpColors(cA, cB, t * 0.7 + rngWeb() * 0.3);
        wColList.push(tmp.r, tmp.g, tmp.b);
        wSizeList.push(1.6 + rngWeb() * 2.8);
        wAlphaList.push(0.11 + rngWeb() * 0.11);
        wPhaseList.push(linkPhase + t * 5.2);
        if (prevInside && s % 2 === 1) {
          fPosList.push(prevX, prevY, prevZ, px, py, pz);
          fColList.push(tmp.r, tmp.g, tmp.b, tmp.r, tmp.g, tmp.b);
          fProgList.push(prevT, t);
          fPhaseList.push(linkPhase, linkPhase);
        }
        prevX = px; prevY = py; prevZ = pz; prevT = t; prevInside = true;
      }
    }
  }
  // Connect Virgo / Laniakea supercluster anchors to nearby cosmic-web knots with luminous pulse filaments
  for (const anchor of superclusterAnchors) {
    const nearest = webAllNodes
      .filter((n) => n.distanceToSquared(anchor) > 4 && n.distanceTo(anchor) < SPAN * 0.62)
      .sort((u, v) => u.distanceToSquared(anchor) - v.distanceToSquared(anchor))
      .slice(0, 4);
    for (const target of nearest) {
      const phase = rngWeb() * Math.PI * 2;
      const segs = 14;
      const bow = new THREE.Vector3(rngWeb() - 0.5, rngWeb() - 0.5, rngWeb() - 0.5).normalize().multiplyScalar(1.8);
      let px0 = anchor.x; let py0 = anchor.y; let pz0 = anchor.z;
      for (let s = 1; s <= segs; s++) {
        const t = s / segs;
        const bulge = Math.sin(t * Math.PI);
        const qx = anchor.x + (target.x - anchor.x) * t + bow.x * bulge;
        const qy = anchor.y + (target.y - anchor.y) * t + bow.y * bulge;
        const qz = anchor.z + (target.z - anchor.z) * t + bow.z * bulge;
        if (qx * qx + qy * qy + qz * qz <= (SPAN * 0.95) ** 2) {
          tmp.lerpColors(cC, cA, t);
          fPosList.push(px0, py0, pz0, qx, qy, qz);
          fColList.push(tmp.r, tmp.g, tmp.b, tmp.r, tmp.g, tmp.b);
          fProgList.push((s - 1) / segs, t);
          fPhaseList.push(phase, phase);
          wPosList.push(qx, qy, qz);
          wColList.push(tmp.r, tmp.g, tmp.b);
          wSizeList.push(2.0 + rngWeb() * 2.2);
          wAlphaList.push(0.14 + rngWeb() * 0.12);
          wPhaseList.push(phase + t * 6.0);
        }
        px0 = qx; py0 = qy; pz0 = qz;
      }
    }
  }
  for (let i = 0; i < 650; i++) {
    const r = SPAN * Math.cbrt(rngWeb()) * 0.94;
    const theta = rngWeb() * Math.PI * 2;
    const phi = Math.acos(2 * rngWeb() - 1);
    wPosList.push(r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
    tmp.lerpColors(cA, cB, r / SPAN);
    wColList.push(tmp.r, tmp.g, tmp.b);
    wSizeList.push(1.1 + rngWeb() * 1.9);
    wAlphaList.push(0.09 + rngWeb() * 0.13);
    wPhaseList.push(rngWeb() * Math.PI * 2);
  }
  const wGeom = new THREE.BufferGeometry();
  wGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(wPosList), 3));
  wGeom.setAttribute('color', new THREE.BufferAttribute(new Float32Array(wColList), 3));
  wGeom.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(wSizeList), 1));
  wGeom.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(wAlphaList), 1));
  wGeom.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(wPhaseList), 1));
  webPts = new THREE.Points(wGeom, makeCosmicWebPointMaterial());
  group.add(webPts);
  if (fPosList.length > 0) {
    const fGeom = new THREE.BufferGeometry();
    fGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(fPosList), 3));
    fGeom.setAttribute('color', new THREE.BufferAttribute(new Float32Array(fColList), 3));
    fGeom.setAttribute('aProg', new THREE.BufferAttribute(new Float32Array(fProgList), 1));
    fGeom.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(fPhaseList), 1));
    webFilaments = new THREE.LineSegments(fGeom, makeCosmicFilamentMaterial());
    group.add(webFilaments);
  }

  // Origin marker (Local Group)
  group.add(makeGlowSprite('#99f6e4', 5.0, 0.95));
  pins.push({ id: 'sun', pos: new THREE.Vector3(0, 0, 0), distLy: 0 });

  // Micro-scale origin beacon framing compressed <1 Gly inner cosmos in true 1:1 mode
  if (mode === 'true') {
    const beacon = makeRing(4.2, '#6aefff', 0.62, 72, true);
    group.add(beacon);
    const beaconVert = makeRing(4.2, '#6aefff', 0.35, 72, true);
    beaconVert.rotation.x = Math.PI / 2;
    group.add(beaconVert);
  }

  for (const item of COSMIC_DEEP_OBJECTS.filter((o) => o.layer === 'observable')) {
    if (item.id === 'cmb') {
      pins.push({ id: 'cmb', pos: new THREE.Vector3(SPAN * 0.72, SPAN * 0.48, 0), distLy: item.distLy });
      continue;
    }
    const p = cosmicLayerPosition(item, layer, mode, SPAN);
    const v = new THREE.Vector3(p.x, p.y, p.z);
    const node = makeGlowSprite(item.color, mode === 'true' ? 4.2 : 6.4, 0.92);
    node.position.copy(v);
    group.add(node);
    group.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), v]),
      new THREE.LineBasicMaterial({ color: item.color, transparent: true, opacity: 0.36 }),
    ));
    pins.push({ id: item.id, pos: v, distLy: item.distLy });
  }
  return { group, pins, camOffset: new THREE.Vector3(62, 42, 128), focus: new THREE.Vector3(0, 0, 0), twinkleSprites, galaxies, cmbGroup, webPts, webFilaments, tidalArcPts, tidalArcLines };
}

export function mountCosmic3D(
  host: HTMLElement,
  initialLang: Lang,
  opts: {
    initialLayer?: CosmicLayerId;
    initialMode?: OuterSolarScaleMode;
    onSelectObject?: (id: CosmicObjectId | null) => void;
    onUnavailable?: () => void;
  } = {},
): Cosmic3DApi | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  } catch {
    opts.onUnavailable?.();
    return null;
  }

  let lang: Lang = initialLang;
  let layer: CosmicLayerId = opts.initialLayer ?? 'milky-way';
  let mode: OuterSolarScaleMode = opts.initialMode ?? 'log';
  let activeObj: CosmicObjectId | null = null;
  let disposed = false;
  let contextLost = false;
  let rafId = 0;
  let lastNow = 0;
  let simTime = 0;
  let flyAnim: {
    startTime: number;
    duration: number;
    fromPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toPos: THREE.Vector3;
    toTarget: THREE.Vector3;
  } | null = null;

  const reducedMotion = () =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let playing = !reducedMotion();
  const SPEED_STEPS = [1, 3, 8] as const;
  const SPEED_ARIA: Record<Lang, string> = {
    en: 'Animation speed', zh: '动画倍率', ja: '再生速度', ko: '재생 속도',
    ru: 'Скорость анимации', es: 'Velocidad', pt: 'Velocidade', fr: 'Vitesse',
  };
  let speedIdx = 0;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor('#02050d', 1);
  renderer.domElement.className = 'cosmic-3d-canvas';
  renderer.domElement.setAttribute('aria-label', cosmicDeepLabels(lang).title);

  const pinLayer = document.createElement('div');
  pinLayer.className = 'cosmic-3d-pins';
  const leaderSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  leaderSvg.setAttribute('class', 'cosmic-3d-leaders');
  leaderSvg.setAttribute('aria-hidden', 'true');
  const scaleBar = document.createElement('div');
  scaleBar.className = 'cosmic-3d-scalebar';
  scaleBar.setAttribute('aria-live', 'off');
  const scaleBarLine = document.createElement('span');
  scaleBarLine.className = 'cosmic-3d-scalebar-line';
  scaleBarLine.setAttribute('aria-hidden', 'true');
  const scaleBarLabel = document.createElement('span');
  scaleBarLabel.className = 'cosmic-3d-scalebar-label';
  scaleBar.append(scaleBarLine, scaleBarLabel);
  const playBtn = document.createElement('button');
  playBtn.id = 'cosmic-3d-play';
  playBtn.type = 'button';
  playBtn.className = 'cosmic-3d-play';
  const ctrlBar = document.createElement('div');
  ctrlBar.className = 'cosmic-3d-controls';
  const speedBtn = document.createElement('button');
  speedBtn.id = 'cosmic-3d-speed';
  speedBtn.type = 'button';
  speedBtn.className = 'cosmic-3d-speed';
  const syncSpeedBtn = () => {
    const mult = SPEED_STEPS[speedIdx];
    speedBtn.textContent = `${mult}×`;
    speedBtn.setAttribute('aria-label', `${SPEED_ARIA[lang] ?? SPEED_ARIA.en}: ${mult}×`);
  };
  speedBtn.addEventListener('click', () => {
    speedIdx = (speedIdx + 1) % SPEED_STEPS.length;
    syncSpeedBtn();
  });
  syncSpeedBtn();
  const syncPlayBtn = () => {
    const [playLbl, pauseLbl] = PLAY_LABELS[lang] ?? PLAY_LABELS.en;
    playBtn.textContent = playing ? pauseLbl : playLbl;
    playBtn.setAttribute('aria-pressed', String(playing));
    playBtn.setAttribute('aria-label', playing ? pauseLbl : playLbl);
    syncSpeedBtn();
  };
  playBtn.addEventListener('click', () => {
    playing = !playing;
    syncPlayBtn();
    if (playing) schedule();
    else if (!flyAnim) stopAnim();
  });
  ctrlBar.append(speedBtn, playBtn);
  pinLayer.append(leaderSvg, scaleBar, ctrlBar);
  host.replaceChildren(renderer.domElement, pinLayer);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.2, 520);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 8;
  controls.maxDistance = 180;

  const backdrop = makeBackdropStars(190);
  scene.add(backdrop);

  let current = buildLayerScene(layer, mode);
  scene.add(current.group);
  let pinNodes: { entry: PinEntry; el: HTMLButtonElement }[] = [];
  const projVec = new THREE.Vector3();

  function syncPinHighlight() {
    for (const { entry, el } of pinNodes) {
      const selected = entry.id === activeObj;
      el.dataset.active = String(selected);
      el.setAttribute('aria-pressed', String(selected));
    }
  }

  function flyTo(targetPos: THREE.Vector3, camPos: THREE.Vector3) {
    if (reducedMotion()) {
      flyAnim = null;
      controls.target.copy(targetPos);
      camera.position.copy(camPos);
      controls.update();
      renderOnce();
      return;
    }
    flyAnim = {
      startTime: performance.now(),
      duration: 650,
      fromPos: camera.position.clone(),
      fromTarget: controls.target.clone(),
      toPos: camPos.clone(),
      toTarget: targetPos.clone(),
    };
    schedule();
  }

  function focusObject(id: CosmicObjectId | null, notify = false) {
    if (!id) {
      activeObj = null;
      syncPinHighlight();
      flyTo(current.focus, current.focus.clone().add(current.camOffset));
      if (notify) opts.onSelectObject?.(null);
      return;
    }
    const found = current.pins.find((p) => p.id === id);
    if (!found) return;
    activeObj = id;
    syncPinHighlight();
    if (id === 'cmb') {
      flyTo(new THREE.Vector3(0, 0, 0), new THREE.Vector3(54, 42, 108));
    } else {
      const dir = camera.position.clone().sub(controls.target);
      if (dir.lengthSq() < 1e-4) dir.set(0.55, 0.45, 1);
      dir.normalize();
      const dist = layer === 'observable' && mode === 'true' && found.distLy < 1e9
        ? 15
        : layer === 'local-group' && (id === 'm31' || id === 'sgra')
          ? 24
          : 22;
      flyTo(found.pos, found.pos.clone().addScaledVector(dir, dist));
    }
    if (notify) opts.onSelectObject?.(id);
  }

  function rebuildPins() {
    const l = cosmicDeepLabels(lang);
    pinNodes = current.pins.map((entry) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'cosmic-3d-pin cosmic-3d-pin-obj';
      const dist = entry.distLy > 0 ? ` · ${formatCosmicDistance(entry.distLy * LY_IN_AU, lang).primary}` : '';
      el.textContent = `${l.objects[entry.id]}${dist}`;
      el.dataset.obj = entry.id;
      el.setAttribute('aria-pressed', String(entry.id === activeObj));
      el.dataset.active = String(entry.id === activeObj);
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        focusObject(entry.id, true);
      });
      return { entry, el };
    });
    syncPlayBtn();
    pinLayer.replaceChildren(leaderSvg, ...pinNodes.map((n) => n.el), scaleBar, ctrlBar);
  }

  function pickNiceScaleLy(targetLy: number): number {
    if (!Number.isFinite(targetLy) || targetLy <= 0) return 1;
    const exp = Math.floor(Math.log10(targetLy));
    const base = 10 ** exp;
    const norm = targetLy / base;
    const step = norm >= 7.5 ? 10 : norm >= 3.5 ? 5 : norm >= 1.8 ? 2.5 : norm >= 1.4 ? 2 : 1;
    return step * base;
  }

  function updateScaleBar() {
    const w = host.clientWidth || 300;
    const h = host.clientHeight || 240;
    const maxLy = COSMIC_LAYER_MAX_LY[layer];
    if (mode === 'log') {
      scaleBar.dataset.mode = 'log';
      scaleBarLine.style.width = `${Math.min(48, Math.max(28, Math.round(w * 0.12)))}px`;
      scaleBarLabel.textContent = `${cosmicDeepLabels(lang).telemetry.scaleLogPrefix} · 0–${formatCosmicDistance(maxLy * LY_IN_AU, lang).primary}`;
      return;
    }
    scaleBar.dataset.mode = 'true';
    const dist = Math.max(controls.minDistance, camera.position.distanceTo(controls.target));
    const visH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const lyPerPx = (visH / Math.max(120, h)) * (maxLy / SPAN);
    const maxBarPx = Math.min(126, Math.max(62, Math.round(w * 0.34)));
    const minBarPx = 36;
    let niceLy = pickNiceScaleLy(maxBarPx * 0.72 * lyPerPx);
    let barPx = niceLy / Math.max(lyPerPx, 1e-12);
    if (barPx > maxBarPx) {
      niceLy = pickNiceScaleLy(maxBarPx * 0.52 * lyPerPx);
      barPx = niceLy / Math.max(lyPerPx, 1e-12);
    } else if (barPx < minBarPx) {
      niceLy = pickNiceScaleLy(minBarPx * 1.4 * lyPerPx);
      barPx = niceLy / Math.max(lyPerPx, 1e-12);
    }
    const clampedPx = Math.max(24, Math.min(maxBarPx, Math.round(barPx)));
    scaleBarLine.style.width = `${clampedPx}px`;
    scaleBarLabel.textContent = formatCosmicDistance(niceLy * LY_IN_AU, lang).primary;
  }

  function projectPins() {
    const w = host.clientWidth || 300;
    const h = host.clientHeight || 240;
    const placed: Array<{
      entry: PinEntry;
      el: HTMLButtonElement;
      ax: number;
      ay: number;
      x: number;
      y: number;
      bw: number;
      bh: number;
    }> = [];

    for (const { entry, el } of pinNodes) {
      projVec.copy(entry.pos).project(camera);
      const visible = projVec.z >= -1 && projVec.z <= 1
        && projVec.x >= -1.04 && projVec.x <= 1.04
        && projVec.y >= -1.04 && projVec.y <= 1.04;
      if (!visible) {
        el.hidden = true;
        continue;
      }
      el.hidden = false;
      const ax = (projVec.x * 0.5 + 0.5) * w;
      const ay = (-projVec.y * 0.5 + 0.5) * h;
      const bw = el.offsetWidth || 104;
      const bh = el.offsetHeight || 20;
      let x = ax;
      let y = ay;
      // Clear major galaxy spiral disks in Local Group with deliberate radial offsets
      if (layer === 'local-group') {
        if (entry.id === 'm31') { x += ax > w * 0.52 ? -36 : 36; y -= 56; }
        else if (entry.id === 'm33') { x += 52; y += 34; }
        else if (entry.id === 'sgra') { x -= 42; y -= 34; }
        else if (entry.id === 'lmc') { x -= 32; y += 28; }
        else if (entry.id === 'smc') { x += 38; y += 22; }
      } else if (layer === 'stars') {
        if (entry.id === 'sirius') { x += 64; y += 16; }
        else if (entry.id === 'betelgeuse') { x += 58; y -= 22; }
        else if (entry.id === 'arcturus') { x -= 66; y -= 14; }
        else if (entry.id === 'vega') { x -= 58; y -= 28; }
        else if (entry.id === 'polaris') { x += 54; y += 18; }
        else if (entry.id === 'sun') { x -= 40; y += 22; }
        else if (entry.id === 'proxima') { x -= 58; y += 28; }
        else if (entry.id === 'alphacen') { x += 60; y += 32; }
        else if (entry.id === 'barnard') { x -= 76; y += 6; }
        else if (entry.id === 'epseri') { x += 68; y -= 2; }
      } else if (layer === 'milky-way') {
        if (entry.id === 'sgra') { x -= 118; y += 36; }
        else if (entry.id === 'sun') { x += ax < w * 0.5 ? -72 : 84; y += ay < h * 0.5 ? -44 : 42; }
        else if (entry.id === 'lmc') { x += ax < w * 0.5 ? -54 : 52; y += 34; }
      } else if (layer === 'observable') {
        if (entry.id === 'sun') { x -= 56; y += 46; }
        else if (entry.id === 'virgo') { x += ax < w * 0.5 ? -58 : 60; y -= 34; }
        else if (entry.id === 'laniakea') { x += ax < w * 0.5 ? -58 : 62; y += 38; }
        else if (entry.id === 'cmb') { x -= 26; y -= 30; }
      }
      placed.push({ entry, el, ax, ay, x, y, bw, bh });
    }

    // Galaxy disk exclusion zones (in px) so pills never cover M31 (77° tilt) or M33 (54° tilt) cores
    const disks = layer === 'local-group'
      ? placed
        .filter((p) => p.entry.id === 'm31' || p.entry.id === 'm33' || p.entry.id === 'sgra')
        .map((p) => ({
          cx: p.ax,
          cy: p.ay,
          rx: p.entry.id === 'm31' ? 58 : p.entry.id === 'm33' ? 36 : 32,
          ry: p.entry.id === 'm31' ? 46 : p.entry.id === 'm33' ? 28 : 26,
        }))
      : layer === 'stars'
        ? placed.map((p) => {
          const big = p.entry.id === 'sirius' || p.entry.id === 'betelgeuse' || p.entry.id === 'arcturus' || p.entry.id === 'vega' || p.entry.id === 'sun';
          return { cx: p.ax, cy: p.ay, rx: big ? 24 : 15, ry: big ? 22 : 14 };
        })
      : layer === 'milky-way'
        ? placed.map((p) => ({
          cx: p.ax,
          cy: p.ay,
          rx: p.entry.id === 'sgra' ? 54 : p.entry.id === 'lmc' ? 28 : 24,
          ry: p.entry.id === 'sgra' ? 40 : p.entry.id === 'lmc' ? 22 : 20,
        }))
      : layer === 'observable'
        ? placed
          .filter((p) => p.entry.id !== 'cmb')
          .map((p) => ({
            cx: p.ax,
            cy: p.ay,
            rx: p.entry.id === 'sun' ? 32 : 28,
            ry: p.entry.id === 'sun' ? 26 : 24,
          }))
      : [];

    const clamp = (p: (typeof placed)[number]) => {
      const mx = Math.min(w * 0.45, p.bw * 0.5 + 4);
      const my = p.bh * 0.5 + 4;
      const bottomPad = p.x < w * 0.55 ? 26 : 4;
      p.x = Math.max(mx, Math.min(w - mx, p.x));
      p.y = Math.max(my, Math.min(h - my - bottomPad, p.y));
    };

    for (let iter = 0; iter < 18; iter++) {
      // Repel overlapping pill bounding boxes
      for (let i = 0; i < placed.length; i++) {
        const a = placed[i];
        for (let j = i + 1; j < placed.length; j++) {
          const b = placed[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const ox = (a.bw + b.bw) * 0.5 + 6 - Math.abs(dx);
          const oy = (a.bh + b.bh) * 0.5 + 4 - Math.abs(dy);
          if (ox > 0 && oy > 0) {
            if (oy <= ox) {
              const s = dy >= 0 ? 1 : -1;
              a.y -= s * oy * 0.52;
              b.y += s * oy * 0.52;
            } else {
              const s = dx >= 0 ? 1 : -1;
              a.x -= s * ox * 0.52;
              b.x += s * ox * 0.52;
            }
          }
        }
      }
      // Keep pills outside M31 / M33 / MW disk ellipses
      for (const p of placed) {
        for (const d of disks) {
          const ex = d.rx + p.bw * 0.34;
          const ey = d.ry + p.bh * 0.5;
          const nx = (p.x - d.cx) / ex;
          const ny = (p.y - d.cy) / ey;
          const dist = Math.hypot(nx, ny);
          if (dist < 1) {
            const angle = dist > 0.001 ? Math.atan2(ny, nx) : -Math.PI * 0.5;
            p.x = d.cx + Math.cos(angle) * ex;
            p.y = d.cy + Math.sin(angle) * ey;
          }
        }
        clamp(p);
      }
    }

    leaderSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const lines: SVGElement[] = [];
    for (const p of placed) {
      p.el.style.left = `${p.x.toFixed(1)}px`;
      p.el.style.top = `${p.y.toFixed(1)}px`;
      const offset = Math.hypot(p.x - p.ax, p.y - p.ay);
      if (offset > 9) {
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('class', 'cosmic-3d-leader-line');
        line.setAttribute('x1', p.ax.toFixed(1));
        line.setAttribute('y1', p.ay.toFixed(1));
        line.setAttribute('x2', p.x.toFixed(1));
        line.setAttribute('y2', p.y.toFixed(1));
        const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        dot.setAttribute('class', 'cosmic-3d-leader-dot');
        dot.setAttribute('cx', p.ax.toFixed(1));
        dot.setAttribute('cy', p.ay.toFixed(1));
        dot.setAttribute('r', '2.2');
        lines.push(line, dot);
      }
    }
    leaderSvg.replaceChildren(...lines);
    updateScaleBar();
  }

  function renderOnce() {
    if (disposed) return;
    renderer.render(scene, camera);
    projectPins();
  }

  function stopAnim() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastNow = 0;
  }

  const tmpWorld = new THREE.Vector3();
  const tmpArcPt = new THREE.Vector3();
  function advanceDeep(dt: number) {
    simTime += dt;
    backdrop.rotation.y = simTime * 0.008;
    for (const g of current.galaxies) {
      g.obj.rotation.y += dt * g.speed;
      for (const ch of g.obj.children) {
        const rate = ch.userData.spinRate as number | undefined;
        if (rate) ch.rotation.y += dt * rate;
      }
      if (g.sunPin) {
        g.sunPin.parent.updateMatrixWorld(true);
        tmpWorld.copy(g.sunPin.localVec).applyMatrix4(g.sunPin.parent.matrixWorld);
        g.sunPin.entry.pos.copy(tmpWorld);
      }
    }
    for (const sp of current.twinkleSprites) {
      const wave = 0.84 + 0.16 * Math.sin(simTime * sp.speed + sp.phase);
      sp.sprite.scale.setScalar(sp.baseScale * wave);
      sp.sprite.material.opacity = sp.baseOpacity * (0.76 + 0.24 * Math.sin(simTime * sp.speed * 1.2 + sp.phase));
      if (sp.baseColor && sp.altColor) {
        const tint = 0.5 + 0.5 * Math.sin(simTime * (sp.speed * 0.65) + sp.phase * 1.3);
        sp.sprite.material.color.copy(sp.baseColor).lerp(sp.altColor, tint * 0.34);
      }
    }
    if (current.starSystem) {
      current.starSystem.rotation.y = Math.sin(simTime * 0.16) * 0.055;
      current.starSystem.rotation.x = Math.sin(simTime * 0.11) * 0.024;
      current.starSystem.position.y = Math.sin(simTime * 0.28) * 0.42;
      if (current.starPinAnchors && current.starPinAnchors.length > 0) {
        current.starSystem.updateMatrixWorld(true);
        for (const anchor of current.starPinAnchors) {
          tmpWorld.copy(anchor.localVec).applyMatrix4(current.starSystem.matrixWorld);
          anchor.entry.pos.copy(tmpWorld);
        }
      }
    }
    if (current.starFieldPts) {
      const sfMat = current.starFieldPts.material as THREE.ShaderMaterial;
      if ('uTime' in sfMat.uniforms) sfMat.uniforms.uTime.value = simTime;
    }
    if (current.starPulseMats) {
      for (const pm of current.starPulseMats) {
        if ('uTime' in pm.uniforms) pm.uniforms.uTime.value = simTime;
      }
    }
    if (current.cmbGroup) {
      for (const ch of current.cmbGroup.children) {
        const drift = ch.userData.cmbDrift as number | undefined;
        if (drift) ch.rotation.y += dt * drift;
        const rimMat = ch.userData.rimMat as THREE.ShaderMaterial | undefined;
        if (rimMat && 'uTime' in rimMat.uniforms) rimMat.uniforms.uTime.value = simTime;
      }
    }
    if (current.webPts) {
      current.webPts.rotation.y = simTime * 0.022;
      current.webPts.rotation.x = Math.sin(simTime * 0.11) * 0.03;
      const wMat = current.webPts.material as THREE.ShaderMaterial;
      if ('uTime' in wMat.uniforms) wMat.uniforms.uTime.value = simTime;
    }
    if (current.webFilaments) {
      current.webFilaments.rotation.y = simTime * 0.022;
      current.webFilaments.rotation.x = Math.sin(simTime * 0.11) * 0.03;
      const fMat = current.webFilaments.material as THREE.ShaderMaterial;
      if ('uTime' in fMat.uniforms) fMat.uniforms.uTime.value = simTime;
    }
    if (current.tidalArcLines) {
      const tfMat = current.tidalArcLines.material as THREE.ShaderMaterial;
      if ('uTime' in tfMat.uniforms) tfMat.uniforms.uTime.value = simTime;
    }
    if (current.sgraRingMat && 'uTime' in current.sgraRingMat.uniforms) {
      current.sgraRingMat.uniforms.uTime.value = simTime;
    }
    if (current.sgraHaloMat && 'uTime' in current.sgraHaloMat.uniforms) {
      current.sgraHaloMat.uniforms.uTime.value = simTime;
    }
    if (current.tidalArcPts) {
      const tpMat = current.tidalArcPts.material as THREE.ShaderMaterial;
      if ('uTime' in tpMat.uniforms) tpMat.uniforms.uTime.value = simTime;
      const curves = current.tidalArcPts.userData.tidalCurves as THREE.QuadraticBezierCurve3[] | undefined;
      const meta = current.tidalArcPts.userData.tidalMeta as Array<{ u: number; speed: number; curveIdx: number; off: THREE.Vector3 }> | undefined;
      if (curves && meta) {
        const posAttr = current.tidalArcPts.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        for (let i = 0; i < meta.length; i++) {
          const m = meta[i];
          const u = (m.u + simTime * m.speed) % 1.0;
          curves[m.curveIdx].getPoint(u, tmpArcPt);
          const env = Math.sin(u * Math.PI);
          arr[i * 3] = tmpArcPt.x + m.off.x * env;
          arr[i * 3 + 1] = tmpArcPt.y + m.off.y * env;
          arr[i * 3 + 2] = tmpArcPt.z + m.off.z * env;
        }
        posAttr.needsUpdate = true;
      }
    }
  }

  function tick() {
    if (disposed || contextLost) return;
    rafId = 0;
    const now = performance.now();
    const dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 0.016;
    lastNow = now;
    let animating = false;
    if (flyAnim) {
      const t = Math.min(1, (now - flyAnim.startTime) / flyAnim.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      camera.position.lerpVectors(flyAnim.fromPos, flyAnim.toPos, ease);
      controls.target.lerpVectors(flyAnim.fromTarget, flyAnim.toTarget, ease);
      if (t >= 1) flyAnim = null;
      else animating = true;
    }
    if (playing) {
      advanceDeep(dt * SPEED_STEPS[speedIdx]);
      animating = true;
    }
    const moved = controls.update();
    renderOnce();
    if (moved || animating) rafId = requestAnimationFrame(tick);
  }

  function schedule() {
    if (!disposed && !contextLost && !rafId) rafId = requestAnimationFrame(tick);
  }

  function snapCamera() {
    flyAnim = null;
    stopAnim();
    controls.target.copy(current.focus);
    camera.position.copy(current.focus).add(current.camOffset);
    controls.update();
    renderOnce();
    if (playing) schedule();
  }

  function rebuild() {
    activeObj = null;
    flyAnim = null;
    scene.remove(current.group);
    disposeGroup(current.group);
    current = buildLayerScene(layer, mode);
    scene.add(current.group);
    syncShaderScale();
    rebuildPins();
    snapCamera();
  }

  function syncShaderScale() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const h = Math.max(180, host.clientHeight || 240);
    const scale = (h * dpr * 0.5) / Math.tan(THREE.MathUtils.degToRad(42 * 0.5));
    scene.traverse((obj) => {
      if (obj instanceof THREE.Points && obj.material instanceof THREE.ShaderMaterial && 'uScale' in obj.material.uniforms) {
        obj.material.uniforms.uScale.value = obj.material.userData.sizeAttenuated ? scale : dpr;
      }
    });
  }

  function resize() {
    if (disposed) return;
    const w = Math.max(200, host.clientWidth || 300);
    const h = Math.max(180, host.clientHeight || 240);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    syncShaderScale();
    renderOnce();
  }

  const ro = new ResizeObserver(resize);
  ro.observe(host);
  controls.addEventListener('start', () => { flyAnim = null; });
  controls.addEventListener('change', schedule);
  const onLost = (ev: Event) => {
    ev.preventDefault();
    contextLost = true;
    stopAnim();
  };
  const onRestored = () => {
    contextLost = false;
    renderOnce();
    if (playing) schedule();
  };
  renderer.domElement.addEventListener('webglcontextlost', onLost);
  renderer.domElement.addEventListener('webglcontextrestored', onRestored);

  rebuildPins();
  resize();
  snapCamera();

  return {
    localize(nextLang: Lang) {
      lang = nextLang;
      renderer.domElement.setAttribute('aria-label', cosmicDeepLabels(lang).title);
      rebuildPins();
      projectPins();
    },
    setLayer(nextLayer: CosmicLayerId) {
      if (nextLayer === layer) return;
      layer = nextLayer;
      rebuild();
    },
    setScaleMode(nextMode: OuterSolarScaleMode) {
      if (nextMode === mode) return;
      mode = nextMode;
      rebuild();
    },
    focus(id: CosmicObjectId | null) {
      focusObject(id, false);
    },
    dispose() {
      disposed = true;
      flyAnim = null;
      stopAnim();
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      disposeGroup(current.group);
      backdrop.geometry.dispose();
      (backdrop.material as THREE.Material).dispose();
      renderer.dispose();
      host.replaceChildren();
    },
  };
}
