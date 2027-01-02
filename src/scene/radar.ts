import * as THREE from 'three';
import type { Lang } from '../i18n';

// https://www.rainviewer.com/api/weather-maps-api.html — one observed z1
// composite. The Unix time dates the frame, not every individual scan.
const HOST = 'https://tilecache.rainviewer.com';
export const STALE = 20 * 60_000;
type Frame = { time: number; path: string };

type RadarCopy = {
  globe: string;
  unsupported: string;
  failed: string;
  loading: string;
  frame: string;
  stale: string;
  key: string;
  credit: string;
  refresh: string;
  retry: string;
};

const RADAR_COPY: Record<Lang, RadarCopy> = {
  en: {
    globe: 'Switch to Globe for radar',
    unsupported: 'Radar requires WebGL',
    failed: 'Radar or coverage unavailable',
    loading: 'Loading radar…',
    frame: 'Radar frame ',
    stale: ' · Stale',
    key: 'Color shows echoes. Stripes mark areas outside typical coverage. Elsewhere no echo reported. No forecast or safety use.',
    credit: 'Weather data by RainViewer',
    refresh: 'Refresh',
    retry: 'Retry',
  },
  zh: {
    globe: '请切回三维地球查看雷达',
    unsupported: '雷达需要 WebGL',
    failed: '雷达或覆盖图不可用',
    loading: '正在加载雷达…',
    frame: '雷达合成帧 ',
    stale: ' · 已过时',
    key: '彩色为降水回波，斜纹为常规覆盖外，其余未报回波。仅供学习，非预报或安全指引。',
    credit: '天气数据来自 RainViewer',
    refresh: '刷新',
    retry: '重试',
  },
  ja: {
    globe: 'レーダーを見るには地球儀に戻ってください',
    unsupported: 'レーダーには WebGL が必要です',
    failed: 'レーダーまたはカバレッジを取得できません',
    loading: 'レーダーを読み込み中…',
    frame: 'レーダー合成フレーム ',
    stale: ' · 古いデータ',
    key: '色は降水エコー、斜線は通常カバレッジ外、その他はエコー未報告です。学習用であり予報や安全目的ではありません。',
    credit: '気象データ: RainViewer',
    refresh: '更新',
    retry: '再試行',
  },
  ko: {
    globe: '레이더를 보려면 지구본으로 돌아가세요',
    unsupported: '레이더는 WebGL이 필요합니다',
    failed: '레이더 또는 커버리지를 사용할 수 없습니다',
    loading: '레이더 불러오는 중…',
    frame: '레이더 합성 프레임 ',
    stale: ' · 오래됨',
    key: '색상은 강수 에코, 빗금은 일반 커버리지 외 구역이며 나머지는 에코 없음으로 보고됩니다. 학습용이며 예보나 안전 용도가 아닙니다.',
    credit: '기상 데이터: RainViewer',
    refresh: '새로고침',
    retry: '재시도',
  },
  ru: {
    globe: 'Переключитесь на глобус для радара',
    unsupported: 'Для радара нужен WebGL',
    failed: 'Радар или покрытие недоступны',
    loading: 'Загрузка радара…',
    frame: 'Кадр радара ',
    stale: ' · Устарело',
    key: 'Цвет — отражения осадков, штриховка — вне обычного покрытия, остальное — без эха. Только для ознакомления, не прогноз и не для безопасности.',
    credit: 'Данные погоды: RainViewer',
    refresh: 'Обновить',
    retry: 'Повторить',
  },
  es: {
    globe: 'Vuelve al globo para ver el radar',
    unsupported: 'El radar requiere WebGL',
    failed: 'Radar o cobertura no disponibles',
    loading: 'Cargando radar…',
    frame: 'Imagen de radar ',
    stale: ' · Desactualizado',
    key: 'El color muestra ecos. Las rayas marcan zonas fuera de la cobertura habitual. En el resto no se reporta eco. Sin uso de pronóstico ni seguridad.',
    credit: 'Datos meteorológicos de RainViewer',
    refresh: 'Actualizar',
    retry: 'Reintentar',
  },
  pt: {
    globe: 'Volte ao globo para ver o radar',
    unsupported: 'O radar requer WebGL',
    failed: 'Radar ou cobertura indisponíveis',
    loading: 'Carregando radar…',
    frame: 'Quadro de radar ',
    stale: ' · Desatualizado',
    key: 'A cor mostra ecos. As listras indicam áreas fora da cobertura habitual. No restante não há eco reportado. Sem uso de previsão ou segurança.',
    credit: 'Dados meteorológicos por RainViewer',
    refresh: 'Atualizar',
    retry: 'Tentar novamente',
  },
  fr: {
    globe: 'Revenez au globe pour le radar',
    unsupported: 'Le radar nécessite WebGL',
    failed: 'Radar ou couverture indisponibles',
    loading: 'Chargement du radar…',
    frame: 'Image radar ',
    stale: ' · Obsolète',
    key: 'La couleur montre les échos. Les rayures indiquent les zones hors couverture habituelle. Ailleurs, aucun écho signalé. Aucun usage prévision ou sécurité.',
    credit: 'Données météo par RainViewer',
    refresh: 'Actualiser',
    retry: 'Réessayer',
  },
};

export function formatRadarCopy(
  state: { mode: string; time: number; stale: boolean; utc: string },
  lang: Lang,
) {
  const copy = RADAR_COPY[lang] ?? RADAR_COPY.en;
  const status = state.mode === 'globe' ? copy.globe
    : state.mode === 'unsupported' ? copy.unsupported
    : state.mode === 'failed' ? copy.failed
    : !state.time ? copy.loading
    : `${copy.frame}${state.utc}${state.stale ? copy.stale : ''}`;
  return {
    status,
    key: state.time ? copy.key : '',
    credit: copy.credit,
    retry: state.stale ? copy.refresh : copy.retry,
  };
}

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
