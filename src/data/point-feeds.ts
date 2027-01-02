import type { Lang } from '../i18n';

const feeds = {
  quakes: { url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson', mb: 2, rows: 5000 },
  flights: { url: 'https://opensky-network.org/api/states/all', mb: 8, rows: 40000 },
  aurora: { url: 'https://services.swpc.noaa.gov/json/ovation_aurora_latest.json', mb: 3, rows: 66000 },
};
export type Feed = keyof typeof feeds;
export type FeedPoint = [lon: number, lat: number, value: number];

const minute = 60000;
function epoch(ms: number, latest: number) {
  // Reject mismatched units, fabricated future snapshots and invalid dates.
  return Number.isSafeInteger(ms) && ms >= Date.UTC(2000, 0) && ms <= latest ? ms : undefined;
}

function utc(value: unknown, latest: number) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(value)) return;
  const ms = epoch(Date.parse(value), latest);
  if (ms && new Date(ms).toISOString().slice(0, 19) === value.slice(0, 19)) return ms;
}

export function parseFeed(key: Feed, text: string, now: number) {
  const data = JSON.parse(text);
  const quake = key === 'quakes', flight = key === 'flights';
  // OpenSky explicitly returns null for no observations. A missing key is invalid.
  if (flight && data?.states === null) data.states = [];
  const rows = quake ? data?.features : flight ? data?.states : data?.coordinates;
  if (!Array.isArray(rows) || rows.length > feeds[key].rows ||
      (quake && data.metadata?.status != null && data.metadata.status !== 200)) throw Error('Invalid feed');

  const points: FeedPoint[] = [];
  for (const row of rows) {
    const a = quake ? row?.geometry?.coordinates : row;
    if (!Array.isArray(a)) throw Error('Invalid row');
    const [x, y] = flight ? [a[5], a[6]] : a;
    if (flight) {
      if (typeof a[8] !== 'boolean') throw Error('Invalid state');
      if (a[8] || x === null || y === null) continue;
    }
    const value = quake ? row.properties?.mag ?? 4.5 : flight ? a[7] ?? 0 : a[2];
    if (![x, y, value].every(Number.isFinite) || Math.abs(y) > 90 ||
        (key === 'aurora' ? x < 0 || x > 360 : Math.abs(x) > 180)) throw Error('Invalid point');
    if (key === 'aurora' && value < 12) continue;
    points.push([x > 180 ? x - 360 : x, y, value]);
  }

  // USGS feed generation (ms), OpenSky state snapshot (s), SWPC input and valid times.
  const latest = now + 5 * minute;
  const time = quake ? epoch(data.metadata?.generated, latest)
    : flight ? epoch(typeof data.time === 'number' ? data.time * 1000 : NaN, latest)
    : utc(data['Observation Time'], latest);
  const valid = key === 'aurora' ? utc(data['Forecast Time'], latest + 90 * minute) : undefined;
  // App age warnings. Never substitute the download time or the simulation clock.
  const staleAt = Math.min(time ? time + (flight ? 2 : quake ? 20 : 30) * minute : Infinity,
    valid ? valid + 10 * minute : Infinity);
  return { points, time, valid, staleAt };
}

export async function loadFeed(key: Feed, signal: AbortSignal) {
  const { url, mb } = feeds[key];
  const response = await fetch(url, { signal, credentials: 'omit', redirect: 'error' });
  if (!response.ok) throw Error('HTTP ' + response.status);
  if (!response.body) throw Error('Missing body');
  // Bound decoded bytes even when Content-Length is compressed or missing.
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0, text = '';
  for (;;) {
    const { done, value } = await reader.read();
    signal.throwIfAborted();
    if (done) return parseFeed(key, text + decoder.decode(), Date.now());
    size += value.byteLength;
    if (size > mb * 1024 * 1024) throw Error('Feed too large');
    text += decoder.decode(value, { stream: true });
  }
}

interface FeedCopy {
  quakes: string;
  flights: string;
  aurora: string;
  unsupported: string;
  globe: string;
  unavailable: string;
  loading: string;
  unknownTime: string;
  plotted: string;
  empty: string;
  stale: string;
  generated: string;
  snapshot: string;
  older: string;
  observed: string;
  valid: string;
}

const FEED_COPY: Record<Lang, FeedCopy> = {
  en: {
    quakes: 'USGS · 7 days M4.5+',
    flights: 'OpenSky · Airborne',
    aurora: 'NOAA SWPC · OVATION forecast ≥12',
    unsupported: 'Requires WebGL',
    globe: 'Switch to Globe',
    unavailable: 'Unavailable · Toggle off and on to retry',
    loading: 'Loading…',
    unknownTime: 'time unknown',
    plotted: '{count} plotted',
    empty: 'No matching points',
    stale: ' · Stale',
    generated: ' · Feed generated ',
    snapshot: ' · Snapshot ',
    older: ' (positions may be older)',
    observed: ' · Input observed ',
    valid: ' · Forecast valid ',
  },
  zh: {
    quakes: 'USGS 近7天 M4.5+',
    flights: 'OpenSky 空中航班',
    aurora: 'NOAA SWPC · OVATION 预报 ≥12',
    unsupported: '需要 WebGL',
    globe: '请切回三维地球',
    unavailable: '不可用，关闭再开启可重试',
    loading: '加载中…',
    unknownTime: '时间未知',
    plotted: '已绘制 {count} 点',
    empty: '本层无可绘制点',
    stale: ' · 已过时',
    generated: ' · 数据生成 ',
    snapshot: ' · 快照 ',
    older: '（位置可能更早）',
    observed: ' · 输入观测 ',
    valid: ' · 预报有效 ',
  },
  ja: {
    quakes: 'USGS 過去7日間 M4.5+',
    flights: 'OpenSky 運航中の航空機',
    aurora: 'NOAA SWPC · OVATION 予報 ≥12',
    unsupported: 'WebGL が必要です',
    globe: '地球儀に切り替えてください',
    unavailable: '利用不可 · オフにして再度オンにすると再試行',
    loading: '読み込み中…',
    unknownTime: '時刻不明',
    plotted: '{count} 点描画',
    empty: '該当する点はありません',
    stale: ' · 古いデータ',
    generated: ' · データ生成 ',
    snapshot: ' · スナップショット ',
    older: '（位置は古い場合があります）',
    observed: ' · 入力観測 ',
    valid: ' · 予報有効 ',
  },
  ko: {
    quakes: 'USGS 최근 7일 M4.5+',
    flights: 'OpenSky · 비행 중',
    aurora: 'NOAA SWPC · OVATION 예보 ≥12',
    unsupported: 'WebGL 필요',
    globe: '지구본으로 전환하세요',
    unavailable: '사용 불가 · 껐다가 다시 켜서 재시도',
    loading: '불러오는 중…',
    unknownTime: '시각 알 수 없음',
    plotted: '{count}개 표시',
    empty: '표시할 지점 없음',
    stale: ' · 오래됨',
    generated: ' · 데이터 생성 ',
    snapshot: ' · 스냅샷 ',
    older: ' (위치는 이전 정보일 수 있음)',
    observed: ' · 입력 관측 ',
    valid: ' · 예보 유효 ',
  },
  ru: {
    quakes: 'USGS · 7 дней M4.5+',
    flights: 'OpenSky · В воздухе',
    aurora: 'NOAA SWPC · прогноз OVATION ≥12',
    unsupported: 'Требуется WebGL',
    globe: 'Переключитесь на глобус',
    unavailable: 'Недоступно · выключите и включите для повтора',
    loading: 'Загрузка…',
    unknownTime: 'время неизвестно',
    plotted: 'Показано: {count}',
    empty: 'Нет подходящих точек',
    stale: ' · Устарело',
    generated: ' · Создано ',
    snapshot: ' · Снимок ',
    older: ' (позиции могут быть старше)',
    observed: ' · Наблюдение ',
    valid: ' · Прогноз до ',
  },
  es: {
    quakes: 'USGS · 7 días M4.5+',
    flights: 'OpenSky · En vuelo',
    aurora: 'NOAA SWPC · pronóstico OVATION ≥12',
    unsupported: 'Requiere WebGL',
    globe: 'Cambia al globo',
    unavailable: 'No disponible · desactiva y activa para reintentar',
    loading: 'Cargando…',
    unknownTime: 'hora desconocida',
    plotted: '{count} trazados',
    empty: 'Sin puntos coincidentes',
    stale: ' · Desactualizado',
    generated: ' · Generado ',
    snapshot: ' · Captura ',
    older: ' (las posiciones pueden ser anteriores)',
    observed: ' · Observado ',
    valid: ' · Pronóstico válido ',
  },
  pt: {
    quakes: 'USGS · 7 dias M4.5+',
    flights: 'OpenSky · Em voo',
    aurora: 'NOAA SWPC · previsão OVATION ≥12',
    unsupported: 'Requer WebGL',
    globe: 'Volte ao globo',
    unavailable: 'Indisponível · desligue e ligue para tentar novamente',
    loading: 'Carregando…',
    unknownTime: 'hora desconhecida',
    plotted: '{count} traçados',
    empty: 'Sem pontos correspondentes',
    stale: ' · Desatualizado',
    generated: ' · Gerado ',
    snapshot: ' · Instantâneo ',
    older: ' (as posições podem ser mais antigas)',
    observed: ' · Observado ',
    valid: ' · Previsão válida ',
  },
  fr: {
    quakes: 'USGS · 7 jours M4.5+',
    flights: 'OpenSky · En vol',
    aurora: 'NOAA SWPC · prévision OVATION ≥12',
    unsupported: 'WebGL requis',
    globe: 'Revenez au globe',
    unavailable: 'Indisponible · désactivez puis réactivez pour réessayer',
    loading: 'Chargement…',
    unknownTime: 'heure inconnue',
    plotted: '{count} tracés',
    empty: 'Aucun point correspondant',
    stale: ' · Obsolète',
    generated: ' · Généré ',
    snapshot: ' · Instantané ',
    older: ' (positions peut-être antérieures)',
    observed: ' · Observé ',
    valid: ' · Prévision valide ',
  },
};

export interface FeedCopyInput {
  key: Feed;
  mode: string;
  failure: string;
  snapshot?: { time?: number; valid?: number; staleAt: number; count: number };
  now: number;
  formatUtc: (ms: number) => string;
}

export function formatFeedCopy(input: FeedCopyInput, lang: Lang): { text: string; warn: boolean; stale: boolean } {
  const copy = FEED_COPY[lang] ?? FEED_COPY.en;
  const { key, mode, failure, snapshot, now, formatUtc } = input;
  const title = copy[key];
  let detail = mode === 'unsupported' ? copy.unsupported
    : mode === 'globe' ? copy.globe
    : failure ? (failure === 'unknown' ? '' : `${failure} · `) + copy.unavailable
    : copy.loading;
  const stale = Boolean(snapshot && now >= snapshot.staleAt);
  if (snapshot) {
    const stamp = (ms?: number) => (ms ? formatUtc(ms) : copy.unknownTime);
    detail = snapshot.count ? copy.plotted.replace('{count}', String(snapshot.count)) : copy.empty;
    if (stale) detail += copy.stale;
    if (key === 'quakes') detail += copy.generated + stamp(snapshot.time);
    if (key === 'flights') detail += copy.snapshot + stamp(snapshot.time) + copy.older;
    if (key === 'aurora') detail += copy.observed + stamp(snapshot.time) + copy.valid + stamp(snapshot.valid);
  }
  return { text: `${title} · ${detail}`, warn: Boolean(failure || stale), stale };
}
