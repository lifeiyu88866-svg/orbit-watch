import type { Pass } from '../types';

export interface PlanItem {
  noradId: number;
  name: string;
  origin: string;
  epochMs: number;
  ageHours: number | null;
  passes: Pass[];
}

export interface ObservationPlan {
  observerLabel: string | null;
  nowMs: number;
  windowHours: number;
  minElevationDeg: number;
  mode: string;
  rows: {
    noradId: number;
    name: string;
    origin: string;
    epochMs: number;
    ageHours: number | null;
    riseMs: number | null;
    culminationMs: number;
    setMs: number | null;
    durationSec: number | null;
    maxElevationDeg: number;
    sunlit: boolean;
    observerSunElDeg: number;
    visibleLikely: boolean;
  }[];
  assumptions: string[];
}

/** Turn already-computed passes into a plan. It does not create pass times. */
type AssumptionsBuilder = (observer: string | null, mode: string, windowHours: number, minEl: number) => string[];

const PLAN_ASSUMPTIONS: Record<string, AssumptionsBuilder> = {
  en: (obs, mode, win, el) => [
    'Times are the geometric passes already computed from SGP4 and the listed element set.',
    'Visibility is an estimate: sunlit satellite (cylindrical Earth shadow) while the observer is in civil twilight or darker. Weather and clouds are not included, so this is not a guarantee of visibility.',
    `Observer: ${obs ?? 'none'}. Mode ${mode}. Window ${win} h. Minimum elevation ${el}°.`,
    'Each row keeps the element origin, epoch, and age. If the elements are missing, that satellite is omitted.',
  ],
  zh: (obs, mode, win, el) => [
    '时间是由 SGP4 和所列根数算出的几何过境。',
    '可见性是估算：卫星被阳光照亮（圆柱地影模型）且观测点处于民用晨昏蒙影或更暗时标为可能可见。天气和云层不在计算内，不保证能看见。',
    `观测点：${obs ?? '无'}。模式 ${mode}。窗口 ${win} 小时。最低仰角 ${el}°。`,
    '每行保留根数来源、历元和年龄。根数缺失的卫星不列入。',
  ],
  ja: (obs, mode, win, el) => [
    '時刻は SGP4 と表示中の軌道要素から計算した幾何学的な通過時刻です。',
    '可視性は推定です：衛星が日照中（円筒形の地球影モデル）で、観測地点が市民薄明以降の暗さのときに可視見込みと表示します。天気や雲量は考慮しないため見え方を保証しません。',
    `観測地点：${obs ?? 'なし'}。モード ${mode}。ウィンドウ ${win} 時間。最低仰角 ${el}°。`,
    '各行に軌道要素の出典・エポック・経過時間を保持します。要素がない衛星は除外されます。',
  ],
  ko: (obs, mode, win, el) => [
    '시각은 SGP4와 표시된 궤도요소로 계산한 기하학적 통과 시각입니다.',
    '가시성은 추정치입니다: 위성이 일조 중(원통형 지구 그림자 모델)이고 관측 지점이 시민 박명 이상 어두울 때 표시됩니다. 날씨와 구름은 포함되지 않으므로 관측을 보장하지 않습니다.',
    `관측 지점: ${obs ?? '없음'}. 모드 ${mode}. 구간 ${win}시간. 최소 고도 ${el}°.`,
    '각 행에는 궤도요소 출처, 기준시각(에포크), 경과 시간이 유지됩니다. 요소가 없는 위성은 제외됩니다.',
  ],
  ru: (obs, mode, win, el) => [
    'Время — геометрические пролёты, вычисленные по SGP4 и указанному набору элементов.',
    'Видимость ориентировочная: спутник освещён Солнцем (цилиндрическая тень Земли), а наблюдатель в гражданских сумерках или темнее. Погода и облачность не учитываются.',
    `Наблюдатель: ${obs ?? 'нет'}. Режим ${mode}. Окно ${win} ч. Мин. угол места ${el}°.`,
    'В каждой строке сохраняются источник элементов, эпоха и возраст. Спутники без элементов пропускаются.',
  ],
  es: (obs, mode, win, el) => [
    'Los horarios son pasos geométricos calculados con SGP4 y el conjunto de elementos listado.',
    'La visibilidad es una estimación: satélite iluminado por el Sol (sombra cilíndrica terrestre) con el observador en crepúsculo civil o más oscuro. No incluye el tiempo ni las nubes.',
    `Observador: ${obs ?? 'ninguno'}. Modo ${mode}. Ventana ${win} h. Elevación mínima ${el}°.`,
    'Cada fila conserva el origen de los elementos, la época y su antigüedad. Los satélites sin elementos se omiten.',
  ],
  pt: (obs, mode, win, el) => [
    'Os horários são passagens geométricas calculadas com SGP4 e o conjunto de elementos listado.',
    'A visibilidade é estimada: satélite iluminado pelo Sol (sombra cilíndrica terrestre) com o observador em crepúsculo civil ou mais escuro. Clima e nuvens não são incluídos.',
    `Observador: ${obs ?? 'nenhum'}. Modo ${mode}. Janela ${win} h. Elevação mínima ${el}°.`,
    'Cada linha mantém a origem dos elementos, a época e a idade. Satélites sem elementos são omitidos.',
  ],
  fr: (obs, mode, win, el) => [
    'Les horaires sont les passages géométriques calculés par SGP4 avec les éléments listés.',
    'La visibilité est estimée : satellite éclairé par le Soleil (ombre cylindrique terrestre) et observateur au crépuscule civil ou plus sombre. La météo et les nuages ne sont pas pris en compte.',
    `Observateur : ${obs ?? 'aucun'}. Mode ${mode}. Fenêtre ${win} h. Élévation minimale ${el}°.`,
    'Chaque ligne conserve la source, l’époque et l’âge des éléments. Les satellites sans éléments sont omis.',
  ],
};

export function formatPlanAssumptions(
  lang: string | undefined,
  observerLabel: string | null,
  mode: string,
  windowHours: number,
  minElevationDeg: number,
): string[] {
  const builder = PLAN_ASSUMPTIONS[lang ?? 'en'] ?? PLAN_ASSUMPTIONS.en;
  return builder(observerLabel, mode, windowHours, minElevationDeg);
}

export function observationPlan(args: {
  observerLabel: string | null;
  nowMs: number;
  windowHours: number;
  minElevationDeg: number;
  mode: string;
  items: PlanItem[];
  lang?: string;
}): ObservationPlan {
  const assumptions = formatPlanAssumptions(args.lang, args.observerLabel, args.mode, args.windowHours, args.minElevationDeg);
  if (!args.observerLabel) {
    return { ...args, rows: [], assumptions };
  }
  const rows = args.items.flatMap((item) =>
    item.passes
      .filter((pass) => (pass.setMs ?? pass.culminationMs) >= args.nowMs)
      .map((pass) => ({
        noradId: item.noradId,
        name: item.name,
        origin: item.origin,
        epochMs: item.epochMs,
        ageHours: item.ageHours,
        riseMs: pass.riseMs,
        culminationMs: pass.culminationMs,
        setMs: pass.setMs,
        durationSec: pass.durationSec,
        maxElevationDeg: pass.maxElevationDeg,
        sunlit: pass.sunlit,
        observerSunElDeg: pass.observerSunElDeg,
        visibleLikely: pass.visibleLikely,
      })),
  );
  rows.sort((a, b) => (a.riseMs ?? a.culminationMs) - (b.riseMs ?? b.culminationMs));
  return {
    observerLabel: args.observerLabel,
    nowMs: args.nowMs,
    windowHours: args.windowHours,
    minElevationDeg: args.minElevationDeg,
    mode: args.mode,
    rows,
    assumptions,
  };
}
