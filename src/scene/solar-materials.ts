import * as THREE from 'three';

// Directions point from the body toward the studio Sun. The atlas is not an
// ephemeris for local illumination; the same direction drives each layer.
export const SOLAR_DEFAULT_PHASE = 51;
export function solarStudioDirection(phase: number, into: THREE.Vector3): THREE.Vector3 {
  const azimuth = THREE.MathUtils.degToRad(15 - phase);
  return into.set(Math.sin(azimuth), .31, Math.cos(azimuth)).normalize();
}

const localVertex = /* glsl */ `
  varying vec3 solarLocalPoint;
  varying vec2 solarUV;
`;
const localAssign = /* glsl */ `
  solarLocalPoint = position;
  solarUV = uv;
`;
const worldVertex = /* glsl */ `
  varying vec3 solarNormal;
  varying vec2 solarUV;
  void main() {
    solarUV = uv;
    solarNormal = mat3(modelMatrix)*normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

function planetPatch(shader: THREE.WebGLProgramParametersWithUniforms, declarations: string, lights: string) {
  shader.vertexShader = localVertex + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + localAssign);
  shader.fragmentShader = declarations + localVertex + shader.fragmentShader.replace('#include <opaque_fragment>', lights + '\n#include <opaque_fragment>');
}

/** Texture reflects observed night-light patterns, not live city brightness. */
export function addEarthNight(
  material: THREE.MeshStandardMaterial, nights: THREE.Texture, sun: THREE.Vector3,
) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.solarNight = { value: nights };
    shader.uniforms.solarSunLocal = { value: sun };
    planetPatch(shader, 'uniform sampler2D solarNight; uniform vec3 solarSunLocal;', /* glsl */ `
      float night = 1.0 - smoothstep(-.31, -.02, dot(normalize(solarLocalPoint), solarSunLocal));
      vec3 city = texture2D(solarNight, solarUV).rgb;
      // The composite has a blue basemap. Keep warm and neutral lights,
      // not shorelines or unlit terrain painted into its background.
      float lit = max(city.r - .64 * city.b - .003, 0.0);
      outgoingLight += night * lit * vec3(2.10, 1.61, 1.06);
    `);
  };
  material.customProgramCacheKey = () => 'solar-earth-night-v1';
  material.needsUpdate = true;
}

/** Thin observed cloud layer, illuminated independently of ground and city lights. */
export function makeEarthClouds(map: THREE.Texture, sun: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { cloudMap: { value: map }, solarSun: { value: sun } },
    vertexShader: worldVertex,
    fragmentShader: /* glsl */ `
      uniform sampler2D cloudMap;
      uniform vec3 solarSun;
      varying vec3 solarNormal;
      varying vec2 solarUV;
      void main() {
        float cover = smoothstep(.10, .88, texture2D(cloudMap, solarUV).r);
        float sunlit = smoothstep(-.10, .75, dot(normalize(solarNormal), solarSun));
        vec3 color = mix(vec3(.02, .034, .058), vec3(1.22, 1.17, 1.10), sunlit);
        gl_FragColor = vec4(color, cover * mix(.43, .90, sunlit));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false,
  });
}

export function makeSolarPhotosphere(map: THREE.Texture | null): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ map, color: map ? 0xffffff : 0xffbb45 });
  const solarTime = { value: 0 };
  material.userData.solarTime = solarTime;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.solarTime = solarTime;
    shader.vertexShader = 'varying float solarMu;\nvarying vec3 solarDir;\n' + shader.vertexShader.replace('#include <project_vertex>', /* glsl */ `
      #include <project_vertex>
      solarMu = dot(normalize(normalMatrix * normal), normalize(-mvPosition.xyz));
      solarDir = normalize(position);
    `);
    shader.fragmentShader = 'uniform float solarTime;\nvarying float solarMu;\nvarying vec3 solarDir;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
      float mu = clamp(solarMu, 0.0, 1.0);
      // The archive below shows measured intensity; this palette is only
      // for the rotatable, illustrative photosphere.
      float radiance = dot(outgoingLight, vec3(.40, .53, .07));
      float cell = sin(solarDir.x * 26.0 + solarTime * 0.85) * cos(solarDir.y * 23.0 - solarTime * 0.65)
                 + 0.5 * sin(solarDir.z * 38.0 - solarTime * 1.1 + solarDir.x * 14.0);
      radiance *= 0.96 + 0.045 * cell;
      vec3 thermal = mix(vec3(.80, .42, .17), vec3(1.22, .99, .68), smoothstep(.12, .72, radiance));
      float limb = .43 + .57 * pow(mu, .63);
      outgoingLight = thermal * radiance * 1.48 * limb;
      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey = () => 'solar-photosphere-v2';
  return material;
}

interface SaturnShadows {
  sun: THREE.Vector3;
  inner: number;
  outer: number;
  polar: number;
}

export function addSaturnRingShadow(
  material: THREE.MeshStandardMaterial, rings: THREE.MeshBasicMaterial, params: SaturnShadows,
) {
  material.onBeforeCompile = (shader) => {
    // The program can outlive the fallback map. Sample the same strip as the rings.
    shader.uniforms.ringStrip = { get value() { return rings.map; } };
    shader.uniforms.sunLocal = { value: params.sun };
    shader.uniforms.ringBounds = { value: new THREE.Vector2(params.inner, params.outer) };
    planetPatch(shader, 'uniform sampler2D ringStrip; uniform vec3 sunLocal; uniform vec2 ringBounds;', /* glsl */ `
      if (abs(sunLocal.y) > 0.001) {
        float ray = -solarLocalPoint.y / sunLocal.y;
        vec3 atRing = solarLocalPoint + ray * sunLocal;
        float radius = length(atRing.xz);
        if (ray > .001 && radius > ringBounds.x && radius < ringBounds.y &&
            dot(normalize(solarLocalPoint), sunLocal) > .0) {
          float u = (radius - ringBounds.x) / (ringBounds.y - ringBounds.x);
          float opacity = (texture2D(ringStrip, vec2(u - .0018, .5)).a +
                           texture2D(ringStrip, vec2(u, .5)).a +
                           texture2D(ringStrip, vec2(u + .0018, .5)).a) / 3.0;
          outgoingLight *= 1.0 - .76 * opacity;
        }
      }
    `);
  };
  material.customProgramCacheKey = () => 'solar-ring-shadow-v1';
  material.needsUpdate = true;
}

export function makeSaturnRingMaterial(strip: THREE.Texture | null, params: SaturnShadows): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    map: strip, color: strip ? 0xffffff : 0xcebd93, side: THREE.DoubleSide, transparent: true,
    depthWrite: false, opacity: strip ? 1 : .33,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.sunLocal = { value: params.sun };
    shader.uniforms.polar = { value: params.polar };
    planetPatch(shader, 'uniform vec3 sunLocal; uniform float polar;', /* glsl */ `
      // Closest point of the outgoing Sun ray in unit-ellipsoid space.
      vec3 p = solarLocalPoint / vec3(1.0, polar, 1.0);
      vec3 d = normalize(sunLocal / vec3(1.0, polar, 1.0));
      float t = max(0.0, -dot(p, d));
      float unshadowed = smoothstep(.978, 1.022, length(p + t*d));
      float incidence = mix(.61, 1.12, sqrt(abs(sunLocal.y)));
      outgoingLight *= incidence * mix(.105, 1.0, unshadowed);
    `);
  };
  mat.customProgramCacheKey = () => 'solar-body-shadow-v1';
  return mat;
}
