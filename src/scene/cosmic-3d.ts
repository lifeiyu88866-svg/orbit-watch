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
  dispose(): void;
}

const SPAN = 48;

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

function makeSpiralGalaxy(
  radius: number,
  coreColor: string,
  armColor: string,
  arms: number,
  count: number,
  seed: number,
): THREE.Points {
  const rng = mulberry32(seed);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const cCore = new THREE.Color(coreColor);
  const cArm = new THREE.Color(armColor);
  const tmp = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const rNorm = Math.pow(rng(), 0.72);
    const r = rNorm * radius;
    const arm = i % arms;
    const spin = rNorm * Math.PI * 2.55;
    const scatter = (rng() - 0.5) * (0.42 + rNorm * 0.45);
    const angle = (arm / arms) * Math.PI * 2 + spin + scatter;
    const thickness = radius * 0.032 * (1 - rNorm * 0.65);
    pos[i * 3] = Math.cos(angle) * r;
    pos[i * 3 + 1] = (rng() - 0.5) * 2 * thickness;
    pos[i * 3 + 2] = Math.sin(angle) * r;
    tmp.lerpColors(cCore, cArm, Math.min(1, rNorm * 1.15));
    const bright = 0.65 + rng() * 0.35;
    col[i * 3] = tmp.r * bright;
    col[i * 3 + 1] = tmp.g * bright;
    col[i * 3 + 2] = tmp.b * bright;
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Points(geom, new THREE.PointsMaterial({
    size: 1.85,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
}

function makeBackdropStars(radius: number): THREE.Points {
  const rng = mulberry32(46500);
  const count = 800;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    const r = radius * (0.9 + rng() * 0.1);
    pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = r * Math.cos(phi);
    pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const t = 0.68 + rng() * 0.32;
    col[i * 3] = t * (0.9 + rng() * 0.1);
    col[i * 3 + 1] = t * 0.96;
    col[i * 3 + 2] = t;
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Points(geom, new THREE.PointsMaterial({
    size: 1.3,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  }));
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

interface PinEntry {
  id: CosmicObjectId;
  pos: THREE.Vector3;
  distLy: number;
}

function buildLayerScene(layer: CosmicLayerId, mode: OuterSolarScaleMode) {
  const group = new THREE.Group();
  const pins: PinEntry[] = [];

  if (layer === 'stars') {
    for (const r of [12, 24, 36, 48]) {
      group.add(makeRing(r, '#3d6e8f', 0.25, 96, r === 48));
    }
    const items = COSMIC_DEEP_OBJECTS.filter((o) => o.layer === 'stars');
    for (const item of items) {
      const p = cosmicLayerPosition(item, layer, mode, SPAN);
      const v = new THREE.Vector3(p.x, p.y, p.z);
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(item.id === 'sun' ? 0.8 : 0.48, 12, 10),
        new THREE.MeshBasicMaterial({ color: item.color }),
      );
      dot.position.copy(v);
      group.add(dot);
      const glow = makeGlowSprite(item.color, item.size * 3.8, 0.92);
      glow.position.copy(v);
      group.add(glow);
      if (item.id !== 'sun') {
        group.add(new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), v]),
          new THREE.LineBasicMaterial({ color: item.color, transparent: true, opacity: 0.3 }),
        ));
      }
      pins.push({ id: item.id, pos: v, distLy: item.distLy });
    }
    return { group, pins, camOffset: new THREE.Vector3(38, 30, 56), focus: new THREE.Vector3(0, 0, 0) };
  }

  if (layer === 'milky-way') {
    const sgraItem = COSMIC_DEEP_OBJECTS.find((o) => o.id === 'sgra')!;
    const sgraPos = cosmicLayerPosition(sgraItem, layer, mode, SPAN);
    const sgraVec = new THREE.Vector3(sgraPos.x, sgraPos.y, sgraPos.z);
    // Align spiral disk centered at Sgr A*, tilted gently to evoke galactic latitude (~60 deg)
    const diskR = mode === 'true' ? (52_850 / COSMIC_LAYER_MAX_LY['milky-way']) * SPAN : 22;
    const disk = makeSpiralGalaxy(diskR, '#ffd89b', '#8ec5ff', 4, 4200, 105700);
    disk.position.copy(sgraVec);
    disk.rotation.set(0.32, 0.4, -0.22);
    group.add(disk);

    const ring = makeRing(diskR, '#c4b5fd', 0.28, 128, true);
    ring.position.copy(sgraVec);
    ring.rotation.copy(disk.rotation);
    group.add(ring);

    // Sgr A* core glow
    const core = makeGlowSprite('#ffbf76', 9.5, 0.95);
    core.position.copy(sgraVec);
    group.add(core);
    pins.push({ id: 'sgra', pos: sgraVec, distLy: sgraItem.distLy });

    // Sun at origin (Orion Spur)
    const sunDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 14, 12),
      new THREE.MeshBasicMaterial({ color: '#ffd888' }),
    );
    group.add(sunDot);
    group.add(makeGlowSprite('#ffd888', 5.2, 0.95));
    pins.push({ id: 'sun', pos: new THREE.Vector3(0, 0, 0), distLy: 0 });

    // Line from Sun to Galactic Center
    group.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), sgraVec]),
      new THREE.LineBasicMaterial({ color: '#ffbf76', transparent: true, opacity: 0.48 }),
    ));
    // Include LMC edge reference
    const lmcItem = COSMIC_DEEP_OBJECTS.find((o) => o.id === 'lmc')!;
    const lmcP = cosmicLayerPosition(lmcItem, layer, mode, SPAN);
    const lmcVec = new THREE.Vector3(lmcP.x, lmcP.y, lmcP.z);
    const lmcGlow = makeGlowSprite(lmcItem.color, 5.5, 0.72);
    lmcGlow.position.copy(lmcVec);
    group.add(lmcGlow);
    pins.push({ id: 'lmc', pos: lmcVec, distLy: lmcItem.distLy });

    const focus = sgraVec.clone().multiplyScalar(0.7);
    return { group, pins, camOffset: new THREE.Vector3(36, 30, 52), focus };
  }

  if (layer === 'local-group') {
    for (const r of [16, 32, 48]) group.add(makeRing(r, '#3e6e87', 0.24, 96, r === 48));
    // Milky Way at origin
    const mw = makeSpiralGalaxy(mode === 'true' ? 2.4 : 7.2, '#e9d5ff', '#8ab8ff', 4, 1600, 10200);
    mw.rotation.set(0.45, 0, -0.35);
    group.add(mw);
    pins.push({ id: 'sgra', pos: new THREE.Vector3(0, 0, 0), distLy: 0 });

    const items = COSMIC_DEEP_OBJECTS.filter((o) => o.layer === 'local-group');
    for (const item of items) {
      const p = cosmicLayerPosition(item, layer, mode, SPAN);
      const v = new THREE.Vector3(p.x, p.y, p.z);
      if (item.id === 'm31' || item.id === 'm33') {
        const gal = makeSpiralGalaxy(
          item.id === 'm31' ? (mode === 'true' ? 4.4 : 10.5) : (mode === 'true' ? 1.8 : 5.2),
          '#fef3c7',
          item.color,
          2,
          item.id === 'm31' ? 2000 : 900,
          item.id === 'm31' ? 3100 : 3300,
        );
        gal.position.copy(v);
        gal.rotation.set(item.id === 'm31' ? 0.65 : 0.2, 0.3, 0.5);
        group.add(gal);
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
    return { group, pins, camOffset: new THREE.Vector3(38, 34, 62), focus: new THREE.Vector3(0, 4, 0) };
  }

  // Observable Universe CMB shell (46.5 Gly / 465 亿光年) + Virgo + Laniakea + cosmic web dust
  const cmbShell = new THREE.Mesh(
    new THREE.SphereGeometry(SPAN, 42, 28),
    new THREE.MeshBasicMaterial({
      color: '#f9a8d4',
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  group.add(cmbShell);
  group.add(new THREE.Mesh(
    new THREE.SphereGeometry(SPAN * 1.002, 24, 14),
    new THREE.MeshBasicMaterial({
      color: '#f9a8d4',
      wireframe: true,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
  ));

  // Subtle cosmic-web filament cloud inside the CMB sphere
  const rngWeb = mulberry32(4650102);
  const wCount = 2600;
  const wPos = new Float32Array(wCount * 3);
  const wCol = new Float32Array(wCount * 3);
  const cA = new THREE.Color('#7dd3fc');
  const cB = new THREE.Color('#f9a8d4');
  const tmp = new THREE.Color();
  for (let i = 0; i < wCount; i++) {
    const r = SPAN * Math.cbrt(rngWeb()) * 0.96;
    const theta = rngWeb() * Math.PI * 2;
    const phi = Math.acos(2 * rngWeb() - 1);
    const wave = Math.sin(theta * 5 + phi * 3) * 0.12;
    wPos[i * 3] = r * Math.sin(phi) * Math.cos(theta) * (1 + wave);
    wPos[i * 3 + 1] = r * Math.cos(phi);
    wPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta) * (1 - wave);
    tmp.lerpColors(cA, cB, r / SPAN);
    wCol[i * 3] = tmp.r;
    wCol[i * 3 + 1] = tmp.g;
    wCol[i * 3 + 2] = tmp.b;
  }
  const wGeom = new THREE.BufferGeometry();
  wGeom.setAttribute('position', new THREE.BufferAttribute(wPos, 3));
  wGeom.setAttribute('color', new THREE.BufferAttribute(wCol, 3));
  group.add(new THREE.Points(wGeom, new THREE.PointsMaterial({
    size: 1.7,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })));

  // Origin marker (Local Group)
  group.add(makeGlowSprite('#99f6e4', 5.0, 0.95));
  pins.push({ id: 'sun', pos: new THREE.Vector3(0, 0, 0), distLy: 0 });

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
  return { group, pins, camOffset: new THREE.Vector3(46, 34, 88), focus: new THREE.Vector3(0, 0, 0) };
}

export function mountCosmic3D(
  host: HTMLElement,
  initialLang: Lang,
  opts: {
    initialLayer?: CosmicLayerId;
    initialMode?: OuterSolarScaleMode;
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
  let disposed = false;
  let rafId = 0;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor('#02050d', 1);
  renderer.domElement.className = 'cosmic-3d-canvas';
  renderer.domElement.setAttribute('aria-label', cosmicDeepLabels(lang).title);

  const pinLayer = document.createElement('div');
  pinLayer.className = 'cosmic-3d-pins';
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
  let pinNodes: { entry: PinEntry; el: HTMLSpanElement }[] = [];
  const projVec = new THREE.Vector3();

  function rebuildPins() {
    const l = cosmicDeepLabels(lang);
    pinNodes = current.pins.map((entry) => {
      const el = document.createElement('span');
      el.className = 'cosmic-3d-pin cosmic-3d-pin-static';
      const dist = entry.distLy > 0 ? ` · ${formatCosmicDistance(entry.distLy * LY_IN_AU, lang).primary}` : '';
      el.textContent = `${l.objects[entry.id]}${dist}`;
      el.dataset.obj = entry.id;
      return { entry, el };
    });
    pinLayer.replaceChildren(...pinNodes.map((n) => n.el));
  }

  function projectPins() {
    const w = host.clientWidth || 300;
    const h = host.clientHeight || 240;
    for (const { entry, el } of pinNodes) {
      projVec.copy(entry.pos).project(camera);
      const visible = projVec.z >= -1 && projVec.z <= 1
        && projVec.x >= -1.04 && projVec.x <= 1.04
        && projVec.y >= -1.04 && projVec.y <= 1.04;
      if (!visible) {
        el.hidden = true;
        continue;
      }
      const x = Math.max(46, Math.min(w - 46, (projVec.x * 0.5 + 0.5) * w));
      const y = Math.max(16, Math.min(h - 16, (-projVec.y * 0.5 + 0.5) * h));
      el.hidden = false;
      el.style.left = `${x.toFixed(1)}px`;
      el.style.top = `${y.toFixed(1)}px`;
    }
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
  }

  function tick() {
    if (disposed) return;
    rafId = 0;
    const moved = controls.update();
    renderOnce();
    if (moved) rafId = requestAnimationFrame(tick);
  }

  function schedule() {
    if (!disposed && !rafId) rafId = requestAnimationFrame(tick);
  }

  function snapCamera() {
    stopAnim();
    controls.target.copy(current.focus);
    camera.position.copy(current.focus).add(current.camOffset);
    controls.update();
    renderOnce();
  }

  function rebuild() {
    scene.remove(current.group);
    disposeGroup(current.group);
    current = buildLayerScene(layer, mode);
    scene.add(current.group);
    rebuildPins();
    snapCamera();
  }

  function resize() {
    if (disposed) return;
    const w = Math.max(200, host.clientWidth || 300);
    const h = Math.max(180, host.clientHeight || 240);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    renderOnce();
  }

  const ro = new ResizeObserver(resize);
  ro.observe(host);
  controls.addEventListener('change', schedule);
  const onLost = (ev: Event) => {
    ev.preventDefault();
    stopAnim();
  };
  const onRestored = () => renderOnce();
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
    dispose() {
      disposed = true;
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
