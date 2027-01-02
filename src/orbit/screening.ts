import { propagate, type SatRec } from './sgp4';
import { isVec, satrecFromOmm } from './propagate';
import type { Omm } from '../types';

export interface ScreenObject {
  id: number;
  name: string;
  satrec: SatRec;
  epochMs: number;
}

export interface ScreenOptions {
  lang?: string;
  startMs: number;
  windowMinutes: number;
  stepSec: number;
  thresholdKm: number;
  refineStepSec?: number;
}

export interface ApproachEvent {
  aId: number;
  bId: number;
  aName: string;
  bName: string;
  tMs: number;
  missKm: number;
  stepSec: number;
  refined: boolean;
  aEpochMs: number;
  bEpochMs: number;
  aAgeHours: number;
  bAgeHours: number;
}

export interface ScreenReport {
  kind: 'screening';
  notAWarning: true;
  thresholdKm: number;
  windowMinutes: number;
  stepSec: number;
  refineStepSec: number;
  startMs: number;
  primaryId: number;
  compared: number;
  events: ApproachEvent[];
  notes: string[];
}

interface Vec {
  x: number;
  y: number;
  z: number;
}

function eci(satrec: SatRec, date: Date): Vec | null {
  const pv = propagate(satrec, date);
  if (!pv || !isVec(pv.position) || satrec.error) return null;
  return pv.position;
}

function miss(a: Vec, b: Vec): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export interface ScreenCandidateOptions {
  startMs: number;
  windowMinutes: number;
  /** Coarse sampling step for ranking candidates, in seconds. */
  coarseStepSec?: number;
  limit: number;
}

/**
 * Pick the `limit` objects that come closest to the primary during the window,
 * ranked by their smallest ECI separation on a coarse sample grid. This keeps
 * the detailed screen on the most relevant objects instead of whichever happen
 * to sit first in the catalog. Objects that cannot be propagated at any sample
 * are dropped. The ranking is a coarse minimum, not a closest-approach time.
 */
export function selectScreenCandidates(
  primary: ScreenObject,
  others: ScreenObject[],
  options: ScreenCandidateOptions,
): ScreenObject[] {
  const limit = Math.max(0, Math.floor(options.limit));
  if (limit === 0) return [];
  const coarseStepSec = Math.max(1, options.coarseStepSec ?? 600);
  const startMs = options.startMs;
  const endMs = startMs + options.windowMinutes * 60_000;
  const times: number[] = [];
  for (let t = startMs; t <= endMs; t += coarseStepSec * 1000) times.push(t);
  if (times[times.length - 1] !== endMs) times.push(endMs);
  const primaryPositions = times.map((t) => eci(primary.satrec, new Date(t)));
  const ranked: { item: ScreenObject; coarseMinKm: number }[] = [];
  for (const other of others) {
    if (other.id === primary.id) continue;
    let best = Number.POSITIVE_INFINITY;
    for (let i = 0; i < times.length; i += 1) {
      const a = primaryPositions[i];
      if (!a) continue;
      const b = eci(other.satrec, new Date(times[i]));
      if (!b) continue;
      const distance = miss(a, b);
      if (distance < best) best = distance;
    }
    if (Number.isFinite(best)) ranked.push({ item: other, coarseMinKm: best });
  }
  ranked.sort((a, b) => a.coarseMinKm - b.coarseMinKm || a.item.id - b.item.id);
  return ranked.slice(0, limit).map((row) => row.item);
}

/** Minimum 3D separation of one satellite against others. This is a screen, not a conjunction assessment. */
interface ScreeningLocale {
  notes: (thresholdKm: number, windowMin: number, iso: string, stepSec: number, refineSec: number) => string[];
  compared: (compared: number, pool: number, coarseMin: number) => string;
  computed: (ms: string, viaWorker: boolean) => string;
  cap: (count: number) => string;
  title: string;
  empty: string;
}

const SCREENING_LOCALES: Record<string, ScreeningLocale> = {
  en: {
    notes: (th, win, iso, step, ref) => [
      'This is a screening of potential approaches, not a precise collision warning.',
      'TLE/GP data has no covariance. No collision probability is computed.',
      `Threshold ${th} km. Window ${win} min from ${iso}.`,
      `Miss distance is the smallest 3D separation among samples every ${step} s, then every ${ref} s around a candidate. It is not a continuous time of closest approach.`,
      'Each row lists the element epoch used for that object and how old that epoch is at the start of the window.',
    ],
    compared: (c, p, m) => `Compared the ${c} closest of ${p} non-Starlink objects, ranked by their smallest sampled separation over the window (${m} min coarse samples) before the detailed screen. Starlink is not included in this screen.`,
    computed: (ms, w) => `Computed in ${ms} ms (${w ? 'worker' : 'main-thread fallback'}).`,
    cap: (n) => `${n} approaches found; showing the 12 closest.`,
    title: 'Select this object and jump to closest approach',
    empty: 'No approach inside this threshold.',
  },
  zh: {
    notes: (th, win, iso, step, ref) => [
      '这是潜在接近的筛查，不是精确碰撞预警。',
      'TLE/GP 数据没有协方差，不计算碰撞概率。',
      `阈值 ${th} km。窗口 ${win} 分钟，自 ${iso} 起。`,
      `最近距离是每 ${step} 秒采样、候选附近再每 ${ref} 秒采样得到的最小三维间距，不是连续的最接近时刻。`,
      '每行列出该目标所用根数的历元，以及窗口开始时该历元的年龄。',
    ],
    compared: (c, p, m) => `比较了 ${p} 个非 Starlink 目标中最接近的 ${c} 个（先按窗口内 ${m} 分钟粗采样的最小间距排序，再细筛查）。Starlink 不在此筛查内。这不是精确碰撞预警。`,
    computed: (ms, w) => `计算耗时 ${ms} ms（${w ? 'Worker' : '主线程回退'}）。`,
    cap: (n) => `共 ${n} 条接近记录，下面只显示最近的 12 条。`,
    title: '点击选中该目标并跳到最近点时刻',
    empty: '这个阈值内没有接近。',
  },
  ja: {
    notes: (th, win, iso, step, ref) => [
      'これは潜在的な接近のスクリーニングであり、精密な衝突警報ではありません。',
      'TLE/GP データに共分散はなく、衝突確率は計算されません。',
      `しきい値 ${th} km。ウィンドウ ${win} 分（${iso} から）。`,
      `最接近距離は ${step} 秒間隔のサンプルと候補周辺の ${ref} 秒間隔サンプルでの最小 3D 距離であり、連続的な最接近時刻ではありません。`,
      '各行には対象に使用した軌道要素のエポックと、ウィンドウ開始時点での経過時間を示します。',
    ],
    compared: (c, p, m) => `非 Starlink 対象 ${p} 件のうち最も近い ${c} 件を比較しました（ウィンドウ内の ${m} 分間隔の粗い最小距離で並べ替え後に詳細確認）。Starlink は対象外です。`,
    computed: (ms, w) => `計算時間 ${ms} ms（${w ? 'Worker' : 'メインスレッド予備'}）。`,
    cap: (n) => `${n} 件の接近が見つかりました。最も近い 12 件を表示します。`,
    title: 'この対象を選択して最接近時刻へ移動',
    empty: 'このしきい値内に接近はありません。',
  },
  ko: {
    notes: (th, win, iso, step, ref) => [
      '이 결과는 잠재적 접근 선별이며 정밀 충돌 경보가 아닙니다.',
      'TLE/GP 데이터에는 공분산이 없으므로 충돌 확률을 계산하지 않습니다.',
      `임계값 ${th} km. 구간 ${win}분(${iso}부터).`,
      `최근접 거리는 ${step}초 간격 표본과 후보 주변 ${ref}초 간격 표본 중 최소 3D 거리이며 연속적인 최근접 시각이 아닙니다.`,
      '각 행은 해당 물체에 사용된 궤도요소 기준시각(에포크)과 구간 시작 시점의 경과 시간을 표시합니다.',
    ],
    compared: (c, p, m) => `비-Starlink 물체 ${p}개 중 가장 가까운 ${c}개를 비교했습니다(${m}분 간격 거친 최소 거리 순 정렬 후 정밀 선별). Starlink는 포함되지 않습니다.`,
    computed: (ms, w) => `계산 시간 ${ms} ms(${w ? 'Worker' : '메인 스레드 대체'}).`,
    cap: (n) => `접근 ${n}건을 찾았습니다. 가장 가까운 12건을 표시합니다.`,
    title: '이 물체를 선택하고 최근접 시각으로 이동',
    empty: '이 임계값 내에 접근이 없습니다.',
  },
  ru: {
    notes: (th, win, iso, step, ref) => [
      'Это отбор возможных сближений, а не точное предупреждение о столкновении.',
      'Данные TLE/GP не содержат ковариации; вероятность столкновения не вычисляется.',
      `Порог ${th} км. Окно ${win} мин с ${iso}.`,
      `Дистанция промаха — наименьшее 3D-расстояние по выборкам каждые ${step} с, затем каждые ${ref} с около кандидата, а не непрерывный момент сближения.`,
      'В каждой строке указана эпоха элементов и её возраст на начало окна.',
    ],
    compared: (c, p, m) => `Сравнены ${c} ближайших из ${p} объектов вне Starlink, отсортированных по минимальному выборочному расстоянию в окне (грубый шаг ${m} мин) перед детальным отбором. Starlink не включён.`,
    computed: (ms, w) => `Вычислено за ${ms} мс (${w ? 'Worker' : 'резервный поток'}).`,
    cap: (n) => `Найдено сближений: ${n}; показаны 12 ближайших.`,
    title: 'Выбрать этот объект и перейти к моменту сближения',
    empty: 'В пределах этого порога сближений нет.',
  },
  es: {
    notes: (th, win, iso, step, ref) => [
      'Este es un cribado de posibles acercamientos, no una alerta precisa de colisión.',
      'Los datos TLE/GP no tienen covarianza. No se calcula probabilidad de colisión.',
      `Umbral ${th} km. Ventana ${win} min desde ${iso}.`,
      `La distancia mínima es la menor separación 3D entre muestras cada ${step} s y luego cada ${ref} s cerca del candidato; no es un instante continuo.`,
      'Cada fila muestra la época de los elementos usada y su antigüedad al inicio de la ventana.',
    ],
    compared: (c, p, m) => `Se compararon los ${c} más cercanos de ${p} objetos ajenos a Starlink, ordenados por la menor separación muestreada en la ventana (paso grueso de ${m} min) antes del cribado detallado. Starlink no está incluido.`,
    computed: (ms, w) => `Calculado en ${ms} ms (${w ? 'worker' : 'hilo principal'}).`,
    cap: (n) => `${n} acercamientos hallados; mostrando los 12 más cercanos.`,
    title: 'Seleccionar este objeto e ir al acercamiento máximo',
    empty: 'Sin acercamientos dentro de este umbral.',
  },
  pt: {
    notes: (th, win, iso, step, ref) => [
      'Esta é uma triagem de possíveis aproximações, não um alerta preciso de colisão.',
      'Os dados TLE/GP não têm covariância. Nenhuma probabilidade de colisão é calculada.',
      `Limite ${th} km. Janela ${win} min a partir de ${iso}.`,
      `A distância mínima é a menor separação 3D entre amostras a cada ${step} s e depois a cada ${ref} s perto do candidato; não é um instante contínuo.`,
      'Cada linha lista a época dos elementos usada e sua idade no início da janela.',
    ],
    compared: (c, p, m) => `Comparados os ${c} mais próximos de ${p} objetos fora da Starlink, ordenados pela menor separação amostrada na janela (passo grosso de ${m} min) antes da triagem detalhada. Starlink não está incluída.`,
    computed: (ms, w) => `Calculado em ${ms} ms (${w ? 'worker' : 'thread principal'}).`,
    cap: (n) => `${n} aproximações encontradas; mostrando as 12 mais próximas.`,
    title: 'Selecionar este objeto e ir para a aproximação máxima',
    empty: 'Nenhuma aproximação dentro deste limite.',
  },
  fr: {
    notes: (th, win, iso, step, ref) => [
      'Il s’agit d’un criblage d’approches potentielles, et non d’une alerte de collision précise.',
      'Les données TLE/GP n’ont pas de covariance. Aucune probabilité de collision n’est calculée.',
      `Seuil ${th} km. Fenêtre ${win} min à partir de ${iso}.`,
      `La distance minimale est la plus petite séparation 3D échantillonnée toutes les ${step} s, puis toutes les ${ref} s près d’un candidat ; ce n’est pas un instant continu.`,
      'Chaque ligne indique l’époque des éléments utilisée et son ancienneté au début de la fenêtre.',
    ],
    compared: (c, p, m) => `Comparaison des ${c} objets les plus proches parmi ${p} hors Starlink, classés par leur séparation échantillonnée minimale (pas grossier de ${m} min) avant le criblage détaillé. Starlink n’est pas inclus.`,
    computed: (ms, w) => `Calculé en ${ms} ms (${w ? 'worker' : 'thread principal'}).`,
    cap: (n) => `${n} approches trouvées ; affichage des 12 plus proches.`,
    title: 'Sélectionner cet objet et aller au rapprochement maximal',
    empty: 'Aucune approche dans ce seuil.',
  },
};

const screeningLocale = (lang?: string): ScreeningLocale => SCREENING_LOCALES[lang ?? 'en'] ?? SCREENING_LOCALES.en;

export function screenApproaches(primary: ScreenObject, others: ScreenObject[], options: ScreenOptions): ScreenReport {
  const stepSec = Math.max(1, options.stepSec);
  const refineStepSec = Math.max(1, Math.min(options.refineStepSec ?? Math.max(1, stepSec / 4), stepSec));
  const thresholdKm = options.thresholdKm;
  const startMs = options.startMs;
  const endMs = startMs + options.windowMinutes * 60_000;
  const notes = screeningLocale(options.lang).notes(
    thresholdKm,
    options.windowMinutes,
    new Date(startMs).toISOString(),
    stepSec,
    refineStepSec,
  );
  const events: ApproachEvent[] = [];
  const peers = others.filter((item) => item.id !== primary.id);
  // Propagate the primary once per sample time, not once per peer per sample.
  const sampleTimes: number[] = [];
  for (let t = startMs; t <= endMs; t += stepSec * 1000) sampleTimes.push(t);
  const primaryPositions = sampleTimes.map((t) => eci(primary.satrec, new Date(t)));
  const refineCache = new Map<number, Vec | null>();
  const primaryAt = (t: number): Vec | null => {
    if (!refineCache.has(t)) refineCache.set(t, eci(primary.satrec, new Date(t)));
    return refineCache.get(t) ?? null;
  };
  for (const other of peers) {
    let best = Number.POSITIVE_INFINITY;
    let bestMs = startMs;
    for (let i = 0; i < sampleTimes.length; i += 1) {
      const a = primaryPositions[i];
      if (!a) continue;
      const b = eci(other.satrec, new Date(sampleTimes[i]));
      if (!b) continue;
      const distance = miss(a, b);
      if (distance < best) {
        best = distance;
        bestMs = sampleTimes[i];
      }
    }
    if (!Number.isFinite(best) || best > thresholdKm) continue;
    let refined = false;
    const fineStart = Math.max(startMs, bestMs - stepSec * 1000);
    const fineEnd = Math.min(endMs, bestMs + stepSec * 1000);
    for (let t = fineStart; t <= fineEnd; t += refineStepSec * 1000) {
      const a = primaryAt(t);
      const b = eci(other.satrec, new Date(t));
      if (!a || !b) continue;
      const distance = miss(a, b);
      refined = true;
      if (distance < best) {
        best = distance;
        bestMs = t;
      }
    }
    if (best > thresholdKm) continue;
    events.push({
      aId: primary.id,
      bId: other.id,
      aName: primary.name,
      bName: other.name,
      tMs: bestMs,
      missKm: best,
      stepSec: refined ? refineStepSec : stepSec,
      refined,
      aEpochMs: primary.epochMs,
      bEpochMs: other.epochMs,
      aAgeHours: (startMs - primary.epochMs) / 3_600_000,
      bAgeHours: (startMs - other.epochMs) / 3_600_000,
    });
  }
  events.sort((a, b) => a.missKm - b.missKm);
  return {
    kind: 'screening',
    notAWarning: true,
    thresholdKm,
    windowMinutes: options.windowMinutes,
    stepSec,
    refineStepSec,
    startMs,
    primaryId: primary.id,
    compared: peers.length,
    events,
    notes,
  };
}

export interface ScreenInputObject {
  id: number;
  name: string;
  omm: Omm;
  epochMs: number;
}

export interface RunScreeningOptions {
  lang?: string;
  startMs: number;
  windowMinutes: number;
  coarseStepSec: number;
  thresholdKm: number;
  limit?: number;
}

/**
 * Full screening pipeline from element sets: rank the pool by coarse minimum
 * separation, then run the detailed screen on the closest `limit` objects.
 * Shared by the worker and the main-thread fallback so both agree.
 */
export function runScreening(
  primary: ScreenInputObject,
  pool: ScreenInputObject[],
  options: RunScreeningOptions,
): { report: ScreenReport; poolLength: number } {
  const toObject = (item: ScreenInputObject): ScreenObject => ({
    id: item.id,
    name: item.name,
    satrec: satrecFromOmm(item.omm),
    epochMs: item.epochMs,
  });
  const primaryObject = toObject(primary);
  const limited = selectScreenCandidates(primaryObject, pool.map(toObject), {
    startMs: options.startMs,
    windowMinutes: options.windowMinutes,
    coarseStepSec: options.coarseStepSec,
    limit: options.limit ?? 40,
  });
  const report = screenApproaches(primaryObject, limited, {
    startMs: options.startMs,
    windowMinutes: options.windowMinutes,
    stepSec: 60,
    thresholdKm: options.thresholdKm,
    refineStepSec: 15,
    lang: options.lang,
  });
  return { report, poolLength: pool.length };
}

export interface SeparationPoint {
  tMs: number;
  km: number;
}

/** ECI separation between two objects sampled across a window, for charting. */
export function separationSeries(
  a: SatRec,
  b: SatRec,
  startMs: number,
  windowMinutes: number,
  maxPoints = 180,
): SeparationPoint[] {
  if (!(windowMinutes > 0) || maxPoints < 2) return [];
  const points: SeparationPoint[] = [];
  const spanMs = windowMinutes * 60_000;
  for (let i = 0; i < maxPoints; i += 1) {
    const tMs = startMs + (spanMs * i) / (maxPoints - 1);
    const date = new Date(tMs);
    const pa = propagate(a, date);
    const pb = propagate(b, date);
    if (!pa || !pb || !isVec(pa.position) || !isVec(pb.position)) continue;
    points.push({
      tMs,
      km: Math.hypot(pa.position.x - pb.position.x, pa.position.y - pb.position.y, pa.position.z - pb.position.z),
    });
  }
  return points;
}

export interface ScreeningReportFormatOptions {
  report: ScreenReport;
  poolLength: number;
  coarseStepSec: number;
  elapsedMs: number;
  viaWorker: boolean;
  lang: string;
  formatUtc: (ms: number) => string;
  formatNumber: (value: number, digits: number) => string;
}

export interface FormattedScreeningReport {
  header: string;
  emptyText: string;
  rows: Array<{ bId: number; tMs: number; title: string; text: string }>;
}

export function formatScreeningReport(options: ScreeningReportFormatOptions): FormattedScreeningReport {
  const { report, poolLength, coarseStepSec, elapsedMs, viaWorker, lang, formatUtc, formatNumber } = options;
  const copy = screeningLocale(lang);
  const coarseMin = Math.round(coarseStepSec / 60);
  const head = [
    ...copy.notes(
      report.thresholdKm,
      report.windowMinutes,
      new Date(report.startMs).toISOString(),
      report.stepSec,
      report.refineStepSec,
    ),
    copy.compared(report.compared, poolLength, coarseMin),
    copy.computed(formatNumber(elapsedMs, 0), viaWorker),
  ];
  if (report.events.length > 12) {
    head.push(copy.cap(report.events.length));
  }
  const title = copy.title;
  const rows = report.events.slice(0, 12).map((event) => ({
    bId: event.bId,
    tMs: event.tMs,
    title,
    text: `${event.bName} · ${event.bId} · miss ${formatNumber(event.missKm, 2)} km at ${formatUtc(event.tMs)} · epochs ${formatUtc(event.aEpochMs)} (${formatNumber(event.aAgeHours, 1)} h) and ${formatUtc(event.bEpochMs)} (${formatNumber(event.bAgeHours, 1)} h) · sample ${event.stepSec}s`,
  }));
  return {
    header: head.join('\n'),
    emptyText: copy.empty,
    rows,
  };
}
