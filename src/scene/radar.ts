import * as THREE from 'three';

// https://www.rainviewer.com/api/weather-maps-api.html — one observed z1
// composite. The Unix time dates the frame, not every individual scan.
const HOST = 'https://tilecache.rainviewer.com';
export const STALE = 20 * 60_000;
type Frame = { time: number; path: string };

export function latestFrame(data: { host?: string; radar?: { past?: Frame[] } }, now: number) {
  const past = data?.radar?.past;
  if (data?.host !== HOST || !Array.isArray(past)) throw Error('Radar unavailable');
  const frame = past.filter(f => Number.isSafeInteger(f?.time) && f.time > 0 && f.time * 1000 <= now + 300_000
    && /^\/v2\/radar\/[\w-]+$/.test(f.path)).sort((a, b) => b.time - a.time)[0];
  if (!frame) throw Error('No observed radar frame');
  return { path: frame.path, time: frame.time * 1000 };
}

// Keep only the last complete set of compressed PNGs for quick reopens.
let recent: { time: number; until: number; tiles: Blob[] } | undefined;

export async function loadRadar(signal: AbortSignal) {
  const get = async (url: string) => {
    const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!response.ok) throw Error('Radar HTTP ' + response.status);
    return response;
  };
  const cache = recent && Date.now() < recent.until ? recent : null;
  const frame = cache ? null : latestFrame(await (await get('https://api.rainviewer.com/public/weather-maps.json')).json(), Date.now());
  const time = cache ? cache.time : frame!.time;
  const tiles: Blob[] = [];
  const buffers = [0, 1].map(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1024;
    return canvas.getContext('2d')!;
  });
  // At most two requests in flight. Never publish an incomplete mask or mosaic.
  for (let i = 0; i < 4; i++) {
    signal.throwIfAborted();
    const x = i % 2, y = Math.floor(i / 2);
    const key = '/512/1/' + x + '/' + y;
    await Promise.all(buffers.map(async (ctx, layer) => {
      const index = 2 * i + layer;
      const blob = cache?.tiles[index] ?? await (await get(HOST + (layer
        ? '/v2/coverage/0' + key + '/0/0_0.png' : frame!.path + key + '/2/1_1.png'))).blob();
      if (blob.type !== 'image/png' || blob.size > 1200000) throw Error('Invalid radar tile');
      const bitmap = await createImageBitmap(blob);
      try {
        signal.throwIfAborted();
        if (bitmap.width !== 512 || bitmap.height !== 512) throw Error('Invalid radar size');
        ctx.drawImage(bitmap, x * 512, y * 512);
        tiles[index] = blob;
      } finally { bitmap.close(); }
    }));
  }
  signal.throwIfAborted();
  if (!cache) recent = { time, tiles, until: Math.min(time + STALE, Date.now() + 300_000) };
  const [echo, mask] = buffers.map(ctx => {
    const t = new THREE.CanvasTexture(ctx.canvas);
    t.generateMipmaps = false;
    t.minFilter = t.magFilter = THREE.NearestFilter;
    return t;
  });
  // SphereGeometry u=0.5 is +X, u=0.75 is -Z (90 E). CanvasTexture
  // flips rows on upload, so north is at v=1. Keep the poles masked.
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1.003, 144, 96), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { echo: { value: echo }, coverage: { value: mask } },
    vertexShader: `varying vec2 sphere;
      void main(){ sphere=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec2 sphere;
      uniform sampler2D echo, coverage;
      void main(){
        float y=0.5+log(tan(1.570796327*clamp(sphere.y,0.001,0.999)))/6.283185307;
        vec2 p=vec2(fract(sphere.x),y);
        if (y<0.0 || y>1.0 || texture2D(coverage,p).a>0.0) {
          float stripe=step(7.0,mod(gl_FragCoord.x+gl_FragCoord.y,9.0));
          gl_FragColor=vec4(vec3(0.08+0.57*stripe),0.38);
        } else {
          gl_FragColor=texture2D(echo,p);
        }
      }`,
  }));
  mesh.renderOrder = 1;
  return { time, mesh, dispose() {
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh.material.dispose();
    echo.dispose();
    mask.dispose();
  } };
}

export type Radar = Awaited<ReturnType<typeof loadRadar>>;
