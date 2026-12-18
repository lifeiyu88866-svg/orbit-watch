import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { frameModel, MODELS, planetGeometry, spacecraftModelFor } from '../src/scene/model-library';

describe('the model library', () => {
  it('lists every asset once and labels named models separately from representative types', () => {
    expect(new Set(MODELS.map((model) => model.id)).size).toBe(13);
    expect(MODELS.filter((model) => model.kind === 'reference').map((model) => model.id)).toEqual(['iss', 'tiangong', 'hubble']);
    expect(spacecraftModelFor(25544, 'ISS')).toBe('iss');
    expect(spacecraftModelFor(20580, 'HST')).toBe('hubble');
    expect(spacecraftModelFor(48274, 'CSS (TIANHE)')).toBe('tiangong');
    expect(spacecraftModelFor(1, 'STARLINK-TEST')).toBe('starlink');
    expect(spacecraftModelFor(2, 'TEST R/B')).toBe('rocket');
    expect(spacecraftModelFor(3, 'GOES TEST DEB')).toBe('rocket');
    expect(spacecraftModelFor(4, 'SATELLITE')).toBe('comsat');
  });

  it('centres by the asset bounds while retaining the original metric dimensions', () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(6, 4, 2));
    mesh.position.set(25, -1, 3);
    const { size, wrapper } = frameModel(mesh, 1.5);
    expect(size.toArray()).toEqual([6, 4, 2]);
    const displayBox = new THREE.Box3().setFromObject(wrapper, true);
    expect(displayBox.getCenter(new THREE.Vector3()).toArray()).toEqual([0, 0, 0]);
    expect(displayBox.getSize(new THREE.Vector3()).toArray()).toEqual([1.5, 1, .5]);
  });

  it('registers the Moon mesh to north-up, east-positive UVs across the seam and poles', async () => {
    const bytes = await readFile('public/models/moon.glb');
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '');
    const { position, uv } = planetGeometry(scene).attributes;
    const ray = new THREE.Vector3(), expected = new THREE.Vector3();
    let worst = 0;
    for (let i = 0; i < position.count; i++) {
      const lat = Math.PI * (uv.getY(i) - .5), east = 2 * Math.PI * (uv.getX(i) - .5);
      expected.set(Math.cos(lat) * Math.sin(east), Math.sin(lat), Math.cos(lat) * Math.cos(east));
      worst = Math.max(worst, ray.fromBufferAttribute(position, i).angleTo(expected));
    }
    expect(THREE.MathUtils.radToDeg(worst)).toBeLessThan(.004); // Quantized UVs, under 0.1 texture pixel.
  });

  it('bakes quantized planet mesh coordinates before applying node transforms', () => {
    const original = new THREE.BufferGeometry();
    original.setAttribute('position', new THREE.BufferAttribute(new Int16Array([100, 500, -700]), 3));
    original.setAttribute('uv', new THREE.Float32BufferAttribute([.5, 1], 2));
    const model = new THREE.Mesh(original);
    model.scale.setScalar(.01);
    model.position.set(-12, -5, 8);
    const parent = new THREE.Group();
    parent.position.set(12, 0, 0);
    parent.add(model);
    const result = planetGeometry(parent);
    expect(result.getAttribute('position').array).toBeInstanceOf(Float32Array);
    expect(Array.from(result.getAttribute('position').array)).toEqual([1, 0, 1]);
    expect(Array.from(result.getAttribute('uv').array)).toEqual([.5, 1]);
  });
});
