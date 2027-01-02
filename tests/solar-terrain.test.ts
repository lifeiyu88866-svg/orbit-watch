import { describe, expect, it } from 'vitest';
import { MeshStandardMaterial, Texture } from 'three';
import { SOLAR_BODIES } from '../src/orbit/solar-system';
import { applyPlanetTerrain, setTerrainFactor, SOLAR_TERRAIN, terrainLocation } from '../src/scene/solar-terrain';

describe('measured solar terrain', () => {
  for (const id of ['mars', 'mercury'] as const) {
    const body = SOLAR_BODIES.find(b => b.id === id)!;
    const limits = SOLAR_TERRAIN[id]!;
    it('decodes signed elevations at real and enhanced scale for ' + id, () => {
      const material = new MeshStandardMaterial();
      applyPlanetTerrain(material, new Texture(), new Texture());
      setTerrainFactor(material, limits, body.radius, 1);
      expect(material.displacementBias * body.radius * 1000).toBeCloseTo(limits.lo);
      expect((material.displacementBias + material.displacementScale) * body.radius * 1000).toBeCloseTo(limits.hi);
      setTerrainFactor(material, limits, body.radius, 4);
      expect((material.displacementBias + material.displacementScale) * body.radius * 1000).toBeCloseTo(limits.hi * 4);
      expect(material.normalScale.x).toBe(4);
      setTerrainFactor(material, limits, body.radius, 0);
      expect(Math.abs(material.displacementBias)).toBe(0);
      expect(material.displacementScale).toBe(0);
      expect(material.normalScale.length()).toBe(0);
    });
    it('projects coordinates into the ellipsoid UV convention for ' + id, () => {
      expect(terrainLocation(body, 0, 90).z).toBeCloseTo(-1);
      expect(terrainLocation(body, 0, -180).x).toBeCloseTo(-1);
      expect(terrainLocation(body, 90, 0).y).toBeCloseTo(body.polar / body.radius);
    });
  }
});
