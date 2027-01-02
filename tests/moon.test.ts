import { describe, expect, it } from 'vitest';
import { moonPhase } from '../src/orbit/moon';
import {
  SMAA_AUTO_MIN_WIDTH,
  buildMoonGeometry,
  cloudLayersVisible,
  disposeObjectTree,
  initialQualityTier,
  postProcessProfile,
  shouldEnableSpacecraftModelsOnIdle,
  shouldLoadSmaaPass,
} from '../src/scene/earth';

describe('moonPhase', () => {
  it('is dark at a known new moon and bright half a cycle later', () => {
    const newMoon = moonPhase(new Date(Date.UTC(2000, 0, 6, 18, 14)));
    expect(newMoon.illumination).toBeLessThan(0.01);
    const full = moonPhase(new Date(Date.UTC(2000, 0, 21, 4, 40)));
    expect(full.illumination).toBeGreaterThan(0.99);
  });
  it('age stays inside one synodic month', () => {
    const phase = moonPhase(new Date(Date.UTC(2026, 11, 13, 15, 31)));
    expect(phase.ageDays).toBeGreaterThanOrEqual(0);
    expect(phase.ageDays).toBeLessThan(29.54);
    expect(phase.illumination).toBeGreaterThanOrEqual(0);
    expect(phase.illumination).toBeLessThanOrEqual(1);
  });
});

describe('buildMoonGeometry', () => {
  it('builds a deterministic displaced lunar sphere with finite positions, colors, and unit normals', () => {
    const first = buildMoonGeometry();
    const second = buildMoonGeometry();
    const pos = first.attributes.position.array as Float32Array;
    const col = first.attributes.color.array as Float32Array;
    const nrm = first.attributes.normal.array as Float32Array;
    const pos2 = second.attributes.position.array as Float32Array;
    const baseRadius = 1737.4 / 6371.0088;
    let minR = Infinity;
    let maxR = -Infinity;
    let minC = Infinity;
    let maxC = -Infinity;
    let nonFinite = 0;
    let nonUnitNormals = 0;

    expect(first.attributes.position.count).toBe(221 * 161);
    expect(col.length).toBe(pos.length);
    expect(nrm.length).toBe(pos.length);
    expect(Array.from(pos.slice(0, 60))).toEqual(Array.from(pos2.slice(0, 60)));

    for (let i = 0; i < first.attributes.position.count; i += 1) {
      const i3 = i * 3;
      const r = Math.hypot(pos[i3], pos[i3 + 1], pos[i3 + 2]);
      if (!Number.isFinite(r)) nonFinite += 1;
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
      const nLen = Math.hypot(nrm[i3], nrm[i3 + 1], nrm[i3 + 2]);
      if (Math.abs(nLen - 1) > 1e-3) nonUnitNormals += 1;
      for (let c = 0; c < 3; c += 1) {
        const v = col[i3 + c];
        if (!Number.isFinite(v)) nonFinite += 1;
        if (v < minC) minC = v;
        if (v > maxC) maxC = v;
      }
    }

    expect(nonFinite).toBe(0);
    // SphereGeometry leaves 2 degenerate zero-area seam vertices at the poles.
    expect(nonUnitNormals).toBeLessThanOrEqual(2);
    expect(minR).toBeGreaterThan(baseRadius - 0.06);
    expect(maxR).toBeLessThan(baseRadius + 0.06);
    expect(maxR - minR).toBeGreaterThan(0.005);
    expect(maxC - minC).toBeGreaterThan(0.05);
    first.dispose();
    second.dispose();
  });
});

describe('postProcessProfile', () => {
  it('keeps full composer + SMAA at tier 0 or highQuality and degrades at higher tiers', () => {
    expect(postProcessProfile(0, false)).toEqual({ composer: true, smaa: true });
    expect(postProcessProfile(1, false)).toEqual({ composer: true, smaa: false });
    expect(postProcessProfile(2, false)).toEqual({ composer: false, smaa: false });
    expect(postProcessProfile(2, true)).toEqual({ composer: true, smaa: true });
  });
});

describe('initialQualityTier', () => {
  it('uses tier 1 for saveData, 2g/slow-2g, or <= 2 GB memory and tier 0 otherwise', () => {
    expect(initialQualityTier({})).toBe(0);
    expect(initialQualityTier({ saveData: false, deviceMemory: 8 })).toBe(0);
    expect(initialQualityTier({ deviceMemory: 4 })).toBe(0);
    expect(initialQualityTier({ deviceMemory: 0 })).toBe(0);
    expect(initialQualityTier({ effectiveType: '3g' })).toBe(0);
    expect(initialQualityTier({ effectiveType: '4g' })).toBe(0);
    expect(initialQualityTier({ effectiveType: '2g' })).toBe(1);
    expect(initialQualityTier({ effectiveType: 'slow-2g' })).toBe(1);
    expect(initialQualityTier({ deviceMemory: 2 })).toBe(1);
    expect(initialQualityTier({ deviceMemory: 1 })).toBe(1);
    expect(initialQualityTier({ saveData: true, deviceMemory: 16 })).toBe(1);
  });
});

describe('cloudLayersVisible', () => {
  it('shows cloud layers only when clouds are enabled and qualityTier is 0', () => {
    expect(cloudLayersVisible(true, 0)).toBe(true);
    expect(cloudLayersVisible(false, 0)).toBe(false);
    expect(cloudLayersVisible(true, 1)).toBe(false);
    expect(cloudLayersVisible(true, 2)).toBe(false);
    expect(cloudLayersVisible(false, 2)).toBe(false);
  });
});

describe('shouldLoadSmaaPass', () => {
  it('defers SMAA on narrow viewports in auto mode while keeping desktop and 4K enabled', () => {
    expect(shouldLoadSmaaPass({ smaa: true }, false, 320)).toBe(false);
    expect(shouldLoadSmaaPass({ smaa: true }, false, SMAA_AUTO_MIN_WIDTH - 1)).toBe(false);
    expect(shouldLoadSmaaPass({ smaa: true }, false, SMAA_AUTO_MIN_WIDTH)).toBe(true);
    expect(shouldLoadSmaaPass({ smaa: true }, false, 1280)).toBe(true);
    expect(shouldLoadSmaaPass({ smaa: true }, true, 320)).toBe(true);
    expect(shouldLoadSmaaPass({ smaa: false }, false, 1280)).toBe(false);
    expect(shouldLoadSmaaPass({ smaa: false }, true, 320)).toBe(false);
    const slowTier = initialQualityTier({ effectiveType: '2g' });
    const slow2gTier = initialQualityTier({ effectiveType: 'slow-2g' });
    expect(shouldLoadSmaaPass(postProcessProfile(slowTier, false), false, 1280)).toBe(false);
    expect(shouldLoadSmaaPass(postProcessProfile(slow2gTier, false), false, 1280)).toBe(false);
    expect(shouldLoadSmaaPass(postProcessProfile(slowTier, true), true, 1280)).toBe(true);
    expect(shouldLoadSmaaPass(postProcessProfile(initialQualityTier({ effectiveType: '3g' }), false), false, 1280)).toBe(true);
    expect(shouldLoadSmaaPass(postProcessProfile(initialQualityTier({ effectiveType: '4g' }), false), false, 1280)).toBe(true);
  });
});

describe('shouldEnableSpacecraftModelsOnIdle', () => {
  it('runs idle GLB upgrades only on desktop-width devices without saveData or low memory', () => {
    expect(shouldEnableSpacecraftModelsOnIdle(320, {})).toBe(false);
    expect(shouldEnableSpacecraftModelsOnIdle(SMAA_AUTO_MIN_WIDTH - 1, {})).toBe(false);
    expect(shouldEnableSpacecraftModelsOnIdle(SMAA_AUTO_MIN_WIDTH, {})).toBe(true);
    expect(shouldEnableSpacecraftModelsOnIdle(1280, { deviceMemory: 8 })).toBe(true);
    expect(shouldEnableSpacecraftModelsOnIdle(1280, { saveData: true })).toBe(false);
    expect(shouldEnableSpacecraftModelsOnIdle(1280, { deviceMemory: 2 })).toBe(false);
    expect(shouldEnableSpacecraftModelsOnIdle(1280, { effectiveType: '2g' })).toBe(false);
    expect(shouldEnableSpacecraftModelsOnIdle(1280, { effectiveType: 'slow-2g' })).toBe(false);
    expect(shouldEnableSpacecraftModelsOnIdle(1280, { effectiveType: '3g' })).toBe(true);
    expect(shouldEnableSpacecraftModelsOnIdle(1280, { effectiveType: '4g' })).toBe(true);
  });
});

describe('disposeObjectTree', () => {
  it('disposes shared geometry, material, and shader/map textures exactly once', () => {
    const mk = <T extends object>(extra?: T) => {
      const obj = { calls: 0, dispose() { obj.calls += 1; }, ...extra };
      return obj;
    };
    const sharedGeom = mk();
    const mapTex = mk({ isTexture: true });
    const uniformTex = mk({ isTexture: true });
    const sharedMat = mk({ map: mapTex, uniforms: { tDay: { value: uniformTex } } });
    const uniqueGeom = mk();
    const nodes = [
      { geometry: sharedGeom, material: sharedMat },
      { geometry: sharedGeom, material: [sharedMat] },
      { geometry: uniqueGeom, material: undefined },
    ];
    const counts = disposeObjectTree({ traverse: (cb) => nodes.forEach(cb) });
    expect(counts).toEqual({ geometries: 2, materials: 1, textures: 2 });
    expect(sharedGeom.calls).toBe(1);
    expect(uniqueGeom.calls).toBe(1);
    expect(sharedMat.calls).toBe(1);
    expect(mapTex.calls).toBe(1);
    expect(uniformTex.calls).toBe(1);
  });
});
