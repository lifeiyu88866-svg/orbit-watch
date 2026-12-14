import * as THREE from 'three';

interface Limb {
  color: number;
  radius: number;
  alpha: number;
  falloff: number;
}

// Chosen for legibility at close-up scale; radii and opacities aren't atmospheric measurements.
const LIMBS: ReadonlyMap<string, Limb> = new Map([
  ['sun', { color: 0xffa348, radius: 1.105, alpha: 0.54, falloff: 5 }],
  ['venus', { color: 0xffdba1, radius: 1.029, alpha: 0.37, falloff: 5 }],
  ['earth', { color: 0x519fff, radius: 1.041, alpha: 0.64, falloff: 6 }],
  ['mars', { color: 0xe4a88a, radius: 1.013, alpha: 0.24, falloff: 7 }],
  ['jupiter', { color: 0xe6bb9e, radius: 1.011, alpha: 0.19, falloff: 6 }],
  ['saturn', { color: 0xeedcaa, radius: 1.009, alpha: 0.17, falloff: 7 }],
  ['uranus', { color: 0x92e4df, radius: 1.017, alpha: 0.29, falloff: 6 }],
  ['neptune', { color: 0x80afd9, radius: 1.018, alpha: 0.31, falloff: 6 }],
]);

const vertexShader = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vToViewer;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalMatrix * normal;
    vToViewer = -view.xyz;
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 limbColor;
  uniform float opacity;
  uniform float falloff;
  varying vec3 vNormalView;
  varying vec3 vToViewer;
  void main() {
    float mu = clamp(dot(normalize(vNormalView), normalize(vToViewer)), 0.0, 1.0);
    // Longer optical paths near the limb, with a feathered top of the shell.
    float alpha = opacity * pow(1.0 - mu, falloff) * smoothstep(0.0, 0.18, mu);
    gl_FragColor = vec4(limbColor, alpha);
    #include <colorspace_fragment>
  }
`;

/** Display-only limb for a radius-1 world. Match the body's polar ratio on group.scale.y. */
export function buildSolarLimb(bodyId: string): THREE.Group {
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
      },
      vertexShader, fragmentShader,
      transparent: true, depthTest: true, depthWrite: false, toneMapped: false,
      blending: bodyId === 'sun' ? THREE.AdditiveBlending : THREE.NormalBlending,
    }),
  );
  shell.name = 'solar-limb-shell';
  group.add(shell);
  return group;
}
