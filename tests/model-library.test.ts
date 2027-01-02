import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { MODELS } from '../src/scene/model-catalog';
import { frameModel, planetGeometry, spacecraftModelFor } from '../src/scene/model-library';
import { modelViewerLabels } from '../src/ui/model-viewer';

describe('the model library', () => {
  it('lists every asset once and labels named models separately from representative types', () => {
    expect(new Set(MODELS.map((model) => model.id)).size).toBe(62);
    expect(MODELS.filter((model) => model.kind === 'reference').map((model) => model.id)).toEqual(['iss', 'tiangong', 'hubble']);
    expect(MODELS.filter((model) => model.kind === 'deep-space').map((model) => model.id)).toEqual(['jwst', 'voyager1', 'cassini', 'parker', 'juno', 'osirisrex', 'perseverance', 'ingenuity', 'rosetta', 'insight', 'chandra', 'dawn', 'messenger', 'magellan', 'pioneer10', 'kepler', 'lro', 'stardust', 'ds1', 'odyssey', 'ulysses', 'mgs', 'clementine', 'near', 'themis', 'ibex', 'cluster2', 'maven', 'sentinel6', 'cloudsat', 'aquarius', 'gateway', 'icesat2', 'apollo-soyuz', 'dsn70', 'mro', 'gemini', 'quikscat', 'tess', 'aqua', 'aura', 'tdrs', 'landsat45', 'dsn34', 'landsat123', 'sev', 'grace', 'cygnss', 'acrimsat']);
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

  it('parses official NASA deep-space GLB meshes with finite bounds, high detail, and metric proportions', async () => {
    // Node lacks self.URL / ImageBitmap for decoding embedded JPEG textures during GLB parsing.
    const loader = new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .register(() => ({
        name: 'node-texture-stub',
        loadTexture: () => Promise.resolve(new THREE.Texture()),
      }));
    for (const [id, minSpan, maxSpan, minTris, maxBytes, minImages, minMeshes] of [
      ['jwst', 18, 23, 80_000, 1_800_000, 4],
      ['voyager1', 12, 17.5, 15_000, 700_000, 2],
      ['cassini', 11, 15, 20_000, 900_000, 4],
      ['parker', 5, 8, 30_000, 800_000, 3],
      ['juno', 18, 22, 15_000, 2_500_000, 7],
      ['osirisrex', 5.5, 7, 120_000, 3_000_000, 5],
      ['perseverance', 2.8, 3.3, 180_000, 2_600_000, 15],
      ['ingenuity', 0.9, 1.3, 8_000, 400_000, 6],
      ['rosetta', 30.0, 34.0, 15_000, 450_000, 5],
      ['insight', 5.5, 6.8, 130_000, 3_000_000, 10],
      ['chandra', 18.0, 21.0, 25_000, 450_000, 3],
      ['dawn', 18.0, 21.5, 25_000, 450_000, 3],
      ['messenger', 6.5, 7.5, 10_000, 650_000, 7],
      ['magellan', 8.5, 9.5, 6_500, 600_000, 3],
      ['pioneer10', 7.5, 9.0, 7_500, 500_000, 6],
      ['kepler', 4.5, 5.5, 8_000, 550_000, 4],
      ['lro', 5.0, 6.5, 7_500, 550_000, 5],
      ['stardust', 5.8, 7.2, 12_000, 750_000, 5],
      ['ds1', 10.8, 12.6, 12_000, 350_000, 4],
      ['odyssey', 5.2, 6.4, 7_500, 900_000, 8],
      ['ulysses', 6.8, 8.2, 6_000, 500_000, 8],
      ['mgs', 10.8, 12.8, 5_500, 450_000, 5],
      ['clementine', 3.2, 4.0, 8_500, 800_000, 5],
      ['near', 4.8, 5.8, 8_500, 300_000, 3],
      ['themis', 3.5, 4.5, 10_000, 250_000, 3],
      ['ibex', 1.0, 1.5, 8_000, 220_000, 3],
      ['cluster2', 85.0, 91.0, 8_500, 260_000, 3],
      ['maven', 12.0, 14.0, 40_000, 1_200_000, 8],
      ['sentinel6', 4.5, 5.8, 20_000, 900_000, 7],
      ['cloudsat', 5.0, 6.2, 10_000, 350_000, 3],
      ['aquarius', 4.8, 6.2, 9_500, 380_000, 6],
      ['gateway', 36.0, 42.0, 80_000, 2_800_000, 30],
      ['icesat2', 6.8, 8.0, 20_000, 450_000, 2],
      ['apollo-soyuz', 20.0, 23.5, 30_000, 350_000, 5],
      ['dsn70', 69.0, 76.0, 30_000, 750_000, 2],
      ['mro', 12.0, 14.5, 12_000, 450_000, 3],
      ['gemini', 5.2, 6.2, 35_000, 600_000, 3],
      ['quikscat', 7.0, 8.2, 60_000, 650_000, 1],
      ['tess', 6.8, 8.0, 15_000, 500_000, 3],
      ['aqua', 16.5, 19.0, 45_000, 600_000, 4],
      ['aura', 17.5, 20.0, 80_000, 1_050_000, 4],
      ['tdrs', 20.0, 23.0, 18_000, 520_000, 3],
      ['landsat45', 7.2, 8.0, 28_000, 1_350_000, 7],
      ['dsn34', 33.0, 38.0, 30_000, 1_350_000, 5],
      ['landsat123', 4.2, 4.9, 25_000, 950_000, 3, 1],
      ['sev', 5.5, 6.3, 400_000, 5_500_000, 2, 1],
      ['grace', 2.9, 3.4, 3_500, 350_000, 2, 3],
      ['cygnss', 1.45, 1.75, 6_500, 280_000, 1, 10],
      ['acrimsat', 1.65, 1.92, 10_000, 500_000, 2, 5],
    ] as ReadonlyArray<readonly [string, number, number, number, number, number, number?]>) {
      const bytes = await readFile(`public/models/${id}.glb`);
      expect(bytes.byteLength, `${id}.glb Meshopt budget`).toBeLessThan(maxBytes);
      const parsed = await loader.parseAsync(Uint8Array.from(bytes).buffer, '');
      const { scene } = parsed;
      const jsonLen = bytes.readUInt32LE(12);
      const gltfJson = JSON.parse(bytes.subarray(20, 20 + jsonLen).toString('utf8')) as {
        images?: Array<{ mimeType?: string }>;
      };
      const images = gltfJson.images ?? [];
      expect(images.length, `${id} embedded images`).toBeGreaterThanOrEqual(minImages);
      for (const img of images) {
        expect(['image/jpeg', 'image/png'], `${id} image mime`).toContain(img.mimeType);
      }
      let meshes = 0;
      let tris = 0;
      scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        meshes += 1;
        const pos = obj.geometry.getAttribute('position');
        expect(pos?.count ?? 0, `${id} mesh vertices`).toBeGreaterThan(0);
        const idx = obj.geometry.getIndex();
        tris += (idx ? idx.count : pos.count) / 3;
        const norm = obj.geometry.getAttribute('normal');
        expect(norm?.count ?? 0, `${id} mesh normals`).toBe(pos.count);
        for (let i = 0; i < pos.count; i++) {
          expect(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i))).toBe(true);
        }
      });
      expect(meshes, `${id} mesh count`).toBeGreaterThanOrEqual(minMeshes ?? 3);
      expect(tris, `${id} triangle count`).toBeGreaterThanOrEqual(minTris);
      const size = new THREE.Box3().setFromObject(scene, true).getSize(new THREE.Vector3());
      const span = Math.max(size.x, size.y, size.z);
      expect(span, `${id} span m`).toBeGreaterThanOrEqual(minSpan);
      expect(span, `${id} span m`).toBeLessThanOrEqual(maxSpan);
    }
  });

  it('localizes model viewer controls and all 62 model names across 8 locales with en fallback', () => {
    const langs = ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'];
    const en = modelViewerLabels('en');
    expect(modelViewerLabels('xx')).toEqual(en);

    for (const lang of langs) {
      const labels = modelViewerLabels(lang);
      expect(Object.keys(labels.names).sort()).toEqual(MODELS.map((m) => m.id).sort());
      const strings: Array<[string, string]> = [
        ...Object.entries(labels)
          .filter(([k]) => k !== 'names')
          .map(([k, v]) => [k, v as string] as [string, string]),
        ...Object.entries(labels.names).map(([k, v]) => [`names.${k}`, v] as [string, string]),
      ];
      for (const [key, value] of strings) {
        expect(value.trim().length, `${lang}.${key}`).toBeGreaterThan(0);
        expect(value, `${lang}.${key} double space`).not.toMatch(/  /);
        expect(value, `${lang}.${key} bad period`).not.toMatch(/。 /);
        if (lang !== 'zh' && lang !== 'ja') expect(value, `${lang}.${key} Han`).not.toMatch(/\p{Script=Han}/u);
      }
      if (lang !== 'en') {
        expect(labels.title, `${lang}.title`).not.toBe(en.title);
        expect(labels.loading, `${lang}.loading`).not.toBe(en.loading);
        expect(labels.help, `${lang}.help`).not.toBe(en.help);
        expect(labels.closeup, `${lang}.closeup`).not.toBe(en.closeup);
        expect(labels.play, `${lang}.play`).not.toBe(en.play);
        if (lang !== 'fr') {
          expect(labels.pause, `${lang}.pause`).not.toBe(en.pause);
        }
        expect(labels.names.iss, `${lang}.names.iss`).not.toBe(en.names.iss);
        expect(labels.names.earth, `${lang}.names.earth`).not.toBe(en.names.earth);
        expect(labels.names.jwst, `${lang}.names.jwst`).not.toBe(en.names.jwst);
        expect(labels.names.parker, `${lang}.names.parker`).not.toBe(en.names.parker);
        expect(labels.names.perseverance, `${lang}.names.perseverance`).not.toBe(en.names.perseverance);
        expect(labels.names.ingenuity, `${lang}.names.ingenuity`).not.toBe(en.names.ingenuity);
        if (!['es', 'pt', 'fr'].includes(lang)) {
          expect(labels.names.rosetta, `${lang}.names.rosetta`).not.toBe(en.names.rosetta);
        }
        expect(labels.names.insight, `${lang}.names.insight`).not.toBe(en.names.insight);
        expect(labels.names.chandra, `${lang}.names.chandra`).not.toBe(en.names.chandra);
        expect(labels.names.dawn, `${lang}.names.dawn`).not.toBe(en.names.dawn);
        expect(labels.names.messenger, `${lang}.names.messenger`).not.toBe(en.names.messenger);
        expect(labels.names.magellan, `${lang}.names.magellan`).not.toBe(en.names.magellan);
        if (!['es', 'pt', 'fr'].includes(lang)) {
          expect(labels.names.pioneer10, `${lang}.names.pioneer10`).not.toBe(en.names.pioneer10);
        }
        expect(labels.names.kepler, `${lang}.names.kepler`).not.toBe(en.names.kepler);
        expect(labels.names.lro, `${lang}.names.lro`).not.toBe(en.names.lro);
        expect(labels.names.stardust, `${lang}.names.stardust`).not.toBe(en.names.stardust);
        expect(labels.names.ds1, `${lang}.names.ds1`).not.toBe(en.names.ds1);
        if (!['es', 'pt', 'fr'].includes(lang)) {
          expect(labels.names.odyssey, `${lang}.names.odyssey`).not.toBe(en.names.odyssey);
          expect(labels.names.ulysses, `${lang}.names.ulysses`).not.toBe(en.names.ulysses);
          expect(labels.names.mgs, `${lang}.names.mgs`).not.toBe(en.names.mgs);
          expect(labels.names.clementine, `${lang}.names.clementine`).not.toBe(en.names.clementine);
          expect(labels.names.near, `${lang}.names.near`).not.toBe(en.names.near);
          expect(labels.names.themis, `${lang}.names.themis`).not.toBe(en.names.themis);
          expect(labels.names.ibex, `${lang}.names.ibex`).not.toBe(en.names.ibex);
          expect(labels.names.cluster2, `${lang}.names.cluster2`).not.toBe(en.names.cluster2);
          expect(labels.names.maven, `${lang}.names.maven`).not.toBe(en.names.maven);
          expect(labels.names.sentinel6, `${lang}.names.sentinel6`).not.toBe(en.names.sentinel6);
          expect(labels.names.cloudsat, `${lang}.names.cloudsat`).not.toBe(en.names.cloudsat);
          expect(labels.names.aquarius, `${lang}.names.aquarius`).not.toBe(en.names.aquarius);
          expect(labels.names.gateway, `${lang}.names.gateway`).not.toBe(en.names.gateway);
          expect(labels.names.icesat2, `${lang}.names.icesat2`).not.toBe(en.names.icesat2);
          expect(labels.names['apollo-soyuz'], `${lang}.names.apollo-soyuz`).not.toBe(en.names['apollo-soyuz']);
          expect(labels.names.dsn70, `${lang}.names.dsn70`).not.toBe(en.names.dsn70);
          expect(labels.names.mro, `${lang}.names.mro`).not.toBe(en.names.mro);
          expect(labels.names.gemini, `${lang}.names.gemini`).not.toBe(en.names.gemini);
          expect(labels.names.quikscat, `${lang}.names.quikscat`).not.toBe(en.names.quikscat);
          expect(labels.names.tess, `${lang}.names.tess`).not.toBe(en.names.tess);
          expect(labels.names.aqua, `${lang}.names.aqua`).not.toBe(en.names.aqua);
          expect(labels.names.aura, `${lang}.names.aura`).not.toBe(en.names.aura);
          expect(labels.names.tdrs, `${lang}.names.tdrs`).not.toBe(en.names.tdrs);
          expect(labels.names.landsat45, `${lang}.names.landsat45`).not.toBe(en.names.landsat45);
          expect(labels.names.dsn34, `${lang}.names.dsn34`).not.toBe(en.names.dsn34);
          expect(labels.names.landsat123, `${lang}.names.landsat123`).not.toBe(en.names.landsat123);
          expect(labels.names.sev, `${lang}.names.sev`).not.toBe(en.names.sev);
          expect(labels.names.grace, `${lang}.names.grace`).not.toBe(en.names.grace);
          expect(labels.names.cygnss, `${lang}.names.cygnss`).not.toBe(en.names.cygnss);
          expect(labels.names.acrimsat, `${lang}.names.acrimsat`).not.toBe(en.names.acrimsat);
        }
        if (!['es', 'pt'].includes(lang)) {
          expect(labels.cometLink, `${lang}.cometLink`).not.toBe(en.cometLink);
        }
        if (!['es', 'pt', 'fr'].includes(lang)) {
          expect(labels.names.cassini, `${lang}.names.cassini`).not.toBe(en.names.cassini);
          expect(labels.names.voyager1, `${lang}.names.voyager1`).not.toBe(en.names.voyager1);
          expect(labels.names.juno, `${lang}.names.juno`).not.toBe(en.names.juno);
          expect(labels.names.osirisrex, `${lang}.names.osirisrex`).not.toBe(en.names.osirisrex);
        }
      }
    }
  });
});
