import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  SATURN_RING_INNER_KM,
  SATURN_RING_OUTER_KM,
  SOLAR_BODIES,
  SOLAR_DAY_MS,
} from '../src/orbit/solar-bodies';
import { buildSolarCorona, buildSolarLimb } from '../src/scene/solar-atmosphere';
import {
  SOLAR_DEFAULT_PHASE,
  addEarthNight,
  addSaturnRingShadow,
  makeEarthClouds,
  makeSaturnRingMaterial,
  makeSolarPhotosphere,
  solarStudioDirection,
} from '../src/scene/solar-materials';
import { makeSolarSky } from '../src/scene/solar-sky';

describe('solar-bodies invariants', () => {
  it('defines 9 unique bodies with valid radii, periods, bilingual copy, and Saturn ring bounds', () => {
    expect(SOLAR_DAY_MS).toBe(86_400_000);
    expect(SOLAR_BODIES).toHaveLength(9);
    const ids = new Set(SOLAR_BODIES.map((b) => b.id));
    expect(ids.size).toBe(9);
    for (const body of SOLAR_BODIES) {
      expect(body.radius).toBeGreaterThan(0);
      expect(body.polar).toBeGreaterThan(0);
      expect(body.radius).toBeGreaterThanOrEqual(body.polar);
      expect(body.zh.trim().length).toBeGreaterThan(0);
      expect(body.en.trim().length).toBeGreaterThan(0);
      expect(body.noteZh.trim().length).toBeGreaterThan(0);
      expect(body.noteEn.trim().length).toBeGreaterThan(0);
    }
    const saturn = SOLAR_BODIES.find((b) => b.id === 'saturn')!;
    expect(SATURN_RING_INNER_KM).toBeGreaterThan(saturn.radius);
    expect(SATURN_RING_OUTER_KM).toBeGreaterThan(SATURN_RING_INNER_KM);
  });
});

describe('solar-atmosphere', () => {
  it('returns an empty named group for unknown bodies, 1 shell for planets, and 2 additive shells for the Sun', () => {
    const unknown = buildSolarLimb('pluto');
    expect(unknown.name).toBe('solar-limb-pluto');
    expect(unknown.children).toHaveLength(0);

    const sunDir = new THREE.Vector3(0, 1, 0);
    const earth = buildSolarLimb('earth', sunDir);
    expect(earth.children).toHaveLength(1);
    const earthShell = earth.children[0] as THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
    expect(earthShell.name).toBe('solar-limb-shell');
    expect(earthShell.material.blending).toBe(THREE.NormalBlending);
    expect(earthShell.material.depthWrite).toBe(false);
    expect(earthShell.material.uniforms.isSun.value).toBe(0);
    expect(earthShell.material.uniforms.sunDirection.value).toBe(sunDir);

    const sun = buildSolarLimb('sun', sunDir);
    expect(sun.children).toHaveLength(2);
    expect(sun.children.map((c) => c.name)).toEqual(['solar-limb-shell', 'solar-diffuse-envelope']);
    const sunShell = sun.children[0] as THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
    expect(sunShell.material.blending).toBe(THREE.AdditiveBlending);
    expect(sunShell.material.uniforms.isSun.value).toBe(1);
  });

  it('builds an animated 3-shell Fresnel solar corona with synchronized uTime updates', () => {
    const corona = buildSolarCorona();
    expect(corona.group.name).toBe('solar-corona-dynamic');
    expect(corona.group.children.map((c) => c.name)).toEqual([
      'solar-corona-veil',
      'solar-corona-outer',
      'solar-chromosphere-rim',
    ]);
    const veil = corona.group.children[0] as THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
    const outer = corona.group.children[1] as THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
    const chromo = corona.group.children[2] as THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
    expect(outer.material.side).toBe(THREE.BackSide);
    expect(outer.material.blending).toBe(THREE.AdditiveBlending);
    expect(outer.material.depthWrite).toBe(false);
    expect(chromo.material.uniforms.uTime.value).toBe(0);
    corona.update(2.5);
    expect(veil.material.uniforms.uTime.value).toBe(2.5);
    expect(outer.material.uniforms.uTime.value).toBe(2.5);
    expect(chromo.material.uniforms.uTime.value).toBe(2.5);
    expect(outer.rotation.y).toBeCloseTo(2.5 * 0.045, 6);
    expect(veil.rotation.y).toBeCloseTo(-2.5 * 0.025, 6);
  });
});

describe('solar-materials', () => {
  it('computes a normalized studio Sun direction that rotates with phase', () => {
    const a = solarStudioDirection(SOLAR_DEFAULT_PHASE, new THREE.Vector3());
    const b = solarStudioDirection(SOLAR_DEFAULT_PHASE + 90, new THREE.Vector3());
    expect(a.length()).toBeCloseTo(1, 6);
    expect(b.length()).toBeCloseTo(1, 6);
    expect(a.y).toBeCloseTo(b.y, 6);
    expect(a.dot(b)).toBeLessThan(0.5);
  });

  it('builds cloud, photosphere, and Saturn ring materials with expected fallbacks and shader patches', () => {
    const tex = new THREE.Texture();
    const sun = new THREE.Vector3(1, 0.3, 0).normalize();

    const clouds = makeEarthClouds(tex, sun);
    expect(clouds.transparent).toBe(true);
    expect(clouds.depthWrite).toBe(false);
    expect(clouds.uniforms.cloudMap.value).toBe(tex);
    expect(clouds.uniforms.solarSun.value).toBe(sun);

    const fallbackSun = makeSolarPhotosphere(null);
    expect(fallbackSun.color.getHex()).toBe(0xffbb45);
    expect(fallbackSun.customProgramCacheKey()).toBe('solar-photosphere-v2');
    expect((fallbackSun.userData.solarTime as { value: number }).value).toBe(0);
    const sunShader = {
      vertexShader: '#include <project_vertex>',
      fragmentShader: '#include <opaque_fragment>',
      uniforms: {} as Record<string, { value: unknown }>,
    };
    fallbackSun.onBeforeCompile(sunShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    expect(sunShader.uniforms.solarTime).toBe(fallbackSun.userData.solarTime);
    expect(sunShader.fragmentShader).toContain('solarTime');
    const texturedSun = makeSolarPhotosphere(tex);
    expect(texturedSun.color.getHex()).toBe(0xffffff);

    const fallbackRing = makeSaturnRingMaterial(null, { sun, inner: 1.1, outer: 2.3, polar: 0.9 });
    expect(fallbackRing.opacity).toBeCloseTo(0.33, 5);
    expect(fallbackRing.side).toBe(THREE.DoubleSide);
    expect(fallbackRing.depthWrite).toBe(false);
    const liveRing = makeSaturnRingMaterial(tex, { sun, inner: 1.1, outer: 2.3, polar: 0.9 });
    expect(liveRing.opacity).toBe(1);

    const earthMat = new THREE.MeshStandardMaterial();
    addEarthNight(earthMat, tex, sun);
    expect(earthMat.customProgramCacheKey()).toBe('solar-earth-night-v1');
    const earthShader = {
      vertexShader: '#include <begin_vertex>',
      fragmentShader: '#include <opaque_fragment>',
      uniforms: {} as Record<string, { value: unknown }>,
    };
    earthMat.onBeforeCompile(earthShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    expect(earthShader.fragmentShader).toContain('solarNight');
    expect(earthShader.uniforms.solarSunLocal.value).toBe(sun);

    const saturnMat = new THREE.MeshStandardMaterial();
    addSaturnRingShadow(saturnMat, liveRing, { sun, inner: 1.1, outer: 2.3, polar: 0.9 });
    expect(saturnMat.customProgramCacheKey()).toBe('solar-ring-shadow-v1');
    const saturnShader = {
      vertexShader: '#include <begin_vertex>',
      fragmentShader: '#include <opaque_fragment>',
      uniforms: {} as Record<string, { value: unknown }>,
    };
    saturnMat.onBeforeCompile(saturnShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    expect(saturnShader.uniforms.ringStrip.value).toBe(tex);
    const nextTex = new THREE.Texture();
    liveRing.map = nextTex;
    expect(saturnShader.uniforms.ringStrip.value).toBe(nextTex);
  });
});

describe('solar-sky', () => {
  it('returns undefined when 2d context is unavailable, skips unchanged frames, and redraws on rotation', () => {
    const noCtx = { getContext: vi.fn(() => null) } as unknown as HTMLCanvasElement;
    expect(makeSolarSky(noCtx)).toBeUndefined();

    const ctx = {
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      fillRect: vi.fn(),
      createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      fillStyle: '',
      globalAlpha: 1,
    };
    const canvas = { width: 300, height: 150, getContext: vi.fn(() => ctx) } as unknown as HTMLCanvasElement;
    const model = { width: 400, height: 300 } as unknown as HTMLCanvasElement;
    const camera = new THREE.PerspectiveCamera(45, 400 / 300, 0.1, 100);
    const draw = makeSolarSky(canvas);
    expect(draw).toBeTypeOf('function');

    draw!(camera, model, 1);
    expect(canvas.width).toBe(400);
    expect(canvas.height).toBe(300);
    expect(ctx.clearRect).toHaveBeenCalledTimes(1);
    expect(ctx.arc.mock.calls.length).toBeGreaterThan(100);

    // Same size & same camera orientation skips redundant redraw.
    draw!(camera, model, 1);
    expect(ctx.clearRect).toHaveBeenCalledTimes(1);

    // Rotating the camera triggers a redraw.
    camera.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4);
    draw!(camera, model, 1);
    expect(ctx.clearRect).toHaveBeenCalledTimes(2);
  });

  it('still draws the first frame when canvas is pre-sized to match model with an identity quaternion', () => {
    const ctx = {
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      fillRect: vi.fn(),
      createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      fillStyle: '',
      globalAlpha: 1,
    };
    const canvas = { width: 400, height: 300, getContext: vi.fn(() => ctx) } as unknown as HTMLCanvasElement;
    const model = { width: 400, height: 300 } as unknown as HTMLCanvasElement;
    const camera = new THREE.PerspectiveCamera(45, 400 / 300, 0.1, 100);
    const draw = makeSolarSky(canvas);
    draw!(camera, model, 1);
    expect(ctx.clearRect).toHaveBeenCalledTimes(1);
    draw!(camera, model, 1);
    expect(ctx.clearRect).toHaveBeenCalledTimes(1);
    camera.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.2);
    draw!(camera, model, 1);
    expect(ctx.clearRect).toHaveBeenCalledTimes(2);
  });
});
