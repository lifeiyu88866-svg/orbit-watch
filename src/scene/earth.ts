import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import type { GeoPoint } from '../types';
import { EARTH_RADIUS_KM, adaptivePixelRatio, footprintRing, isVisibleFromCamera, latLonAltToScene } from '../orbit/geo';
import { shellColor } from '../orbit/shells';

export interface Marker {
  id: number;
  lat: number;
  lon: number;
  altKm: number;
  role: 'iss' | 'selected' | 'sat';
  selected: boolean;
}

export interface TrackSet {
  ellipse: GeoPoint[];
  ground: GeoPoint[][];
  footprintLat: number;
  footprintLon: number;
  footprintAltKm: number;
}

const EARTH_VS = `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const EARTH_FS = `
  uniform sampler2D dayMap;
  uniform sampler2D nightMap;
  uniform vec3 sunDirection;
  uniform vec3 cameraPos;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vWorld;
  void main() {
    vec3 normal = normalize(vNormalW);
    float light = dot(normal, normalize(sunDirection));
    float dayMix = smoothstep(-0.12, 0.28, light);
    vec3 dayCol = texture2D(dayMap, vUv).rgb;
    vec3 nightCol = texture2D(nightMap, vUv).rgb;
    nightCol *= vec3(0.55, 0.82, 1.35) * 1.7;
    vec3 color = mix(nightCol, dayCol, dayMix);
    float terminator = exp(-8.0 * abs(light));
    color += vec3(0.05, 0.16, 0.28) * terminator;
    vec3 viewDir = normalize(cameraPos - vWorld);
    float rim = pow(1.0 - max(dot(normal, viewDir), 0.0), 3.2);
    color += vec3(0.10, 0.28, 0.45) * rim * 0.35;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const ATMOS_VS = `
  varying vec3 vNormalW;
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const ATMOS_FS = `
  uniform vec3 cameraPos;
  varying vec3 vNormalW;
  varying vec3 vWorld;
  void main() {
    vec3 normal = normalize(vNormalW);
    vec3 viewDir = normalize(cameraPos - vWorld);
    float fresnel = pow(1.0 - abs(dot(normal, viewDir)), 2.6);
    gl_FragColor = vec4(0.25, 0.62, 1.0, fresnel * 0.9);
  }
`;

const POINT_VS = `
  attribute float aSize;
  attribute vec3 aColor;
  varying vec3 vColor;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * (72.0 / max(-mv.z, 0.55)), 2.0, 10.0);
  }
`;

const POINT_FS = `
  varying vec3 vColor;
  void main() {
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = length(d);
    if (r > 0.5) discard;
    float alpha = smoothstep(0.5, 0.22, r);
    gl_FragColor = vec4(vColor, alpha);
  }
`;

function vec3(lat: number, lon: number, altKm: number, hug = false): THREE.Vector3 {
  const v = latLonAltToScene(lat, lon, hug ? 0 : altKm, hug ? 1.004 : 1);
  return new THREE.Vector3(v.x, v.y, v.z);
}

function makeLine(points: GeoPoint[], color: number, hug: boolean, opacity: number, dashed: boolean): THREE.Line {
  const positions = new Float32Array(points.length * 3);
  points.forEach((point, index) => {
    const v = vec3(point.lat, point.lon, point.altKm, hug);
    positions[index * 3] = v.x;
    positions[index * 3 + 1] = v.y;
    positions[index * 3 + 2] = v.z;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = dashed
    ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: 0.018, gapSize: 0.012 })
    : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  const line = new THREE.Line(geometry, material);
  if (dashed) line.computeLineDistances();
  return line;
}

function disposeLine(line: THREE.Line | null): void {
  if (!line) return;
  line.geometry.dispose();
  const material = line.material;
  if (Array.isArray(material)) material.forEach((item) => item.dispose());
  else material.dispose();
}

export class EarthView {
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly labels: CSS2DRenderer;
  private readonly canvas: HTMLCanvasElement;
  private readonly stage: HTMLElement;
  private readonly sunDir = new THREE.Vector3(1, 0.2, 0.4);
  private readonly earthMat: THREE.ShaderMaterial;
  private readonly atmosMat: THREE.ShaderMaterial;
  private readonly satGeom = new THREE.BufferGeometry();
  private readonly sats: THREE.Points;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly ground = new THREE.Group();
  private readonly observer = new THREE.Group();
  private readonly issEl = document.createElement('div');
  private readonly selEl = document.createElement('div');
  private readonly cityEl = document.createElement('div');
  private readonly issLabel: CSS2DObject;
  private readonly selLabel: CSS2DObject;
  private readonly cityLabel: CSS2DObject;
  private ellipse: THREE.Line | null = null;
  private footprint: THREE.Line | null = null;
  private historyLine: THREE.Line | null = null;
  private projectionLines: THREE.Line[] = [];
  private nadirPoint: THREE.Points | null = null;
  private readonly compareTracks = new THREE.Group();
  private shellPoints: THREE.Points;
  private shellCount = -1;
  private stationPoints: THREE.Points | null = null;
  private stationIds: number[] = [];
  private maxPixelRatio = 1;
  private pixelRatio = 1;
  private frameEmaMs = 16;
  private lastRenderAt = 0;
  private framesSinceRatioChange = 0;
  private ids: number[] = [];
  private roles: string[] = [];
  private selectedFlags: boolean[] = [];
  private resizeObserver: ResizeObserver;

  constructor(canvas: HTMLCanvasElement, labelRoot: HTMLElement) {
    this.canvas = canvas;
    this.stage = canvas.parentElement ?? labelRoot;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!this.renderer.getContext()) throw new Error('WebGL unavailable');
    this.renderer.setClearColor(0x02040a, 1);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
    this.pixelRatio = this.maxPixelRatio;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.02, 80);
    this.camera.position.set(2.15, 1.05, 2.35);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 1.2;
    this.controls.maxDistance = 8;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.7;
    this.controls.target.set(0, 0, 0);
    this.labels = new CSS2DRenderer();
    this.labels.domElement.style.position = 'absolute';
    this.labels.domElement.style.inset = '0';
    this.labels.domElement.style.pointerEvents = 'none';
    labelRoot.appendChild(this.labels.domElement);

    this.earthMat = new THREE.ShaderMaterial({
      uniforms: {
        dayMap: { value: this.placeholder(0x0c4d86) },
        nightMap: { value: this.placeholder(0x07111c) },
        sunDirection: { value: this.sunDir.clone() },
        cameraPos: { value: this.camera.position.clone() },
      },
      vertexShader: EARTH_VS,
      fragmentShader: EARTH_FS,
    });
    const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), this.earthMat);
    this.scene.add(earth);
    this.loadTextures();

    this.atmosMat = new THREE.ShaderMaterial({
      uniforms: { cameraPos: { value: this.camera.position.clone() } },
      vertexShader: ATMOS_VS,
      fragmentShader: ATMOS_FS,
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(1.045, 64, 48), this.atmosMat));
    this.scene.add(this.buildGraticule());
    this.scene.add(this.buildStars());

    const pointMat = new THREE.ShaderMaterial({
      uniforms: {},
      vertexShader: POINT_VS,
      fragmentShader: POINT_FS,
      transparent: true,
      depthWrite: false,
    });
    this.satGeom.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    this.satGeom.setAttribute('aSize', new THREE.Float32BufferAttribute([], 1));
    this.satGeom.setAttribute('aColor', new THREE.Float32BufferAttribute([], 3));
    this.sats = new THREE.Points(this.satGeom, pointMat);
    this.scene.add(this.sats);
    const shellGeom = new THREE.BufferGeometry();
    shellGeom.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    shellGeom.setAttribute('aColor', new THREE.Float32BufferAttribute([], 3));
    shellGeom.setAttribute('aSize', new THREE.Float32BufferAttribute([], 1));
    this.shellPoints = new THREE.Points(shellGeom, pointMat.clone());
    this.shellPoints.visible = false;
    this.scene.add(this.shellPoints);
    this.scene.add(this.ground);
    this.scene.add(this.compareTracks);
    this.scene.add(this.observer);
    this.raycaster.params.Points.threshold = 0.05;

    this.issEl.className = 'tag iss-tag';
    this.selEl.className = 'tag sat-tag';
    this.cityEl.className = 'tag city-tag';
    this.issLabel = new CSS2DObject(this.issEl);
    this.selLabel = new CSS2DObject(this.selEl);
    this.cityLabel = new CSS2DObject(this.cityEl);
    this.issLabel.center.set(0, 1.05);
    this.selLabel.center.set(0, 1.05);
    this.cityLabel.center.set(0.5, 1.2);
    this.scene.add(this.issLabel, this.selLabel, this.cityLabel);
    this.issEl.style.display = 'none';
    this.selEl.style.display = 'none';
    this.cityEl.style.display = 'none';

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.stage);
    this.resize();
  }

  private placeholder(color: number): THREE.Texture {
    const data = new Uint8Array([
      (color >> 16) & 255,
      (color >> 8) & 255,
      color & 255,
      255,
    ]);
    const texture = new THREE.DataTexture(data, 1, 1);
    texture.needsUpdate = true;
    texture.colorSpace = THREE.NoColorSpace;
    return texture;
  }

  private loadTextures(): void {
    const loader = new THREE.TextureLoader();
    const apply = (url: string, uniform: string, fallbackUrl: string) => {
      loader.load(
        url,
        (texture) => {
          texture.colorSpace = THREE.NoColorSpace;
          texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
          texture.needsUpdate = true;
          this.earthMat.uniforms[uniform].value = texture;
        },
        undefined,
        () => {
          // Repository checkouts may not carry the binary textures; use the
          // same NASA imagery from a public CDN instead of a blank globe.
          loader.load(fallbackUrl, (texture) => {
            texture.colorSpace = THREE.NoColorSpace;
            texture.needsUpdate = true;
            this.earthMat.uniforms[uniform].value = texture;
          });
        },
      );
    };
    apply(
      '/textures/earth-day.jpg',
      'dayMap',
      'https://unpkg.com/three-globe@2.41.12/example/img/earth-blue-marble.jpg',
    );
    apply(
      '/textures/earth-night.jpg',
      'nightMap',
      'https://unpkg.com/three-globe@2.41.12/example/img/earth-night.jpg',
    );
  }

  private buildGraticule(): THREE.LineSegments {
    const positions: number[] = [];
    const push = (lat: number, lon: number, lat2: number, lon2: number) => {
      const a = vec3(lat, lon, 0, true);
      const b = vec3(lat2, lon2, 0, true);
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
    };
    for (let lat = -60; lat <= 60; lat += 30) {
      for (let lon = -180; lon < 180; lon += 6) push(lat, lon, lat, lon + 6);
    }
    for (let lon = -180; lon < 180; lon += 30) {
      for (let lat = -90; lat < 90; lat += 6) push(lat, lon, Math.min(90, lat + 6), lon);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    return new THREE.LineSegments(
      geometry,
      new THREE.LineBasicMaterial({ color: 0x6adfff, transparent: true, opacity: 0.16 }),
    );
  }

  private buildStars(): THREE.Points {
    const rand = mulberry32(25544);
    const count = 1600;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      const radius = 46;
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.cos(phi);
      positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
      const tint = 0.75 + rand() * 0.25;
      colors[i * 3] = tint * 0.8;
      colors[i * 3 + 1] = tint * 0.9;
      colors[i * 3 + 2] = tint;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ size: 0.08, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false }),
    );
  }

  setSun(direction: { x: number; y: number; z: number }): void {
    this.sunDir.set(direction.x, direction.y, direction.z).normalize();
    this.earthMat.uniforms.sunDirection.value.copy(this.sunDir);
  }

  setAutoRotate(on: boolean): void {
    this.controls.autoRotate = on;
    this.controls.autoRotateSpeed = 0.4;
  }

  syncMarkers(markers: Marker[]): void {
    const same =
      markers.length === this.ids.length &&
      markers.every((marker, index) => marker.id === this.ids[index] && marker.role === this.roles[index] && marker.selected === this.selectedFlags[index]);
    if (!same) this.rebuildMarkers(markers);
    const position = this.satGeom.getAttribute('position') as THREE.BufferAttribute;
    const array = position.array as Float32Array;
    for (let i = 0; i < markers.length; i += 1) {
      // Inline latLonAltToScene: this runs for every marker every frame.
      const marker = markers[i];
      const radius = (EARTH_RADIUS_KM + marker.altKm) / EARTH_RADIUS_KM;
      const lat = (marker.lat * Math.PI) / 180;
      const lon = (marker.lon * Math.PI) / 180;
      const cosLat = Math.cos(lat);
      array[i * 3] = cosLat * Math.cos(lon) * radius;
      array[i * 3 + 1] = Math.sin(lat) * radius;
      array[i * 3 + 2] = -cosLat * Math.sin(lon) * radius;
    }
    position.needsUpdate = true;
  }

  private rebuildMarkers(markers: Marker[]): void {
    this.ids = markers.map((marker) => marker.id);
    this.roles = markers.map((marker) => marker.role);
    this.selectedFlags = markers.map((marker) => marker.selected);
    const positions = new Float32Array(markers.length * 3);
    const colors = new Float32Array(markers.length * 3);
    const sizes = new Float32Array(markers.length);
    markers.forEach((marker, index) => {
      const iss = marker.role === 'iss';
      const size = iss && marker.selected ? 0.48 : iss ? 0.36 : marker.selected ? 0.26 : 0.14;
      sizes[index] = size;
      const color = iss ? new THREE.Color('#ffc14a') : marker.selected ? new THREE.Color('#ffffff') : new THREE.Color('#7eebff');
      colors[index * 3] = color.r;
      colors[index * 3 + 1] = color.g;
      colors[index * 3 + 2] = color.b;
    });
    this.satGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.satGeom.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    this.satGeom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  }

  setLabel(which: 'iss' | 'selected', text: string | null, lat?: number, lon?: number, altKm?: number): void {
    const el = which === 'iss' ? this.issEl : this.selEl;
    const label = which === 'iss' ? this.issLabel : this.selLabel;
    if (!text || lat == null || lon == null || altKm == null) {
      if (el.style.display !== 'none') el.style.display = 'none';
      return;
    }
    if (el.style.display !== 'block') el.style.display = 'block';
    if (el.textContent !== text) el.textContent = text;
    const v = vec3(lat, lon, altKm);
    label.position.set(v.x, v.y, v.z);
  }

  setTracks(tracks: TrackSet | null): void {
    if (this.ellipse) {
      this.scene.remove(this.ellipse);
      disposeLine(this.ellipse);
      this.ellipse = null;
    }
    this.clearGroup(this.ground);
    if (this.footprint) {
      this.scene.remove(this.footprint);
      disposeLine(this.footprint);
      this.footprint = null;
    }
    if (!tracks) return;
    if (tracks.ellipse.length > 2) {
      this.ellipse = makeLine(tracks.ellipse, 0x7af4ff, false, 0.95, false);
      this.scene.add(this.ellipse);
    }
    for (const segment of tracks.ground) {
      if (segment.length < 2) continue;
      this.ground.add(makeLine(segment, 0x4d8cff, true, 0.8, false));
    }
    const ring = footprintRing(tracks.footprintLat, tracks.footprintLon, tracks.footprintAltKm);
    if (ring.length > 2) {
      this.footprint = makeLine(ring, 0xb8fbff, true, 0.75, true);
      this.scene.add(this.footprint);
    }
  }

  setObserver(place: { lat: number; lon: number; label: string } | null, radiusKm: number | null): void {
    this.clearGroup(this.observer);
    if (!place) {
      this.cityEl.style.display = 'none';
      return;
    }
    const bottom = vec3(place.lat, place.lon, 0, true);
    const top = vec3(place.lat, place.lon, 220);
    const geometry = new THREE.BufferGeometry().setFromPoints([bottom, top]);
    this.observer.add(new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0xffd36a })));
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.012, 0.024, 40),
      new THREE.MeshBasicMaterial({ color: 0xffd36a, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }),
    );
    const normal = bottom.clone().normalize();
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    ring.position.copy(normal).multiplyScalar(1.006);
    this.observer.add(ring);
    if (radiusKm && radiusKm > 0) {
      const pts = groundCirclePoints(place.lat, place.lon, radiusKm);
      this.observer.add(makeLine(pts, 0xffd36a, true, 0.85, false));
    }
    this.cityEl.style.display = 'block';
    this.cityEl.textContent = place.label;
    this.cityLabel.position.copy(top);
  }

  setShellPositions(xyz: Float32Array, incl: Float32Array): void {
    const count = Math.min(incl.length, Math.floor(xyz.length / 3));
    const geometry = this.shellPoints.geometry;
    if (count !== this.shellCount) {
      this.shellCount = count;
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      for (let i = 0; i < count; i += 1) {
        const tint = shellColor(incl[i] ?? 0);
        colors[i * 3] = tint[0];
        colors[i * 3 + 1] = tint[1];
        colors[i * 3 + 2] = tint[2];
        sizes[i] = 0.08;
      }
      geometry.setAttribute('position', new THREE.BufferAttribute(xyz.slice(0, count * 3), 3));
      geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
      geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
    } else if (count > 0) {
      const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
      (positions.array as Float32Array).set(xyz.subarray(0, count * 3));
      positions.needsUpdate = true;
    }
    this.shellPoints.visible = count > 0;
    this.shellPoints.frustumCulled = false;
  }

  syncShell(lat: Float32Array, lon: Float32Array, alt: Float32Array, ready: Uint8Array, incl: Float32Array): void {
    let count = 0;
    for (let i = 0; i < ready.length; i += 1) if (ready[i]) count += 1;
    const geometry = this.shellPoints.geometry;
    if (count !== this.shellCount) {
      this.shellCount = count;
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      let write = 0;
      for (let i = 0; i < ready.length; i += 1) {
        if (!ready[i]) continue;
        const tint = shellColor(incl[i] ?? 0);
        colors[write * 3] = tint[0];
        colors[write * 3 + 1] = tint[1];
        colors[write * 3 + 2] = tint[2];
        sizes[write] = 0.08;
        const v = latLonAltToScene(lat[i], lon[i], alt[i]);
        positions[write * 3] = v.x;
        positions[write * 3 + 1] = v.y;
        positions[write * 3 + 2] = v.z;
        write += 1;
      }
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
      geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    } else if (count > 0) {
      const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
      const array = positions.array as Float32Array;
      let write = 0;
      for (let i = 0; i < ready.length; i += 1) {
        if (!ready[i]) continue;
        const v = latLonAltToScene(lat[i], lon[i], alt[i]);
        array[write * 3] = v.x;
        array[write * 3 + 1] = v.y;
        array[write * 3 + 2] = v.z;
        write += 1;
      }
      positions.needsUpdate = true;
    }
    this.shellPoints.visible = count > 0;
  }

  setStations(stations: { id: number; lat: number; lon: number; online: boolean }[] | null): void {
    if (this.stationPoints) {
      this.scene.remove(this.stationPoints);
      this.stationPoints.geometry.dispose();
      const material = this.stationPoints.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else material.dispose();
      this.stationPoints = null;
    }
    this.stationIds = [];
    if (!stations?.length) return;
    this.stationIds = stations.map((station) => station.id);
    const positions = new Float32Array(stations.length * 3);
    const colors = new Float32Array(stations.length * 3);
    stations.forEach((station, index) => {
      const v = latLonAltToScene(station.lat, station.lon, 0, 1.008);
      positions[index * 3] = v.x;
      positions[index * 3 + 1] = v.y;
      positions[index * 3 + 2] = v.z;
      const color = station.online ? [0.78, 1, 0.42] : [0.35, 0.48, 0.32];
      colors[index * 3] = color[0];
      colors[index * 3 + 1] = color[1];
      colors[index * 3 + 2] = color[2];
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.2);
    this.stationPoints = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ size: 0.018, vertexColors: true, depthWrite: false }),
    );
    this.stationPoints.frustumCulled = false;
    this.scene.add(this.stationPoints);
  }

  pickStation(clientX: number, clientY: number): number | null {
    if (!this.stationPoints) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const previous = this.raycaster.params.Points.threshold;
    this.raycaster.params.Points.threshold = 0.03;
    const hits = this.raycaster.intersectObject(this.stationPoints);
    this.raycaster.params.Points.threshold = previous;
    const positions = this.stationPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (const hit of hits) {
      if (hit.index == null) continue;
      const point = { x: positions.getX(hit.index), y: positions.getY(hit.index), z: positions.getZ(hit.index) };
      if (!isVisibleFromCamera(point, this.camera.position)) continue;
      return this.stationIds[hit.index] ?? null;
    }
    return null;
  }

  setGroundProjection(segments: GeoPoint[][], nadir: GeoPoint | null): void {
    for (const line of this.projectionLines) {
      this.scene.remove(line);
      disposeLine(line);
    }
    this.projectionLines = [];
    if (this.nadirPoint) {
      this.scene.remove(this.nadirPoint);
      this.nadirPoint.geometry.dispose();
      const material = this.nadirPoint.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else material.dispose();
      this.nadirPoint = null;
    }
    for (const segment of segments) {
      if (segment.length < 2) continue;
      const line = makeLine(segment, 0xffe08a, true, 0.95, false);
      this.projectionLines.push(line);
      this.scene.add(line);
    }
    if (!nadir) return;
    const position = vec3(nadir.lat, nadir.lon, 0, true);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([position.x, position.y, position.z], 3));
    this.nadirPoint = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ color: 0xffe08a, size: 0.028, depthWrite: false }),
    );
    this.scene.add(this.nadirPoint);
  }

  setCompareTracks(tracks: { color: number; segments: GeoPoint[][] }[]): void {
    this.clearGroup(this.compareTracks);
    for (const track of tracks) {
      for (const segment of track.segments) {
        if (segment.length < 2) continue;
        this.compareTracks.add(makeLine(segment, track.color, true, 0.9, true));
      }
    }
  }

  setHistory(points: GeoPoint[] | null): void {
    if (this.historyLine) {
      this.scene.remove(this.historyLine);
      disposeLine(this.historyLine);
      this.historyLine = null;
    }
    if (!points || points.length < 2) return;
    this.historyLine = makeLine(points, 0xff6eb4, false, 0.9, false);
    this.scene.add(this.historyLine);
  }

  focus(lat: number, lon: number): void {
    const v = vec3(lat, lon, 0);
    const len = Math.hypot(v.x, v.y, v.z) || 1;
    this.camera.position.set((v.x / len) * 2.4, (v.y / len) * 2.4, (v.z / len) * 2.4);
    const dirY = this.camera.position.y / this.camera.position.length();
    if (Math.abs(dirY) > 0.92) this.camera.up.set(0, 0, 1);
    else this.camera.up.set(0, 1, 0);
    this.controls.update();
  }

  pick(clientX: number, clientY: number): number | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObject(this.sats);
    const positions = this.satGeom.getAttribute('position') as THREE.BufferAttribute;
    for (const hit of hits) {
      if (hit.index == null) continue;
      const point = { x: positions.getX(hit.index), y: positions.getY(hit.index), z: positions.getZ(hit.index) };
      if (!isVisibleFromCamera(point, this.camera.position)) continue;
      return this.ids[hit.index] ?? null;
    }
    return null;
  }

  resize(): void {
    const width = this.stage.clientWidth;
    const height = this.stage.clientHeight;
    if (width < 2 || height < 2) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.labels.setSize(width, height);
  }

  render(): void {
    const now = performance.now();
    if (this.lastRenderAt > 0) {
      const frameMs = Math.min(250, now - this.lastRenderAt);
      this.frameEmaMs = this.frameEmaMs * 0.92 + frameMs * 0.08;
      this.framesSinceRatioChange += 1;
      if (this.framesSinceRatioChange >= 90) {
        const next = adaptivePixelRatio(this.pixelRatio, this.frameEmaMs, this.maxPixelRatio);
        if (next !== this.pixelRatio) {
          this.pixelRatio = next;
          this.renderer.setPixelRatio(next);
          this.resize();
          this.framesSinceRatioChange = 0;
        }
      }
    }
    this.lastRenderAt = now;
    this.earthMat.uniforms.cameraPos.value.copy(this.camera.position);
    this.atmosMat.uniforms.cameraPos.value.copy(this.camera.position);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
  }

  private clearGroup(group: THREE.Group): void {
    for (const child of [...group.children]) {
      group.remove(child);
      const mesh = child as THREE.Mesh;
      mesh.geometry?.dispose();
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else material?.dispose();
    }
  }
}

function groundCirclePoints(lat: number, lon: number, radiusKm: number): GeoPoint[] {
  const ang = radiusKm / 6371.0088;
  const latR = (lat * Math.PI) / 180;
  const lonR = (lon * Math.PI) / 180;
  const points: GeoPoint[] = [];
  for (let i = 0; i <= 96; i += 1) {
    const bearing = (i / 96) * Math.PI * 2;
    const lat2 = Math.asin(Math.sin(latR) * Math.cos(ang) + Math.cos(latR) * Math.sin(ang) * Math.cos(bearing));
    const lon2 =
      lonR +
      Math.atan2(
        Math.sin(bearing) * Math.sin(ang) * Math.cos(latR),
        Math.cos(ang) - Math.sin(latR) * Math.sin(lat2),
      );
    let deg = (lon2 * 180) / Math.PI;
    while (deg > 180) deg -= 360;
    while (deg < -180) deg += 360;
    points.push({ lat: (lat2 * 180) / Math.PI, lon: deg, altKm: 0 });
  }
  return points;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
