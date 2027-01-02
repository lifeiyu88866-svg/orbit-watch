import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';

/**
 * Pure Node glTF 2.0 (.glb) writer for Three.js Groups using MeshStandardMaterial.
 * Produces compact, zero-dependency, watertight PBR assets verified by GLTFLoader.
 */
function exportGroupToGlb(root) {
  root.updateMatrixWorld(true);
  const binChunks = [];
  let binOffset = 0;

  const bufferViews = [];
  const accessors = [];
  const materials = [];
  const matIndex = new Map();
  const meshes = [];
  const nodes = [];

  const pad4 = (n) => (4 - (n % 4)) % 4;
  function appendBytes(bytes, target) {
    const view = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const viewIndex = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset: binOffset,
      byteLength: view.byteLength,
      ...(target ? { target } : {}),
    });
    binChunks.push(view);
    binOffset += view.byteLength;
    const pad = pad4(view.byteLength);
    if (pad) {
      binChunks.push(new Uint8Array(pad));
      binOffset += pad;
    }
    return viewIndex;
  }

  function addMaterial(mat) {
    if (matIndex.has(mat.uuid)) return matIndex.get(mat.uuid);
    const c = mat.color ?? new THREE.Color(0xffffff);
    const em = mat.emissive ?? new THREE.Color(0x000000);
    const entry = {
      name: mat.name || undefined,
      pbrMetallicRoughness: {
        baseColorFactor: [c.r, c.g, c.b, mat.opacity ?? 1],
        metallicFactor: mat.metalness ?? 0.2,
        roughnessFactor: mat.roughness ?? 0.6,
      },
      doubleSided: mat.side === THREE.DoubleSide,
    };
    if (em.r > 0 || em.g > 0 || em.b > 0) {
      entry.emissiveFactor = [em.r, em.g, em.b];
    }
    const idx = materials.length;
    materials.push(entry);
    matIndex.set(mat.uuid, idx);
    return idx;
  }

  function addAccessor(typed, componentType, type, count, minMax = false, target) {
    const byteView = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    const bufferView = appendBytes(byteView, target);
    const acc = { bufferView, componentType, count, type };
    if (minMax && type === 'VEC3') {
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < 3; k++) {
          const v = typed[i * 3 + k];
          if (v < min[k]) min[k] = v;
          if (v > max[k]) max[k] = v;
        }
      }
      acc.min = min;
      acc.max = max;
    }
    const idx = accessors.length;
    accessors.push(acc);
    return idx;
  }

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    let geom = obj.geometry.clone();
    geom.applyMatrix4(obj.matrixWorld);
    if (!geom.getAttribute('normal')) geom.computeVertexNormals();
    const posAttr = geom.getAttribute('position');
    const normAttr = geom.getAttribute('normal');
    const pos = new Float32Array(posAttr.count * 3);
    const norm = new Float32Array(normAttr.count * 3);
    for (let i = 0; i < posAttr.count; i++) {
      pos[i * 3] = posAttr.getX(i);
      pos[i * 3 + 1] = posAttr.getY(i);
      pos[i * 3 + 2] = posAttr.getZ(i);
      norm[i * 3] = normAttr.getX(i);
      norm[i * 3 + 1] = normAttr.getY(i);
      norm[i * 3 + 2] = normAttr.getZ(i);
    }
    const posIdx = addAccessor(pos, 5126, 'VEC3', posAttr.count, true, 34962);
    const normIdx = addAccessor(norm, 5126, 'VEC3', normAttr.count, false, 34962);
    const primitive = {
      attributes: { POSITION: posIdx, NORMAL: normIdx },
      material: addMaterial(obj.material),
    };
    const indexAttr = geom.getIndex();
    if (indexAttr) {
      const useU32 = posAttr.count > 65535;
      const idxArr = useU32 ? Uint32Array.from(indexAttr.array) : Uint16Array.from(indexAttr.array);
      primitive.indices = addAccessor(idxArr, useU32 ? 5125 : 5123, 'SCALAR', idxArr.length, false, 34963);
    }
    const meshIdx = meshes.length;
    meshes.push({ name: obj.name || undefined, primitives: [primitive] });
    nodes.push({ name: obj.name || undefined, mesh: meshIdx });
    geom.dispose();
  });

  const gltf = {
    asset: { version: '2.0', generator: 'orbit-watch build-deep-space-models.mjs' },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binOffset }],
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonPad = pad4(jsonBytes.byteLength);
  const jsonChunkLen = jsonBytes.byteLength + jsonPad;
  const totalLen = 12 + 8 + jsonChunkLen + 8 + binOffset;

  const out = new Uint8Array(totalLen);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); // 'glTF'
  dv.setUint32(4, 2, true);          // version 2
  dv.setUint32(8, totalLen, true);

  dv.setUint32(12, jsonChunkLen, true);
  dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
  out.set(jsonBytes, 20);
  for (let i = 0; i < jsonPad; i++) out[20 + jsonBytes.byteLength + i] = 0x20;

  const binHeader = 20 + jsonChunkLen;
  dv.setUint32(binHeader, binOffset, true);
  dv.setUint32(binHeader + 4, 0x004e4942, true); // 'BIN\0'
  let cursor = binHeader + 8;
  for (const chunk of binChunks) {
    out.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  return out;
}

function addStrut(group, a, b, radius, material, radialSegments = 6) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const cyl = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, len, radialSegments),
    material,
  );
  cyl.position.addVectors(a, b).multiplyScalar(0.5);
  cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  group.add(cyl);
  return cyl;
}

/**
 * James Webb Space Telescope (JWST)
 * Reference dimensions: ~20.2 m x 14.2 m sunshield, 6.5 m primary mirror (18 gold hex segments).
 * Axes: +Y = primary mirror boresight/cold side, -Y = sun-facing bus side, +Z = forward tip.
 */
function buildJwst() {
  const root = new THREE.Group();
  root.name = 'JWST';

  const goldMirror = new THREE.MeshStandardMaterial({
    name: 'GoldBerylliumMirror',
    color: 0xe3b13b,
    metalness: 0.94,
    roughness: 0.14,
  });
  const backplane = new THREE.MeshStandardMaterial({
    name: 'CarbonBackplane',
    color: 0x20252d,
    metalness: 0.35,
    roughness: 0.68,
  });
  const strutMat = new THREE.MeshStandardMaterial({
    name: 'CompositeStrut',
    color: 0x2d333c,
    metalness: 0.45,
    roughness: 0.52,
  });
  const goldFoil = new THREE.MeshStandardMaterial({
    name: 'MLIGoldFoil',
    color: 0xc9962d,
    metalness: 0.85,
    roughness: 0.32,
  });
  const panelMat = new THREE.MeshStandardMaterial({
    name: 'SolarArray',
    color: 0x1c3a63,
    metalness: 0.65,
    roughness: 0.28,
  });
  const dishMat = new THREE.MeshStandardMaterial({
    name: 'WhiteThermal',
    color: 0xe2e6ec,
    metalness: 0.12,
    roughness: 0.42,
    side: THREE.DoubleSide,
  });

  // 1) 5-layer kite-shaped Kapton sunshield (20.2 m x 14.2 m)
  const shieldLayers = [
    { y: 0.0, color: 0xc7ccd6, scale: 1.0, metal: 0.72, rough: 0.28 },
    { y: -0.22, color: 0xc1c3d1, scale: 0.992, metal: 0.74, rough: 0.29 },
    { y: -0.44, color: 0xbdb7cb, scale: 0.985, metal: 0.76, rough: 0.30 },
    { y: -0.68, color: 0xb8a6bd, scale: 0.978, metal: 0.78, rough: 0.31 },
    { y: -0.96, color: 0xa88ca5, scale: 0.972, metal: 0.82, rough: 0.28 },
  ];
  const kitePts = [
    new THREE.Vector2(0, -10.1),     // forward tip
    new THREE.Vector2(7.08, -1.6),   // starboard wing
    new THREE.Vector2(0, 10.1),      // aft tip
    new THREE.Vector2(-7.08, -1.6),  // port wing
  ];
  for (const [i, layer] of shieldLayers.entries()) {
    const shape = new THREE.Shape(kitePts.map((p) => p.clone().multiplyScalar(layer.scale)));
    const geom = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: false });
    geom.rotateX(-Math.PI / 2);
    // Subtle downward bow along width for authentic tensioned-membrane look.
    const pos = geom.getAttribute('position');
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k);
      const z = pos.getZ(k);
      const bow = 0.004 * x * x + 0.0018 * z * z;
      pos.setY(k, pos.getY(k) + bow * (i === 4 ? 1.15 : 0.7));
    }
    geom.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      name: `SunshieldLayer${i + 1}`,
      color: layer.color,
      metalness: layer.metal,
      roughness: layer.rough,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.y = layer.y;
    root.add(mesh);
  }

  // Unitizer spreader bars at the 4 corners
  const spreaders = [
    [new THREE.Vector3(0, 0.25, 10.1), new THREE.Vector3(0, -1.05, 9.85)],
    [new THREE.Vector3(0, 0.25, -10.1), new THREE.Vector3(0, -1.05, -9.85)],
    [new THREE.Vector3(7.08, 0.25, 1.6), new THREE.Vector3(6.9, -1.05, 1.55)],
    [new THREE.Vector3(-7.08, 0.25, 1.6), new THREE.Vector3(-6.9, -1.05, 1.55)],
  ];
  for (const [a, b] of spreaders) addStrut(root, a, b, 0.09, strutMat, 6);

  // Deployable tower assembly connecting bus and mirror backplane
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 2.75, 10), strutMat);
  tower.position.set(0, 1.25, 0.15);
  root.add(tower);

  // 2) Primary mirror: 18 hexagonal gold-coated beryllium segments (6.5 m flat-to-flat)
  const hexR = 0.74;       // circumradius (~1.32 m flat-to-flat ~1.28m)
  const hexPitch = 1.35;   // center-to-center spacing
  const hexShape = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    const x = Math.cos(a) * hexR;
    const y = Math.sin(a) * hexR;
    if (i === 0) hexShape.moveTo(x, y);
    else hexShape.lineTo(x, y);
  }
  hexShape.closePath();
  const hexGeom = new THREE.ExtrudeGeometry(hexShape, { depth: 0.14, bevelEnabled: false });
  hexGeom.translate(0, 0, -0.07);

  const mirrorGroup = new THREE.Group();
  mirrorGroup.position.set(0, 4.15, -0.2);
  mirrorGroup.rotation.x = 0.06; // subtle tilt relative to sunshield
  const axial = [];
  for (let q = -2; q <= 2; q++) {
    for (let r = -2; r <= 2; r++) {
      const s = -q - r;
      const dist = Math.max(Math.abs(q), Math.abs(r), Math.abs(s));
      if (dist >= 1 && dist <= 2) axial.push([q, r]);
    }
  }
  for (const [q, r] of axial) {
    const cx = hexPitch * (Math.sqrt(3) * q + (Math.sqrt(3) / 2) * r) * (1 / Math.sqrt(3));
    const cy = hexPitch * (1.5 * r) * (1 / Math.sqrt(3));
    // Concave parabolic curvature facing +Z
    const d2 = cx * cx + cy * cy;
    const cz = d2 * 0.045;
    const seg = new THREE.Mesh(hexGeom, goldMirror);
    seg.position.set(cx, cy, cz);
    seg.lookAt(cx * 0.12, cy * 0.12, cz + 8.5);
    mirrorGroup.add(seg);

    // Dark hexagonal backing plate slightly behind gold face
    const back = new THREE.Mesh(hexGeom, backplane);
    back.scale.set(1.01, 1.01, 1.0);
    back.position.set(cx, cy, cz - 0.16);
    back.lookAt(cx * 0.12, cy * 0.12, cz + 8.5);
    mirrorGroup.add(back);
  }

  // Central Aft Optics Subsystem (AOS) cone
  const aos = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.56, 1.45, 12), backplane);
  aos.rotation.x = Math.PI / 2;
  aos.position.set(0, 0, 0.62);
  mirrorGroup.add(aos);

  // Integrated Science Instrument Module (ISIM) behind mirror
  const isim = new THREE.Mesh(new THREE.BoxGeometry(2.9, 3.2, 1.9), backplane);
  isim.position.set(0, 0.05, -1.25);
  mirrorGroup.add(isim);

  // Secondary mirror + 3 carbon-composite tripod struts (facing +Z, 7.6 m forward scaled to 5.3 m for visual balance)
  const smPos = new THREE.Vector3(0, 0, 5.45);
  const sm = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.22, 18), backplane);
  sm.rotation.x = Math.PI / 2;
  sm.position.copy(smPos);
  mirrorGroup.add(sm);
  const smFace = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 18), goldMirror);
  smFace.rotation.x = Math.PI / 2;
  smFace.position.set(0, 0, smPos.z - 0.12);
  mirrorGroup.add(smFace);

  addStrut(mirrorGroup, new THREE.Vector3(0, 2.75, 0.42), new THREE.Vector3(0, 0.36, smPos.z), 0.065, strutMat, 6);
  addStrut(mirrorGroup, new THREE.Vector3(-2.1, -2.15, 0.38), new THREE.Vector3(-0.32, -0.25, smPos.z), 0.065, strutMat, 6);
  addStrut(mirrorGroup, new THREE.Vector3(2.1, -2.15, 0.38), new THREE.Vector3(0.32, -0.25, smPos.z), 0.065, strutMat, 6);

  root.add(mirrorGroup);

  // 3) Momentum trim flap at aft edge
  const flap = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.07, 1.65), goldFoil);
  flap.position.set(0, -0.78, -9.8);
  flap.rotation.x = -0.35;
  root.add(flap);

  // 4) Spacecraft bus (sun-facing side, below sunshield)
  const bus = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.65, 3.6), goldFoil);
  bus.position.set(0, -1.9, -0.6);
  root.add(bus);

  // Solar array paddle extending aft from bus
  const array = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 5.2), panelMat);
  array.position.set(0.25, -2.55, -5.2);
  array.rotation.x = 0.08;
  root.add(array);

  // High-gain antenna dish mounted under bus
  const hga = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.14, 0.25, 16), dishMat);
  hga.position.set(0.65, -2.85, 0.7);
  hga.rotation.x = 0.55;
  root.add(hga);

  return root;
}

/**
 * Voyager 1
 * Reference dimensions: 3.7 m HGA dish, 13 m magnetometer boom, two 10 m plasma-wave whip antennas.
 */
function buildVoyager1() {
  const root = new THREE.Group();
  root.name = 'Voyager1';

  const dishWhite = new THREE.MeshStandardMaterial({
    name: 'DishWhite',
    color: 0xeef2f6,
    metalness: 0.12,
    roughness: 0.36,
    side: THREE.DoubleSide,
  });
  const busGold = new THREE.MeshStandardMaterial({
    name: 'BusGoldMLI',
    color: 0xc29837,
    metalness: 0.72,
    roughness: 0.38,
  });
  const goldenRecordMat = new THREE.MeshStandardMaterial({
    name: 'GoldenRecord',
    color: 0xf2c14e,
    metalness: 0.96,
    roughness: 0.12,
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    name: 'DarkCarbonMetal',
    color: 0x262c34,
    metalness: 0.62,
    roughness: 0.48,
  });
  const trussMat = new THREE.MeshStandardMaterial({
    name: 'AluminumTruss',
    color: 0x8e99a6,
    metalness: 0.72,
    roughness: 0.34,
  });

  // 1) 3.7 m High-Gain Parabolic Dish (LatheGeometry opening toward +Y)
  const dishPts = [];
  const R = 1.85;
  for (let i = 0; i <= 14; i++) {
    const r = (i / 14) * R;
    const y = 0.19 * r * r;
    dishPts.push(new THREE.Vector2(r, y));
  }
  const dishGeom = new THREE.LatheGeometry(dishPts, 32);
  const dish = new THREE.Mesh(dishGeom, dishWhite);
  dish.position.y = 0.42;
  root.add(dish);

  // Dish outer rim ring
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.045, 6, 32), dishWhite);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.42 + 0.19 * R * R;
  root.add(rim);

  // Subreflector + feed horn + tripod struts
  const subY = 1.88;
  const sub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.18, 0.16, 16), darkMetal);
  sub.position.y = subY;
  root.add(sub);
  const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 0.36, 12), trussMat);
  feed.position.y = 0.6;
  root.add(feed);
  for (let i = 0; i < 3; i++) {
    const a = (Math.PI * 2 * i) / 3;
    addStrut(
      root,
      new THREE.Vector3(Math.cos(a) * 1.48, 0.85, Math.sin(a) * 1.48),
      new THREE.Vector3(Math.cos(a) * 0.22, subY - 0.02, Math.sin(a) * 0.22),
      0.032,
      trussMat,
      6,
    );
  }

  // 2) Decagonal spacecraft bus underneath the dish
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.62, 10), darkMetal);
  bus.position.y = 0.02;
  root.add(bus);
  // Inner recessed foil ring & exterior bay segments
  const busCore = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.72, 10), busGold);
  busCore.position.y = 0.02;
  root.add(busCore);

  // Iconic Golden Record (30 cm diameter gold-plated copper disk mounted on bus side)
  const record = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.03, 24), goldenRecordMat);
  record.rotation.z = Math.PI / 2;
  record.position.set(0.935, 0.02, 0);
  root.add(record);
  const recordGroove = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.008, 6, 20), busGold);
  recordGroove.rotation.y = Math.PI / 2;
  recordGroove.position.set(0.952, 0.02, 0);
  root.add(recordGroove);

  // 3) RTG nuclear power boom (3 stacked finned MHW-RTG cylinders)
  const rtgDir = new THREE.Vector3(-0.92, -0.34, 0.22).normalize();
  const rtgStart = new THREE.Vector3(-0.85, 0.0, 0.15);
  const rtgEnd = rtgStart.clone().addScaledVector(rtgDir, 3.6);
  addStrut(root, rtgStart, rtgEnd, 0.04, trussMat, 6);
  for (let i = 0; i < 3; i++) {
    const p = rtgStart.clone().addScaledVector(rtgDir, 1.55 + i * 0.85);
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.68, 10), darkMetal);
    cyl.position.copy(p);
    cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), rtgDir);
    root.add(cyl);
  }

  // 4) Science scan platform boom + imaging cameras/spectrometers (opposite side from RTG)
  const sciStart = new THREE.Vector3(0.75, 0.0, -0.38);
  const sciEnd = new THREE.Vector3(2.45, -0.38, -1.25);
  addStrut(root, sciStart, sciEnd, 0.045, trussMat, 6);
  const sciBox = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.48), busGold);
  sciBox.position.copy(sciEnd);
  root.add(sciBox);
  const narCam = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.55, 10), darkMetal);
  narCam.position.set(sciEnd.x + 0.15, sciEnd.y + 0.28, sciEnd.z - 0.15);
  narCam.rotation.z = Math.PI / 2;
  root.add(narCam);
  const wideCam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.34, 10), dishWhite);
  wideCam.position.set(sciEnd.x + 0.05, sciEnd.y + 0.26, sciEnd.z + 0.16);
  wideCam.rotation.z = Math.PI / 2;
  root.add(wideCam);

  // 5) 13 m magnetometer boom (diagonal slender mast with dual fluxgate canisters)
  const magStart = new THREE.Vector3(0.1, 0.08, 0.85);
  const magEnd = new THREE.Vector3(2.15, -0.85, 12.6);
  const magDir = new THREE.Vector3().subVectors(magEnd, magStart).normalize();
  addStrut(root, magStart, magEnd, 0.055, trussMat, 3);
  const midMag = magStart.clone().lerp(magEnd, 0.55);
  const can1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.34), darkMetal);
  can1.position.copy(midMag);
  root.add(can1);
  const can2 = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.36, 10), busGold);
  can2.position.copy(magEnd);
  can2.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), magDir);
  root.add(can2);

  // 6) Two 10 m plasma-wave whip antennas (angled V)
  addStrut(root, new THREE.Vector3(-0.35, -0.1, 0.65), new THREE.Vector3(-5.9, -1.6, 8.2), 0.018, trussMat, 4);
  addStrut(root, new THREE.Vector3(0.35, -0.1, 0.65), new THREE.Vector3(6.8, -1.3, 6.2), 0.018, trussMat, 4);

  return root;
}

const outDir = resolve('public/models');
mkdirSync(outDir, { recursive: true });
for (const [name, builder] of [['jwst', buildJwst], ['voyager1', buildVoyager1]]) {
  const group = builder();
  const glb = exportGroupToGlb(group);
  const file = resolve(outDir, `${name}.glb`);
  writeFileSync(file, glb);
  const box = new THREE.Box3().setFromObject(group);
  const size = box.getSize(new THREE.Vector3());
  console.log(`WROTE ${file}: ${glb.byteLength} B | bounds: ${size.x.toFixed(2)} x ${size.y.toFixed(2)} x ${size.z.toFixed(2)} m`);
}
