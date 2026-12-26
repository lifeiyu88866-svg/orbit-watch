import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { SATURN_RING_INNER_KM, SATURN_RING_OUTER_KM, SOLAR_BODIES } from '../src/orbit/solar-system';
import { makeSaturnRingGeometry, makeSolarBodyGeometry, setPlanetocentricUV } from '../src/scene/solar-geometry';

describe('solar geometry', () => {
  it.each(SOLAR_BODIES)('preserves $en’s equatorial and polar radii', (body) => {
    const mesh = makeSolarBodyGeometry(body);
    mesh.computeBoundingBox();
    const bound = mesh.boundingBox!;
    expect(bound.max.x).toBeCloseTo(1, 6);
    expect(bound.max.z).toBeCloseTo(1, 6);
    expect(bound.max.y).toBeCloseTo(body.polar / body.radius, 6);
    expect(bound.min.y).toBeCloseTo(-body.polar / body.radius, 6);
    const i = 16 * 129 + 64;
    const p = new Vector3().fromBufferAttribute(mesh.getAttribute('position'), i);
    const n = new Vector3().fromBufferAttribute(mesh.getAttribute('normal'), i);
    expect(n.distanceTo(new Vector3(p.x, p.y / (body.polar / body.radius) ** 2, p.z).normalize())).toBeLessThan(1e-6);
    const uv = mesh.getAttribute('uv');
    expect(uv.getX(i)).toBeCloseTo(.5);
    expect(uv.getY(i)).toBeCloseTo(.75);
  });

  it('preserves the audited Miranda mosaic including every no-data gap', () => {
    // Pin the exact file rebuilt from USGS I-1920 (docs/SOLAR_ATLAS.md).
    // Equal pixel counts can hide swapped coverage. Registration is checked separately.
    const webp = readFileSync(new URL('../public/textures/solar/miranda.webp', import.meta.url));
    expect(createHash('sha256').update(webp).digest('hex')).toBe(
      '72f2f192609e4ec94620b7884d85dbb80bff5d686e3bfcedf70fb8876881e375',
    );
  });

  // Pin the rebuilt USGS/IAU files documented in docs/SOLAR_ATLAS.md.
  // File identity complements the separate landmark and projection checks.
  it.each([
    ['io', '9f7fe9e9e48bbc3ca1a695e3c904d5cd4e46d1824783217702dd805161a345f8'],
    ['europa', '3232b78eaab666dc3d247e7412672881aabb63fe635eb94f719c96327c08c091'],
    ['ganymede', '02a8a4e2c27a3ef0871c5a4d25ff0726516afa7c3c3e17848b69f2bf7b361e49'],
    ['callisto', '4e9b78fade25e29038b41b2e307e8fb4ce949a63572881e91d37f0a107277ae4'],
  ])('preserves the archived %s mosaic', (moon, sha256) => {
    const file = new URL(`../public/textures/solar/${moon}.webp`, import.meta.url);
    expect(createHash('sha256').update(readFileSync(file)).digest('hex')).toBe(sha256);
  });

  it('registers Mars MOLA eastward at planetocentric latitude', () => {
    const mars = SOLAR_BODIES.find(b => b.id === 'mars')!;
    const mesh = makeSolarBodyGeometry(mars, 256);
    setPlanetocentricUV(mesh);
    const { uv, position } = mesh.attributes;
    const i = 32 * 257 + 192;
    expect(position.getZ(i)).toBeLessThan(0); // 90°E
    expect(uv.getX(i)).toBe(.75);
    expect(uv.getY(i)).toBeCloseTo(.5 + Math.atan(mars.polar / mars.radius) / Math.PI, 6);

    const png = readFileSync(new URL('../public/textures/solar/mars-mola.png', import.meta.url));
    const at = png.indexOf('IDAT');
    const rows = inflateSync(png.subarray(at + 4, at + 4 + png.readUInt32BE(at - 4)));
    expect(rows.length).toBe(1441 * 720); // one filter byte before each row of palette indices
    const cell = (lat: number, east: number) =>
      rows[Math.floor((90 - lat) * 4) * 1441 + 1 + Math.floor(((east + 180) % 360) * 4)];
    expect(cell(18.40, 226)).toBe(116); // Olympus Mons
    expect([-10.74, -13.74, -16.74].map(lat => cell(lat, 300.8))).toEqual([67, 22, 70]); // Valles Marineris
  });

  it('maps Vesta by planetocentric latitude and wraps the 150°E cut', () => {
    const mesh = makeSolarBodyGeometry({ id: 'vesta', radius: 280.93, polar: 226.33 }, 144);
    const uv = mesh.getAttribute('uv');
    // At 45° parametric latitude, the ray from the center has a smaller latitude.
    expect(uv.getY(18 * 145)).toBeCloseTo(.5 + Math.atan(226.33 / 280.93) / Math.PI, 6);
    const equator = 36 * 145;
    expect(uv.getX(equator + 60)).toBeCloseTo(.5, 6); // 330°E
    expect(uv.getX(equator + 132)).toBeCloseTo(1, 6);
    expect(uv.getX(equator + 144) - uv.getX(equator)).toBeCloseTo(1, 6);
  });

  it('leaves an open center and maps ring texture along physical radius', () => {
    const radius = SOLAR_BODIES.find((b) => b.id === 'saturn')!.radius;
    const mesh = makeSaturnRingGeometry(radius);
    const xyz = mesh.getAttribute('position');
    const uv = mesh.getAttribute('uv');
    for (let i = 0; i < xyz.count; i++) {
      expect(xyz.getY(i)).toBe(0);
      expect(Math.hypot(xyz.getX(i), xyz.getZ(i))).toBeCloseTo((i % 2 ? SATURN_RING_OUTER_KM : SATURN_RING_INNER_KM) / radius, 6);
      expect(uv.getX(i)).toBe(i % 2);
    }
    const idx = mesh.getIndex()!;
    const [a,b,c] = [0,1,2].map((i) => new Vector3().fromBufferAttribute(xyz, idx.getX(i)));
    expect(b.sub(a).cross(c.sub(a)).y).toBeGreaterThan(0);
    expect(() => makeSaturnRingGeometry(0)).toThrow(RangeError);
  });

  it('locates the Cassini Division and Encke Gap in the shipped Saturn strip', () => {
    // build-saturn-rings writes one unfiltered RGBA row in a single IDAT.
    const png = readFileSync(new URL('../public/textures/solar/saturn-pps.png', import.meta.url));
    const width = png.readUInt32BE(16);
    const idat = png.indexOf('IDAT');
    const row = inflateSync(png.subarray(idat + 4, idat + 4 + png.readUInt32BE(idat - 4)));
    expect(row[0]).toBe(0);
    expect(row.length).toBe(1 + 4 * width);
    const meanAlpha = (from: number, to: number) => {
      const step = (SATURN_RING_OUTER_KM - SATURN_RING_INNER_KM) / width;
      const start = Math.round((from - SATURN_RING_INNER_KM) / step);
      const end = Math.round((to - SATURN_RING_INNER_KM) / step);
      let sum = 0;
      for (let x = start; x < end; x++) sum += row[4 + x * 4];
      return sum / (end - start);
    };
    expect(meanAlpha(70000, 74000)).toBe(0);
    expect(meanAlpha(115500, 117300)).toBeGreaterThan(150);
    const division = meanAlpha(117700, 121900);
    expect(division).toBeGreaterThan(5); // low opacity, not empty
    expect(division).toBeLessThan(50);
    expect(meanAlpha(122300, 123500)).toBeGreaterThan(80);
    expect(meanAlpha(133100, 133330)).toBeGreaterThan(75);
    expect(meanAlpha(133480, 133670)).toBeLessThan(15);
    expect(meanAlpha(133800, 134100)).toBeGreaterThan(75);
    expect(meanAlpha(136850, 140220)).toBe(0);
  });
});
