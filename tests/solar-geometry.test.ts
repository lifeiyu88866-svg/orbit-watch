import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { SATURN_RING_INNER_KM, SATURN_RING_OUTER_KM, SOLAR_BODIES } from '../src/orbit/solar-system';
import { makeSaturnRingGeometry, makeSolarBodyGeometry } from '../src/scene/solar-geometry';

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
});
