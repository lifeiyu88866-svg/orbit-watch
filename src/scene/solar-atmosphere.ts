import * as THREE from 'three';

interface Limb {
  color: number;
  radius: number;
  alpha: number;
  falloff: number;
}

// Chosen for legibility at close-up scale; radii and opacities aren't atmospheric measurements.
const LIMBS: ReadonlyMap<string, Limb> = new Map([
  ['sun', { color: 0xffb97e, radius: 1.022, alpha: 0.26, falloff: 3 }],
  ['venus', { color: 0xffdba1, radius: 1.029, alpha: 0.37, falloff: 5 }],
  ['earth', { color: 0x519fff, radius: 1.024, alpha: 0.84, falloff: 3.6 }],
  ['mars', { color: 0xe4a88a, radius: 1.013, alpha: 0.24, falloff: 7 }],
  ['jupiter', { color: 0xe6bb9e, radius: 1.011, alpha: 0.19, falloff: 6 }],
  ['saturn', { color: 0xeedcaa, radius: 1.009, alpha: 0.17, falloff: 7 }],
  ['uranus', { color: 0x92e4df, radius: 1.017, alpha: 0.29, falloff: 6 }],
  ['neptune', { color: 0x80afd9, radius: 1.018, alpha: 0.31, falloff: 6 }],
]);

const vertexShader = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vToViewer;
  varying vec3 vNormalWorld;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalMatrix * normal;
    vToViewer = -view.xyz;
    vNormalWorld = mat3(modelMatrix) * normal;
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 limbColor;
  uniform float opacity;
  uniform float falloff;
  uniform vec3 sunDirection;
  uniform float isSun;
  varying vec3 vNormalView;
  varying vec3 vToViewer;
  varying vec3 vNormalWorld;
  void main() {
    float mu = clamp(dot(normalize(vNormalView), normalize(vToViewer)), 0.0, 1.0);
    // Longer optical paths near the limb, with a feathered top of the shell.
    float sunlit = smoothstep(-.23, .46, dot(normalize(vNormalWorld), sunDirection));
    float exposure = mix(.035 + .965 * sunlit, 1.0, isSun);
    float alpha = opacity * exposure * pow(1.0 - mu, falloff) * smoothstep(0.0, 0.23, mu);
    gl_FragColor = vec4(limbColor, alpha);
    #include <colorspace_fragment>
  }
`;

/** Display-only limb for a radius-1 world. Match the body's polar ratio on group.scale.y. */
export function buildSolarLimb(bodyId: string, sunDirection = new THREE.Vector3(1, 1, 1).normalize()): THREE.Group {
  const group = new THREE.Group();
  group.name = `solar-limb-${bodyId}`;
  const limb = LIMBS.get(bodyId);
  if (!limb) return group;
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(limb.radius, 80, 48),
    new THREE.ShaderMaterial({
      uniforms: {
        limbColor: { value: new THREE.Color(limb.color) },
        opacity: { value: limb.alpha },
        falloff: { value: limb.falloff },
        sunDirection: { value: sunDirection },
        isSun: { value: bodyId === 'sun' ? 1 : 0 },
      },
      vertexShader, fragmentShader,
      transparent: true, depthTest: true, depthWrite: false, toneMapped: false,
      blending: bodyId === 'sun' ? THREE.AdditiveBlending : THREE.NormalBlending,
    }),
  );
  shell.name = 'solar-limb-shell';
  shell.renderOrder = 2;
  group.add(shell);
  if (bodyId === 'sun') {
    // Very faint diffuse envelope for the model. Filaments and flares
    // belong to the independently sourced SDO archive, not this shell.
    const envelopeMaterial = shell.material.clone();
    envelopeMaterial.uniforms.limbColor.value.set(0xff8c45);
    envelopeMaterial.uniforms.opacity.value = .07;
    envelopeMaterial.uniforms.falloff.value = 3.6;
    envelopeMaterial.uniforms.sunDirection.value = sunDirection;
    const envelope = new THREE.Mesh(new THREE.SphereGeometry(1.095, 80, 48), envelopeMaterial);
    envelope.name = 'solar-diffuse-envelope';
    envelope.renderOrder = 3;
    group.add(envelope);
  }
  return group;
}

const coronaVertexShader = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vToViewer;
  varying vec3 vLocalDir;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalMatrix * normal;
    vToViewer = -view.xyz;
    vLocalDir = normalize(position);
    gl_Position = projectionMatrix * view;
  }
`;

const coronaFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uFalloff;
  uniform vec3 uInnerColor;
  uniform vec3 uOuterColor;
  varying vec3 vNormalView;
  varying vec3 vToViewer;
  varying vec3 vLocalDir;
  void main() {
    // Outer BackSide shell peaks smoothly just outside the limb and dissolves into space.
    vec3 n = normalize(vNormalView);
    vec3 v = normalize(vToViewer);
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fresnel = pow(ndv, uFalloff);
    float az = atan(vLocalDir.z, vLocalDir.x);
    float lat = vLocalDir.y;
    float stream1 = 0.5 + 0.5 * sin(az * 6.0 - uTime * 0.62 + lat * 4.2);
    float stream2 = 0.5 + 0.5 * sin(az * 11.0 + uTime * 0.94 - lat * 6.5);
    float stream3 = 0.5 + 0.5 * sin(az * 17.0 - uTime * 1.25 + lat * 9.0);
    float rawPlume = 0.38 + 0.34 * stream1 + 0.18 * stream2 + 0.10 * stream3;
    float polarFade = smoothstep(0.0, 0.42, 1.0 - abs(lat));
    float plume = mix(0.72, rawPlume, polarFade);
    // Gentle equatorial streamer belt modulation matching solar minimum/maximum plumes
    float eq = 0.64 + 0.36 * (1.0 - abs(lat));
    vec3 col = mix(uOuterColor, uInnerColor, smoothstep(0.14, 0.88, ndv));
    float a = uOpacity * fresnel * plume * eq * (0.90 + 0.10 * sin(uTime * 1.65 + az * 3.0));
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
  }
`;

const chromoFragmentShader = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormalView;
  varying vec3 vToViewer;
  varying vec3 vLocalDir;
  void main() {
    float mu = clamp(dot(normalize(vNormalView), normalize(vToViewer)), 0.0, 1.0);
    float rim = pow(1.0 - mu, 2.8) * smoothstep(0.0, 0.16, mu);
    float az = atan(vLocalDir.z, vLocalDir.x);
    float flare = 0.62 + 0.38 * sin(az * 9.0 + uTime * 1.55 + vLocalDir.y * 7.5) * (0.52 + 0.48 * sin(uTime * 0.95 - az * 5.0));
    vec3 col = mix(vec3(1.0, 0.30, 0.06), vec3(1.0, 0.82, 0.38), flare);
    gl_FragColor = vec4(col, rim * flare * 0.78);
    #include <colorspace_fragment>
  }
`;

export interface SolarCorona {
  group: THREE.Group;
  update: (timeSeconds: number) => void;
}

/** Animated display-only Fresnel corona & chromosphere prominence rim for Sun inspect view. */
export function buildSolarCorona(): SolarCorona {
  const group = new THREE.Group();
  group.name = 'solar-corona-dynamic';
  const timeUniform = { value: 0 };

  const chromoMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    vertexShader: coronaVertexShader,
    fragmentShader: chromoFragmentShader,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
  });
  const chromo = new THREE.Mesh(new THREE.SphereGeometry(1.055, 72, 42), chromoMat);
  chromo.name = 'solar-chromosphere-rim';
  chromo.renderOrder = 4;

  const coronaMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: timeUniform,
      uOpacity: { value: 0.72 },
      uFalloff: { value: 2.7 },
      uInnerColor: { value: new THREE.Color(0xffd27a) },
      uOuterColor: { value: new THREE.Color(0xff5a18) },
    },
    vertexShader: coronaVertexShader,
    fragmentShader: coronaFragmentShader,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
  });
  const outer = new THREE.Mesh(new THREE.SphereGeometry(1.56, 72, 42), coronaMat);
  outer.name = 'solar-corona-outer';
  outer.renderOrder = 1;

  const veilMat = coronaMat.clone();
  veilMat.uniforms = {
    uTime: timeUniform,
    uOpacity: { value: 0.34 },
    uFalloff: { value: 3.1 },
    uInnerColor: { value: new THREE.Color(0xffe4a8) },
    uOuterColor: { value: new THREE.Color(0xff7a2e) },
  };
  const veil = new THREE.Mesh(new THREE.SphereGeometry(2.02, 56, 32), veilMat);
  veil.name = 'solar-corona-veil';
  veil.renderOrder = 0;

  group.add(veil, outer, chromo);
  return {
    group,
    update(t: number) {
      timeUniform.value = t;
      outer.rotation.y = t * 0.045;
      veil.rotation.y = -t * 0.025;
    },
  };
}
