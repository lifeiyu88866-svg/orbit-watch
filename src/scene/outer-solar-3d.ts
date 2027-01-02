import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  DEEP_SPACE_PROBES,
  EARTH_REF_J2000,
  OUTER_SOLAR_BANDS,
  OUTER_SOLAR_MAX_AU,
  cosmicDeepLabels,
  formatCosmicDistance,
  j2000EclipticToSceneVec,
  outerSolarLabels,
  outerSolarScenePosition,
  outerSolarSceneRadius,
  suggestedCosmicCameraFar,
  type OuterSolarScaleMode,
  type OuterSolarTargetId,
} from '../orbit/cosmic-scale';
import type { Lang } from '../i18n';

export interface OuterSolar3DApi {
  localize(lang: Lang): void;
  setScaleMode(mode: OuterSolarScaleMode): void;
  focus(target: OuterSolarTargetId): void;
  dispose(): void;
}

type PinId = 'earth' | 'jwst' | 'newhorizons' | 'voyager2' | 'voyager1' | 'heliopause' | 'oort';

interface SceneSet {
  group: THREE.Group;
  targets: Record<OuterSolarTargetId, { pos: THREE.Vector3; camOffset: THREE.Vector3 }>;
  pins: Record<PinId, THREE.Vector3>;
  heliopauseMat: THREE.ShaderMaterial;
  solarWindMat: THREE.ShaderMaterial;
  kuiper: THREE.Points;
  kuiperMat: THREE.ShaderMaterial;
  oort: THREE.Points;
  earthAngle0: number;
  earthR: number;
  l2Offset: number;
  earthMesh: THREE.Mesh;
  earthHalo: THREE.Sprite;
  jwstMesh: THREE.Mesh;
  jwstHalo: THREE.Sprite;
  l2Line: THREE.Line;
  pulses: Array<{ sprite: THREE.Sprite; end: THREE.Vector3; phase: number; speed: number; baseSize: number }>;
}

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
const SPEED_STEPS = [1, 3, 8] as const;
const SPEED_ARIA: Record<Lang, string> = {
  en: 'Animation speed', zh: '动画倍率', ja: '再生速度', ko: '재생 속도',
  ru: 'Скорость анимации', es: 'Velocidad', pt: 'Velocidade', fr: 'Vitesse',
};

const LOG_MAX_R = 48;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeGlowSprite(hex: string, size: number, opacity = 0.9): THREE.Sprite {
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

function makeRingLine(radius: number, color: string, opacity: number, segments = 128, dashed = false): THREE.Line {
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

function makeStarfield(radius: number): THREE.Points {
  const rng = mulberry32(99101);
  const count = 900;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const alphas = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const u = rng();
    const v = rng();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const r = radius * (0.92 + rng() * 0.08);
    pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = r * Math.cos(phi);
    pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const tint = 0.72 + rng() * 0.28;
    const temp = rng();
    col[i * 3] = tint * (temp < 0.25 ? 1.0 : temp > 0.7 ? 0.78 : 0.94);
    col[i * 3 + 1] = tint * (temp < 0.25 ? 0.88 : temp > 0.7 ? 0.88 : 0.96);
    col[i * 3 + 2] = tint * (temp < 0.25 ? 0.72 : 1.0);
    sizes[i] = 1.6 + Math.pow(rng(), 2.8) * 4.4;
    alphas[i] = 0.35 + rng() * 0.6;
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geom.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  return new THREE.Points(geom, makeSoftParticleMaterial(1.0, false));
}

function makeSoftParticleMaterial(dprScale: number, additive: boolean, twinkle = 0): THREE.ShaderMaterial {
  const animated = twinkle > 0;
  return new THREE.ShaderMaterial({
    uniforms: {
      uDpr: { value: Math.min(window.devicePixelRatio || 1, 2) * dprScale },
      uTime: { value: 0 },
      uTwinkle: { value: twinkle },
    },
    vertexShader: `
      attribute vec3 color;
      attribute float aSize;
      attribute float aAlpha;
      ${animated ? 'attribute float aPhase;' : ''}
      varying vec3 vColor;
      varying float vAlpha;
      uniform float uDpr;
      ${animated ? 'uniform float uTime; uniform float uTwinkle;' : ''}
      void main() {
        vColor = color;
        ${animated
          ? 'float shimmer = 1.0 - uTwinkle + uTwinkle * (0.52 + 0.48 * sin(uTime * 2.1 + aPhase)); vAlpha = aAlpha * shimmer;'
          : 'vAlpha = aAlpha;'}
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uDpr${animated ? ' * (1.0 + uTwinkle * 0.14 * sin(uTime * 1.7 + aPhase * 1.3))' : ''};
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
        if (d > 1.0) discard;
        float glow = exp(-d * d * 3.4) * (1.0 - smoothstep(0.75, 1.0, d));
        gl_FragColor = vec4(vColor, vAlpha * glow);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

function makeHeliopauseBubble(radius: number, tintHex: string): THREE.Mesh {
  const col = new THREE.Color(tintHex);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColorInner: { value: new THREE.Color('#274c77') },
      uColorRim: { value: col },
      uColorBow: { value: new THREE.Color('#ffd08a') },
      uBowDir: { value: new THREE.Vector3(0.45, 0.25, 0.85).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColorInner;
      uniform vec3 uColorRim;
      uniform vec3 uColorBow;
      uniform vec3 uBowDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndotv = abs(dot(normalize(vWorldNormal), viewDir));
        float fresnel = pow(1.0 - ndotv, 2.6);
        float bow = pow(max(0.0, dot(normalize(vWorldNormal), uBowDir)), 2.0);
        vec3 nPos = normalize(vWorldPos);
        float waveA = sin(dot(nPos, uBowDir) * 14.0 - uTime * 2.2);
        float waveB = sin(nPos.y * 10.0 + nPos.x * 6.0 - uTime * 1.45);
        float ripple = 0.78 + 0.18 * waveA + 0.10 * waveB;
        vec3 c = mix(uColorInner, uColorRim, fresnel * 0.92 + 0.18);
        c = mix(c, uColorBow, bow * fresnel * 0.55);
        float alpha = (0.05 + fresnel * 0.56) * ripple;
        gl_FragColor = vec4(c, alpha);
      }
    `,
    transparent: true,
    side: THREE.FrontSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), mat);
}

function makeSolarWindOutflow(innerR: number, outerR: number): THREE.Points {
  const rng = mulberry32(202701);
  const count = 900;
  const dummyPos = new Float32Array(count * 3);
  const dirs = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const speeds = new Float32Array(count);
  const sizes = new Float32Array(count);
  const alphas = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const theta = rng() * Math.PI * 2;
    // Concentrate ~38% near ecliptic sheet (slow wind) and rest across polar latitudes (fast wind)
    const sinLat = rng() < 0.38 ? (rng() * 2 - 1) * 0.42 : rng() * 2 - 1;
    const cosLat = Math.sqrt(Math.max(0, 1 - sinLat * sinLat));
    dirs[i * 3] = Math.cos(theta) * cosLat;
    dirs[i * 3 + 1] = sinLat;
    dirs[i * 3 + 2] = Math.sin(theta) * cosLat;
    phases[i] = rng();
    const isPolar = Math.abs(sinLat) > 0.45;
    speeds[i] = (isPolar ? 0.95 : 0.62) + rng() * 0.45;
    sizes[i] = 2.2 + Math.pow(rng(), 2.0) * 2.8;
    alphas[i] = 0.28 + rng() * 0.30;
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
  geom.setAttribute('aDir', new THREE.BufferAttribute(dirs, 3));
  geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geom.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
  geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geom.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  // Ensure frustum culling never drops the radial shell regardless of camera target
  geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), outerR * 1.1);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uInnerR: { value: innerR },
      uOuterR: { value: outerR },
      uDpr: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uInnerColor: { value: new THREE.Color('#ffda8c') },
      uOuterColor: { value: new THREE.Color('#74c8f2') },
    },
    vertexShader: `
      attribute vec3 aDir;
      attribute float aPhase;
      attribute float aSpeed;
      attribute float aSize;
      attribute float aAlpha;
      uniform float uTime;
      uniform float uInnerR;
      uniform float uOuterR;
      uniform float uDpr;
      uniform vec3 uInnerColor;
      uniform vec3 uOuterColor;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float frac = fract(aPhase + uTime * aSpeed * 0.14);
        float r = mix(uInnerR, uOuterR, frac);
        vec3 p = aDir * r;
        float fadeIn = smoothstep(0.0, 0.14, frac);
        float fadeOut = 1.0 - smoothstep(0.68, 1.0, frac);
        vColor = mix(uInnerColor, uOuterColor, smoothstep(0.04, 0.82, frac));
        vAlpha = aAlpha * fadeIn * fadeOut;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uDpr * (0.75 + 0.45 * (1.0 - frac));
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
        if (d > 1.0) discard;
        float glow = exp(-d * d * 3.1) * (1.0 - smoothstep(0.68, 1.0, d));
        gl_FragColor = vec4(vColor, vAlpha * glow);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return new THREE.Points(geom, mat);
}

function buildSceneSet(mode: OuterSolarScaleMode): SceneSet {
  const group = new THREE.Group();
  const radiusFor = (au: number) => (mode === 'true' ? au : outerSolarSceneRadius(au, LOG_MAX_R));

  // Sun origin
  const sunR = mode === 'true' ? 0.08 : 0.65;
  const sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(sunR, 18, 14),
    new THREE.MeshBasicMaterial({ color: '#ffd888' }),
  );
  group.add(sunMesh);
  group.add(makeGlowSprite('#ffbe63', sunR * (mode === 'true' ? 8 : 7.5), 0.85));

  // Ecliptic reference rings
  const earthR = radiusFor(EARTH_REF_J2000.radiusAU);
  const kIn = radiusFor(OUTER_SOLAR_BANDS.kuiper.innerAU);
  const kOut = radiusFor(OUTER_SOLAR_BANDS.kuiper.outerAU);
  const helioR = radiusFor(OUTER_SOLAR_BANDS.heliopause.radiusAU);
  const oortIn = radiusFor(OUTER_SOLAR_BANDS.oort.innerAU);
  const oortOut = radiusFor(OUTER_SOLAR_BANDS.oort.outerAU);

  group.add(makeRingLine(earthR, '#58a8ff', 0.45, 96));
  group.add(makeRingLine(kIn, OUTER_SOLAR_BANDS.kuiper.color, 0.36, 128));
  group.add(makeRingLine(kOut, OUTER_SOLAR_BANDS.kuiper.color, 0.36, 128));
  group.add(makeRingLine(helioR, OUTER_SOLAR_BANDS.heliopause.color, 0.52, 128));
  group.add(makeRingLine(oortIn, OUTER_SOLAR_BANDS.oort.color, 0.2, 128, true));
  group.add(makeRingLine(oortOut, OUTER_SOLAR_BANDS.oort.color, 0.28, 128, true));

  // Kuiper Belt (30–50 AU) particle torus
  const rngKuiper = mulberry32(3050);
  const kCount = 1900;
  const kPos = new Float32Array(kCount * 3);
  const kCol = new Float32Array(kCount * 3);
  const kSize = new Float32Array(kCount);
  const kAlpha = new Float32Array(kCount);
  const kPhase = new Float32Array(kCount);
  const kColorA = new THREE.Color('#8ecae6');
  const kColorB = new THREE.Color('#c8e7f5');
  const tmpCol = new THREE.Color();
  for (let i = 0; i < kCount; i++) {
    const au = OUTER_SOLAR_BANDS.kuiper.innerAU
      + (OUTER_SOLAR_BANDS.kuiper.outerAU - OUTER_SOLAR_BANDS.kuiper.innerAU) * Math.pow(rngKuiper(), 0.85);
    const r = radiusFor(au);
    const theta = rngKuiper() * Math.PI * 2;
    const incl = ((rngKuiper() + rngKuiper() + rngKuiper()) / 3 - 0.5) * (24 * Math.PI / 180);
    kPos[i * 3] = Math.cos(theta) * Math.cos(incl) * r;
    kPos[i * 3 + 1] = Math.sin(incl) * r;
    kPos[i * 3 + 2] = Math.sin(theta) * Math.cos(incl) * r;
    tmpCol.lerpColors(kColorA, kColorB, rngKuiper());
    kCol[i * 3] = tmpCol.r;
    kCol[i * 3 + 1] = tmpCol.g;
    kCol[i * 3 + 2] = tmpCol.b;
    kSize[i] = (mode === 'true' ? 2.8 : 2.6) + Math.pow(rngKuiper(), 2.2) * 3.8;
    kAlpha[i] = 0.32 + rngKuiper() * 0.58;
    kPhase[i] = rngKuiper() * Math.PI * 2;
  }
  const kGeom = new THREE.BufferGeometry();
  kGeom.setAttribute('position', new THREE.BufferAttribute(kPos, 3));
  kGeom.setAttribute('color', new THREE.BufferAttribute(kCol, 3));
  kGeom.setAttribute('aSize', new THREE.BufferAttribute(kSize, 1));
  kGeom.setAttribute('aAlpha', new THREE.BufferAttribute(kAlpha, 1));
  kGeom.setAttribute('aPhase', new THREE.BufferAttribute(kPhase, 1));
  const kuiperMat = makeSoftParticleMaterial(1.0, true, 0.55);
  const kuiper = new THREE.Points(kGeom, kuiperMat);
  group.add(kuiper);

  // Heliopause (~120 AU) soft Fresnel translucent plasma bubble (zero wireframe!)
  const helioBubble = makeHeliopauseBubble(helioR, OUTER_SOLAR_BANDS.heliopause.color);
  const solarWind = makeSolarWindOutflow(Math.max(sunR * 1.8, mode === 'true' ? 1.5 : 1.0), helioR * 1.04);
  group.add(solarWind);
  const solarWindMat = solarWind.material as THREE.ShaderMaterial;
  const heliopauseMat = helioBubble.material as THREE.ShaderMaterial;
  group.add(helioBubble);

  // Oort Cloud (2,000–100,000 AU) spherical reservoir
  const rngOort = mulberry32(2000100);
  const oCount = 2400;
  const oPos = new Float32Array(oCount * 3);
  const oCol = new Float32Array(oCount * 3);
  const oSize = new Float32Array(oCount);
  const oAlpha = new Float32Array(oCount);
  const logOIn = Math.log10(OUTER_SOLAR_BANDS.oort.innerAU);
  const logOOut = Math.log10(OUTER_SOLAR_BANDS.oort.outerAU);
  const oColorA = new THREE.Color('#6f9df0');
  const oColorB = new THREE.Color('#cfe1ff');
  for (let i = 0; i < oCount; i++) {
    const au = 10 ** (logOIn + rngOort() * (logOOut - logOIn));
    const r = radiusFor(au);
    const u = rngOort();
    const v = rngOort();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    oPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    oPos[i * 3 + 1] = r * Math.cos(phi);
    oPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    tmpCol.lerpColors(oColorA, oColorB, rngOort());
    oCol[i * 3] = tmpCol.r;
    oCol[i * 3 + 1] = tmpCol.g;
    oCol[i * 3 + 2] = tmpCol.b;
    oSize[i] = 2.0 + Math.pow(rngOort(), 2.1) * 3.8;
    oAlpha[i] = 0.24 + rngOort() * 0.46;
  }
  const oGeom = new THREE.BufferGeometry();
  oGeom.setAttribute('position', new THREE.BufferAttribute(oPos, 3));
  oGeom.setAttribute('color', new THREE.BufferAttribute(oCol, 3));
  oGeom.setAttribute('aSize', new THREE.BufferAttribute(oSize, 1));
  oGeom.setAttribute('aAlpha', new THREE.BufferAttribute(oAlpha, 1));
  const oort = new THREE.Points(oGeom, makeSoftParticleMaterial(1.0, true));
  group.add(oort);

  // Exact J2000/ICRF positions for Earth, JWST, New Horizons, Voyager 2, and Voyager 1
  const earthP = outerSolarScenePosition(EARTH_REF_J2000, mode, LOG_MAX_R);
  const earthVec = new THREE.Vector3(earthP.x, earthP.y, earthP.z);

  const jwstProbe = DEEP_SPACE_PROBES.find((p) => p.id === 'jwst')!;
  const nhProbe = DEEP_SPACE_PROBES.find((p) => p.id === 'newhorizons')!;
  const voy2Probe = DEEP_SPACE_PROBES.find((p) => p.id === 'voyager2')!;
  const voyagerProbe = DEEP_SPACE_PROBES.find((p) => p.id === 'voyager1')!;
  const jwstP = outerSolarScenePosition(jwstProbe.vecAU, mode, LOG_MAX_R);
  const nhP = outerSolarScenePosition(nhProbe.vecAU, mode, LOG_MAX_R);
  const voy2P = outerSolarScenePosition(voy2Probe.vecAU, mode, LOG_MAX_R);
  const voyagerP = outerSolarScenePosition(voyagerProbe.vecAU, mode, LOG_MAX_R);
  const jwstVec = new THREE.Vector3(jwstP.x, jwstP.y, jwstP.z);
  const nhVec = new THREE.Vector3(nhP.x, nhP.y, nhP.z);
  const voy2Vec = new THREE.Vector3(voy2P.x, voy2P.y, voy2P.z);
  const voyagerVec = new THREE.Vector3(voyagerP.x, voyagerP.y, voyagerP.z);

  // Earth marker
  const earthMarkerR = mode === 'true' ? 0.0022 : 0.36;
  const earthMesh = new THREE.Mesh(
    new THREE.SphereGeometry(earthMarkerR, 14, 12),
    new THREE.MeshBasicMaterial({ color: '#58b4ff' }),
  );
  earthMesh.position.copy(earthVec);
  group.add(earthMesh);
  const earthHalo = makeGlowSprite('#58b4ff', earthMarkerR * (mode === 'true' ? 8 : 6.5), 0.9);
  earthHalo.position.copy(earthVec);
  group.add(earthHalo);

  // JWST marker (positioned at exact anti-sunward L2 offset relative to Earth)
  const jwstMarkerR = mode === 'true' ? 0.0018 : 0.34;
  const jwstMesh = new THREE.Mesh(
    new THREE.OctahedronGeometry(jwstMarkerR),
    new THREE.MeshBasicMaterial({ color: jwstProbe.color }),
  );
  jwstMesh.position.copy(jwstVec);
  group.add(jwstMesh);
  const jwstHalo = makeGlowSprite(jwstProbe.color, jwstMarkerR * (mode === 'true' ? 9 : 7), 0.95);
  jwstHalo.position.copy(jwstVec);
  group.add(jwstHalo);

  // Earth -> JWST L2 vector line
  const l2Line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([earthVec, jwstVec]),
    new THREE.LineBasicMaterial({ color: '#f5cb5c', transparent: true, opacity: 0.72 }),
  );
  group.add(l2Line);

  // New Horizons (66.4 AU) & Voyager 2 (144.9 AU) markers + trajectory rays
  const pulses: SceneSet['pulses'] = [];
  const addPulse = (end: THREE.Vector3, color: string, phase: number, speed: number, baseSize: number) => {
    const sprite = makeGlowSprite(color, baseSize, 0.96);
    sprite.position.copy(end).multiplyScalar(phase);
    group.add(sprite);
    pulses.push({ sprite, end: end.clone(), phase, speed, baseSize });
  };
  const addOuterProbe = (vec: THREE.Vector3, color: string, rTrue: number, rLog: number) => {
    const r = mode === 'true' ? rTrue : rLog;
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(r),
      new THREE.MeshBasicMaterial({ color }),
    );
    mesh.position.copy(vec);
    group.add(mesh);
    const halo = makeGlowSprite(color, r * 7.2, 0.96);
    halo.position.copy(vec);
    group.add(halo);
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), vec]),
      new THREE.LineDashedMaterial({
        color,
        transparent: true,
        opacity: 0.58,
        dashSize: mode === 'true' ? 5 : 0.85,
        gapSize: mode === 'true' ? 3.5 : 0.55,
      }),
    );
    line.computeLineDistances();
    group.add(line);
    addPulse(vec, color, Math.random() * 0.6, 0.24, r * 5.2);
  };
  addOuterProbe(nhVec, nhProbe.color, 1.35, 0.44);
  addOuterProbe(voy2Vec, voy2Probe.color, 1.65, 0.5);

  // Voyager 1 marker + heliocentric trajectory ray passing through Heliopause
  const voyMarkerR = mode === 'true' ? 1.8 : 0.55;
  const voyMesh = new THREE.Mesh(
    new THREE.OctahedronGeometry(voyMarkerR),
    new THREE.MeshBasicMaterial({ color: voyagerProbe.color }),
  );
  voyMesh.position.copy(voyagerVec);
  group.add(voyMesh);
  const voyHalo = makeGlowSprite(voyagerProbe.color, voyMarkerR * 7.5, 1.0);
  voyHalo.position.copy(voyagerVec);
  group.add(voyHalo);

  const voyLineGeom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), voyagerVec]);
  const voyLine = new THREE.Line(
    voyLineGeom,
    new THREE.LineDashedMaterial({
      color: voyagerProbe.color,
      transparent: true,
      opacity: 0.65,
      dashSize: mode === 'true' ? 6 : 0.9,
      gapSize: mode === 'true' ? 4 : 0.6,
    }),
  );
  voyLine.computeLineDistances();
  group.add(voyLine);
  addPulse(voyagerVec, voyagerProbe.color, 0.15, 0.28, voyMarkerR * 5.6);
  addPulse(voyagerVec, '#ffffff', 0.65, 0.28, voyMarkerR * 4.2);

  // Compute Voyager outward camera normal from real J2000 direction
  const voyDir = j2000EclipticToSceneVec(voyagerProbe.vecAU);
  const voyUnit = new THREE.Vector3(voyDir.x, voyDir.y, voyDir.z).normalize();
  const nhDir = j2000EclipticToSceneVec(nhProbe.vecAU);
  const nhUnit = new THREE.Vector3(nhDir.x, nhDir.y, nhDir.z).normalize();
  const voy2Dir = j2000EclipticToSceneVec(voy2Probe.vecAU);
  const voy2Unit = new THREE.Vector3(voy2Dir.x, voy2Dir.y, voy2Dir.z).normalize();

  const targets: SceneSet['targets'] = {
    jwst: {
      pos: jwstVec.clone(),
      camOffset: mode === 'true' ? new THREE.Vector3(0.032, 0.022, 0.036) : new THREE.Vector3(4.5, 3.2, 5.2),
    },
    kuiper: {
      pos: new THREE.Vector3(0, 0, 0),
      camOffset: mode === 'true' ? new THREE.Vector3(0, 68, 92) : new THREE.Vector3(0, 26, 36),
    },
    newhorizons: {
      pos: nhVec.clone(),
      camOffset: mode === 'true'
        ? nhUnit.clone().multiplyScalar(32).add(new THREE.Vector3(24, 18, 22))
        : nhUnit.clone().multiplyScalar(11).add(new THREE.Vector3(9, 7, 10)),
    },
    heliopause: {
      pos: new THREE.Vector3(0, 0, 0),
      camOffset: mode === 'true' ? new THREE.Vector3(-125, 115, 225) : new THREE.Vector3(-22, 24, 52),
    },
    voyager2: {
      pos: voy2Vec.clone(),
      camOffset: mode === 'true'
        ? voy2Unit.clone().multiplyScalar(58).add(new THREE.Vector3(34, -22, 32))
        : voy2Unit.clone().multiplyScalar(13).add(new THREE.Vector3(10, -7, 11)),
    },
    voyager1: {
      pos: voyagerVec.clone(),
      camOffset: mode === 'true'
        ? voyUnit.clone().multiplyScalar(68).add(new THREE.Vector3(-34, 28, 34))
        : voyUnit.clone().multiplyScalar(14).add(new THREE.Vector3(-10, 8, 12)),
    },
    oort: {
      pos: new THREE.Vector3(0, 0, 0),
      camOffset: mode === 'true' ? new THREE.Vector3(0, 125_000, 195_000) : new THREE.Vector3(0, 48, 86),
    },
  };

  // Pin anchors for clickable projected labels
  const pins: SceneSet['pins'] = {
    earth: earthVec.clone(),
    jwst: jwstVec.clone(),
    newhorizons: nhVec.clone(),
    voyager2: voy2Vec.clone(),
    voyager1: voyagerVec.clone(),
    heliopause: new THREE.Vector3(helioR * 0.92, helioR * 0.36, 0),
    oort: new THREE.Vector3(-oortOut * 0.65, oortOut * 0.42, oortOut * 0.25),
  };

  const earthAngle0 = Math.atan2(earthVec.z, earthVec.x);
  const l2Offset = Math.max(jwstVec.length() - earthVec.length(), mode === 'true' ? 0.01 : 0.9);
  return {
    group, targets, pins,
    heliopauseMat, solarWindMat, kuiper, kuiperMat, oort,
    earthAngle0, earthR: earthVec.length(), l2Offset,
    earthMesh, earthHalo, jwstMesh, jwstHalo, l2Line,
    pulses,
  };
}

function disposeGroup(group: THREE.Object3D) {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) m.dispose();
    } else if (obj instanceof THREE.Sprite) {
      obj.material.map?.dispose();
      obj.material.dispose();
    }
  });
}

export function mountOuterSolar3D(
  host: HTMLElement,
  initialLang: Lang,
  opts: {
    initialMode?: OuterSolarScaleMode;
    onSelectTarget?: (target: OuterSolarTargetId) => void;
    onUnavailable?: () => void;
  } = {},
): OuterSolar3DApi | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  } catch {
    opts.onUnavailable?.();
    return null;
  }

  let lang: Lang = initialLang;
  let mode: OuterSolarScaleMode = opts.initialMode ?? 'log';
  let activeTarget: OuterSolarTargetId = 'heliopause';
  let disposed = false;
  let contextLost = false;
  let rafId = 0;
  let lastNow = 0;
  let simTime = 0;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor('#030812', 1);
  renderer.domElement.className = 'cosmic-3d-canvas';
  renderer.domElement.setAttribute('aria-label', outerSolarLabels(lang).sectionTitle);

  const pinLayer = document.createElement('div');
  pinLayer.className = 'cosmic-3d-pins';
  const pinButtons: Record<PinId, HTMLButtonElement> = {
    earth: document.createElement('button'),
    jwst: document.createElement('button'),
    newhorizons: document.createElement('button'),
    voyager2: document.createElement('button'),
    voyager1: document.createElement('button'),
    heliopause: document.createElement('button'),
    oort: document.createElement('button'),
  };
  (Object.keys(pinButtons) as PinId[]).forEach((id) => {
    const btn = pinButtons[id];
    btn.type = 'button';
    btn.className = 'cosmic-3d-pin';
    btn.dataset.pin = id;
    btn.addEventListener('click', () => {
      const targetId: OuterSolarTargetId = id === 'earth' ? 'jwst' : id;
      focus(targetId);
      opts.onSelectTarget?.(targetId);
    });
    pinLayer.append(btn);
  });

  const scaleBar = document.createElement('div');
  scaleBar.className = 'cosmic-3d-scalebar';
  scaleBar.setAttribute('aria-live', 'off');
  const scaleBarLine = document.createElement('span');
  scaleBarLine.className = 'cosmic-3d-scalebar-line';
  scaleBarLine.setAttribute('aria-hidden', 'true');
  const scaleBarLabel = document.createElement('span');
  scaleBarLabel.className = 'cosmic-3d-scalebar-label';
  scaleBar.append(scaleBarLine, scaleBarLabel);
  const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  let playing = !reducedMotion();
  let speedIdx = 0;
  const ctrlBar = document.createElement('div');
  ctrlBar.className = 'cosmic-3d-controls';
  const speedBtn = document.createElement('button');
  speedBtn.id = 'outer-solar-speed';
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
  const playBtn = document.createElement('button');
  playBtn.id = 'outer-solar-play';
  playBtn.type = 'button';
  playBtn.className = 'cosmic-3d-play';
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
    else if (animDur <= 0) stopAnim();
  });
  ctrlBar.append(speedBtn, playBtn);
  pinLayer.append(scaleBar, ctrlBar);

  host.replaceChildren(renderer.domElement, pinLayer);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 450);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 0.004;
  controls.maxDistance = 320_000;

  const stars = makeStarfield(mode === 'true' ? 360_000 : 180);
  scene.add(stars);

  let currentSet = buildSceneSet(mode);
  scene.add(currentSet.group);

  let animStart = 0;
  let animDur = 0;
  const fromPos = new THREE.Vector3();
  const fromTgt = new THREE.Vector3();
  const toPos = new THREE.Vector3();
  const toTgt = new THREE.Vector3();
  const projVec = new THREE.Vector3();

  function updatePinLabels() {
    const l = outerSolarLabels(lang);
    pinButtons.earth.textContent = l.earthRef;
    pinButtons.jwst.textContent = l.targets.jwst;
    pinButtons.newhorizons.textContent = l.targets.newhorizons;
    pinButtons.voyager2.textContent = l.targets.voyager2;
    pinButtons.voyager1.textContent = l.targets.voyager1;
    pinButtons.heliopause.textContent = l.targets.heliopause;
    pinButtons.oort.textContent = l.targets.oort;
    renderer.domElement.setAttribute('aria-label', l.sectionTitle);
    syncPlayBtn();
  }

  function updateCameraClips() {
    const dist = Math.max(0.002, camera.position.distanceTo(controls.target));
    const minFar = mode === 'true' ? suggestedCosmicCameraFar(OUTER_SOLAR_MAX_AU) : 450;
    camera.near = Math.max(0.0005, dist * 0.002);
    camera.far = Math.max(minFar, dist * 8);
    camera.updateProjectionMatrix();
  }

  function projectPins() {
    const w = host.clientWidth || 300;
    const h = host.clientHeight || 240;
    (Object.keys(pinButtons) as PinId[]).forEach((id) => {
      const btn = pinButtons[id];
      projVec.copy(currentSet.pins[id]).project(camera);
      const visible = projVec.z >= -1 && projVec.z <= 1
        && projVec.x >= -1.02 && projVec.x <= 1.02
        && projVec.y >= -1.02 && projVec.y <= 1.02;
      if (!visible) {
        btn.hidden = true;
        return;
      }
      const rawX = (projVec.x * 0.5 + 0.5) * w;
      const rawY = (-projVec.y * 0.5 + 0.5) * h;
      const x = Math.max(40, Math.min(w - 40, rawX));
      const bottomPad = x < w * 0.55 ? 28 : 16;
      const y = Math.max(16, Math.min(h - bottomPad, rawY));
      btn.hidden = false;
      btn.style.left = `${x.toFixed(1)}px`;
      btn.style.top = `${y.toFixed(1)}px`;
      const active = (id === 'earth' && activeTarget === 'jwst') || id === activeTarget;
      btn.dataset.active = String(active);
    });
  }

  function pickNiceScaleAu(targetAu: number): number {
    if (!Number.isFinite(targetAu) || targetAu <= 0) return 1;
    const exp = Math.floor(Math.log10(targetAu));
    const base = 10 ** exp;
    const norm = targetAu / base;
    const step = norm >= 7.5 ? 10 : norm >= 3.5 ? 5 : norm >= 1.8 ? 2.5 : norm >= 1.4 ? 2 : 1;
    return step * base;
  }

  function updateScaleBar() {
    const w = host.clientWidth || 300;
    const h = host.clientHeight || 240;
    if (mode === 'log') {
      scaleBar.dataset.mode = 'log';
      scaleBarLine.style.width = `${Math.min(48, Math.max(28, Math.round(w * 0.12)))}px`;
      scaleBarLabel.textContent = `${cosmicDeepLabels(lang).telemetry.scaleLogPrefix} · 0–${formatCosmicDistance(OUTER_SOLAR_MAX_AU, lang).primary}`;
      return;
    }
    scaleBar.dataset.mode = 'true';
    const dist = Math.max(controls.minDistance, camera.position.distanceTo(controls.target));
    const visH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const auPerPx = visH / Math.max(120, h);
    const maxBarPx = Math.min(126, Math.max(62, Math.round(w * 0.34)));
    const minBarPx = 36;
    let niceAu = pickNiceScaleAu(maxBarPx * 0.72 * auPerPx);
    let barPx = niceAu / Math.max(auPerPx, 1e-12);
    if (barPx > maxBarPx) {
      niceAu = pickNiceScaleAu(maxBarPx * 0.52 * auPerPx);
      barPx = niceAu / Math.max(auPerPx, 1e-12);
    } else if (barPx < minBarPx) {
      niceAu = pickNiceScaleAu(minBarPx * 1.4 * auPerPx);
      barPx = niceAu / Math.max(auPerPx, 1e-12);
    }
    const clampedPx = Math.max(24, Math.min(maxBarPx, Math.round(barPx)));
    scaleBarLine.style.width = `${clampedPx}px`;
    scaleBarLabel.textContent = formatCosmicDistance(niceAu, lang).primary;
  }

  function renderOnce() {
    if (disposed) return;
    updateCameraClips();
    renderer.render(scene, camera);
    projectPins();
    updateScaleBar();
  }

  function stopAnim() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    animDur = 0;
    lastNow = 0;
  }

  function advanceScene(dt: number) {
    simTime += dt;
    currentSet.heliopauseMat.uniforms.uTime.value = simTime;
    currentSet.solarWindMat.uniforms.uTime.value = simTime;
    currentSet.kuiperMat.uniforms.uTime.value = simTime;
    currentSet.kuiper.rotation.y = simTime * 0.085;
    currentSet.kuiper.rotation.x = Math.sin(simTime * 0.14) * 0.014;
    currentSet.oort.rotation.y = simTime * 0.012;
    currentSet.oort.rotation.x = Math.sin(simTime * 0.06) * 0.025;
    // Earth & JWST slowly orbit Sun while keeping L2 strictly anti-sunward
    const a = currentSet.earthAngle0 + simTime * 0.28;
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    const er = currentSet.earthR;
    const jr = er + currentSet.l2Offset;
    currentSet.earthMesh.position.set(cosA * er, 0, sinA * er);
    currentSet.earthHalo.position.copy(currentSet.earthMesh.position);
    currentSet.jwstMesh.position.set(cosA * jr, 0, sinA * jr);
    currentSet.jwstHalo.position.copy(currentSet.jwstMesh.position);
    const posAttr = currentSet.l2Line.geometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.setXYZ(0, cosA * er, 0, sinA * er);
    posAttr.setXYZ(1, cosA * jr, 0, sinA * jr);
    posAttr.needsUpdate = true;
    currentSet.pins.earth.copy(currentSet.earthMesh.position);
    currentSet.pins.jwst.copy(currentSet.jwstMesh.position);
    currentSet.targets.jwst.pos.copy(currentSet.jwstMesh.position);
    // Flowing trajectory pulses along Voyager 1, Voyager 2 & New Horizons rays
    for (const p of currentSet.pulses) {
      const frac = (p.phase + simTime * p.speed) % 1;
      p.sprite.position.copy(p.end).multiplyScalar(frac);
      const fade = Math.sin(frac * Math.PI);
      p.sprite.scale.setScalar(p.baseSize * (0.65 + 0.55 * fade));
      p.sprite.material.opacity = 0.25 + 0.75 * fade;
    }
  }

  function tick(now: number) {
    if (disposed || contextLost) return;
    rafId = 0;
    const dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 0.016;
    lastNow = now;
    let keepGoing = false;
    if (animDur > 0) {
      const t = Math.min(1, (now - animStart) / animDur);
      const ease = 1 - (1 - t) ** 3;
      camera.position.lerpVectors(fromPos, toPos, ease);
      controls.target.lerpVectors(fromTgt, toTgt, ease);
      if (t < 1) keepGoing = true;
      else animDur = 0;
    }
    if (playing) {
      advanceScene(dt * SPEED_STEPS[speedIdx]);
      keepGoing = true;
    }
    if (controls.update()) keepGoing = true;
    renderOnce();
    if (keepGoing) rafId = requestAnimationFrame(tick);
  }

  function schedule() {
    if (!disposed && !contextLost && !rafId) rafId = requestAnimationFrame(tick);
  }

  function applyFocus(target: OuterSolarTargetId, instant: boolean) {
    activeTarget = target;
    const spec = currentSet.targets[target];
    const desiredTgt = spec.pos;
    const desiredPos = spec.pos.clone().add(spec.camOffset);
    if (instant || reducedMotion()) {
      stopAnim();
      controls.target.copy(desiredTgt);
      camera.position.copy(desiredPos);
      controls.update();
      renderOnce();
      if (playing) schedule();
      return;
    }
    fromPos.copy(camera.position);
    fromTgt.copy(controls.target);
    toPos.copy(desiredPos);
    toTgt.copy(desiredTgt);
    animStart = performance.now();
    animDur = 450;
    schedule();
  }

  function focus(target: OuterSolarTargetId) {
    applyFocus(target, false);
  }

  function setScaleMode(nextMode: OuterSolarScaleMode) {
    if (nextMode === mode) return;
    mode = nextMode;
    scene.remove(currentSet.group);
    disposeGroup(currentSet.group);
    currentSet = buildSceneSet(mode);
    scene.add(currentSet.group);
    const starScale = mode === 'true' ? 2000 : 1;
    stars.scale.setScalar(starScale);
    applyFocus(activeTarget, true);
  }

  function resize() {
    if (disposed) return;
    const w = Math.max(200, host.clientWidth || 300);
    const h = Math.max(180, host.clientHeight || 240);
    camera.aspect = w / h;
    renderer.setSize(w, h, false);
    renderOnce();
  }

  const ro = new ResizeObserver(resize);
  ro.observe(host);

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

  updatePinLabels();
  stars.scale.setScalar(mode === 'true' ? 2000 : 1);
  resize();
  applyFocus(activeTarget, true);

  return {
    localize(nextLang: Lang) {
      lang = nextLang;
      updatePinLabels();
      projectPins();
      updateScaleBar();
    },
    setScaleMode,
    focus,
    dispose() {
      disposed = true;
      stopAnim();
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      disposeGroup(currentSet.group);
      stars.geometry.dispose();
      (stars.material as THREE.Material).dispose();
      renderer.dispose();
      host.replaceChildren();
    },
  };
}
