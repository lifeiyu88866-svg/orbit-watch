import * as THREE from 'three';
import { SATURN_RING_INNER_KM, SATURN_RING_OUTER_KM } from '../orbit/solar-system';

/** Reference ellipsoid, not terrain. +Y is north and +X is the equatorial prime meridian. */
export function makeSolarBodyGeometry(body: { polar: number; radius: number }, segments = 128): THREE.BufferGeometry {
  // BufferGeometry.scale also transforms normals by the inverse-transpose.
  return new THREE.SphereGeometry(1, segments, segments / 2).scale(1, body.polar / body.radius, 1);
}

/** Open, zero-thickness equatorial annulus. A double-sided material shows both faces. */
export function makeSaturnRingGeometry(equatorialRadiusKm: number): THREE.BufferGeometry {
  if (!Number.isFinite(equatorialRadiusKm) || equatorialRadiusKm <= 0) {
    throw new RangeError('Invalid Saturn equatorial radius');
  }
  const inner = SATURN_RING_INNER_KM / equatorialRadiusKm;
  const outer = SATURN_RING_OUTER_KM / equatorialRadiusKm;
  const segments = 256;
  const positions: number[] = [];
  const normals: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const angle = i === segments ? 0 : 2 * Math.PI * i / segments;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (const radius of [inner, outer]) {
      positions.push(radius * c, 0, -radius * s);
      normals.push(0, 1, 0);
      uv.push(radius === inner ? 0 : 1, i / segments);
    }
    if (i < segments) {
      const a = 2 * i;
      indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  return geometry;
}
