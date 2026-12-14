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
