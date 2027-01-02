import type { OrbitSnapshot } from '../orbit/compare';
import { groundProjection } from '../orbit/groundtrack';
import { sampleSkyPath, skyPointXY } from '../orbit/sky';
import type { SatRec } from '../orbit/sgp4';
import type { Pass } from '../types';
import type { Lang } from '../i18n';
import { formatUtc } from '../data/status';
import { formatNumber } from './format';
import type { LegacySummary, TleSet } from '../orbit/legacy';

interface ChartLocale {
  rise: string;
  set: string;
  skyLegend: (visibleLikely: boolean, maxEl: string) => string;
  compareLegend: (altMin: string, altMax: string, incMin: string, incMax: string) => string;
  screenLegend: (bName: string, cap: string, missKm: string) => string;
  noSat: string;
  trackTitle: (entryName: string) => string;
  inc: string;
  mm: string;
  historyLegend: (count: number, incMin: string, incMax: string, mmMin: string, mmMax: string) => string;
}

const CHART_LOCALES: Record<string, ChartLocale> = {
  en: {
    rise: 'rise',
    set: 'set',
    skyLegend: (v, el) => `Sky chart (first shown pass): zenith at centre, horizon at rim, north up, east right; ${v ? 'green = likely visible' : 'blue = geometric pass'}, pink dot culmination ${el}°.`,
    compareLegend: (a0, a1, i0, i1) => `Comparison chart: blue bars current altitude (${a0}–${a1} km), orange dots inclination (${i0}°–${i1}°), each normalized.`,
    screenLegend: (b, cap, m) => `Separation timeline vs closest object ${b}: ECI distance capped at ${cap} km, red dashed line is the threshold, pink dot is the closest approach ${m} km.`,
    noSat: 'No satellite selected.',
    trackTitle: (n) => `${n} ground track (past 45 min → next 90 min, yellow dot is the sub-satellite point)`,
    inc: 'inclination',
    mm: 'mean motion',
    historyLegend: (c, i0, i1, m0, m1) => `Evolution chart (${c} sampled sets): blue inclination ${i0}°–${i1}°, orange mean motion ${m0}–${m1} rev/day, each normalized to its archive range. Hover for values, click to jump to that epoch.`,
  },
  zh: {
    rise: '升起',
    set: '落下',
    skyLegend: (v, el) => `天空图（第一次显示的过境）：中心天顶、边缘地平线，北上东右；${v ? '绿线=可能可见' : '蓝线=几何过境'}，粉点最高点 ${el}°。`,
    compareLegend: (a0, a1, i0, i1) => `对比图：蓝柱当前高度（${a0}–${a1} km），橙点倾角（${i0}°–${i1}°），各自归一化。`,
    screenLegend: (b, cap, m) => `距离时间线：与最近目标 ${b} 的 ECI 间距（纵轴截断在 ${cap} km，红虚线为阈值，粉点为最近点 ${m} km）。`,
    noSat: '没有选中的卫星。',
    trackTitle: (n) => `${n} 地面轨迹（过去 45 分钟 → 未来 90 分钟，黄点为星下点）`,
    inc: '倾角',
    mm: '平均运动',
    historyLegend: (c, i0, i1, m0, m1) => `演化图（${c} 个采样点）：蓝线倾角 ${i0}°–${i1}°，橙线平均运动 ${m0}–${m1} rev/day，各自按全档案范围归一化。悬停看读数，点击跳到该历元。`,
  },
  ja: {
    rise: '出',
    set: '入り',
    skyLegend: (v, el) => `全天図（最初の通過）：中心が天頂、外周が地平線、上が北、右が東。${v ? '緑線=可視の可能性あり' : '青線=幾何通過'}、ピンク点は最高高度 ${el}°。`,
    compareLegend: (a0, a1, i0, i1) => `比較図：青棒は現在高度（${a0}–${a1} km）、橙点は軌道傾斜角（${i0}°–${i1}°）、それぞれ正規化表示。`,
    screenLegend: (b, cap, m) => `距離タイムライン：最近接対象 ${b} との ECI 距離（上限 ${cap} km、赤破線はしきい値、ピンク点は最接近 ${m} km）。`,
    noSat: '衛星が選択されていません。',
    trackTitle: (n) => `${n} 地上軌跡（過去45分 → 今後90分、黄点は直下点）`,
    inc: '傾斜角',
    mm: '平均運動',
    historyLegend: (c, i0, i1, m0, m1) => `推移図（${c} サンプル）：青線は傾斜角 ${i0}°–${i1}°、橙線は平均運動 ${m0}–${m1} rev/day（各アーカイブ範囲で正規化）。ホバーで値表示、クリックでその元期へ移動。`,
  },
  ko: {
    rise: '뜨기',
    set: '지기',
    skyLegend: (v, el) => `하늘 차트(첫 통과): 중심은 천정, 테두리는 지평선, 위는 북쪽, 오른쪽은 동쪽. ${v ? '초록선=관측 가능' : '파란선=기하 통과'}, 분홍 점은 최고 고도 ${el}°.`,
    compareLegend: (a0, a1, i0, i1) => `비교 차트: 파란 막대는 현재 고도(${a0}–${a1} km), 주황 점은 경사각(${i0}°–${i1}°), 각각 정규화됨.`,
    screenLegend: (b, cap, m) => `거리 타임라인: 최근접 대상 ${b}와의 ECI 거리(상한 ${cap} km, 빨간 점선은 임계값, 분홍 점은 최근접 ${m} km).`,
    noSat: '선택된 위성이 없습니다.',
    trackTitle: (n) => `${n} 지상 궤적(지난 45분 → 다음 90분, 노란 점은 위성 직하점)`,
    inc: '경사각',
    mm: '평균 운동',
    historyLegend: (c, i0, i1, m0, m1) => `변화 차트(${c}개 샘플): 파란선은 경사각 ${i0}°–${i1}°, 주황선은 평균 운동 ${m0}–${m1} rev/day(각 아카이브 범위로 정규화). 마우스를 올리면 값 표시, 클릭하면 해당 역기점으로 이동.`,
  },
  ru: {
    rise: 'восход',
    set: 'заход',
    skyLegend: (v, el) => `Карта неба (первый показанный пролёт): зенит в центре, горизонт по краю, север сверху, восток справа; ${v ? 'зелёная = вероятно видим' : 'синяя = геометрический пролёт'}, розовая точка — кульминация ${el}°.`,
    compareLegend: (a0, a1, i0, i1) => `Диаграмма сравнения: синие столбцы — текущая высота (${a0}–${a1} км), оранжевые точки — наклонение (${i0}°–${i1}°), шкалы нормализованы.`,
    screenLegend: (b, cap, m) => `График сближения с ближайшим объектом ${b}: расстояние ECI ограничено ${cap} км, красный пунктир — порог, розовая точка — минимальная дистанция ${m} км.`,
    noSat: 'Спутник не выбран.',
    trackTitle: (n) => `${n}: наземная трасса (прошлые 45 мин → следующие 90 мин, жёлтая точка — подспутниковая точка)`,
    inc: 'наклонение',
    mm: 'среднее движение',
    historyLegend: (c, i0, i1, m0, m1) => `График эволюции (${c} выборок): синяя — наклонение ${i0}°–${i1}°, оранжевая — среднее движение ${m0}–${m1} rev/day, каждая нормализована по диапазону архива. Наведите для значений, нажмите для перехода к эпохе.`,
  },
  es: {
    rise: 'salida',
    set: 'puesta',
    skyLegend: (v, el) => `Carta celeste (primer paso mostrado): cenit en el centro, horizonte en el borde, norte arriba, este a la derecha; ${v ? 'verde = probablemente visible' : 'azul = paso geométrico'}, punto rosa culminación ${el}°.`,
    compareLegend: (a0, a1, i0, i1) => `Gráfico comparativo: barras azules altitud actual (${a0}–${a1} km), puntos naranjas inclinación (${i0}°–${i1}°), normalizados por separado.`,
    screenLegend: (b, cap, m) => `Línea de separación frente al objeto más cercano ${b}: distancia ECI limitada a ${cap} km, línea roja discontinua es el umbral, punto rosa es el acercamiento máximo ${m} km.`,
    noSat: 'Ningún satélite seleccionado.',
    trackTitle: (n) => `${n}: traza terrestre (últimos 45 min → próximos 90 min, punto amarillo es el punto subsatelital)`,
    inc: 'inclinación',
    mm: 'movimiento medio',
    historyLegend: (c, i0, i1, m0, m1) => `Gráfico de evolución (${c} muestras): azul inclinación ${i0}°–${i1}°, naranja movimiento medio ${m0}–${m1} rev/day, cada uno normalizado a su rango del archivo. Pase el cursor para ver valores o haga clic para saltar a esa época.`,
  },
  pt: {
    rise: 'nascer',
    set: 'pôr',
    skyLegend: (v, el) => `Carta celeste (primeira passagem exibida): zênite no centro, horizonte na borda, norte acima, leste à direita; ${v ? 'verde = provavelmente visível' : 'azul = passagem geométrica'}, ponto rosa culminação ${el}°.`,
    compareLegend: (a0, a1, i0, i1) => `Gráfico comparativo: barras azuis altitude atual (${a0}–${a1} km), pontos laranjas inclinação (${i0}°–${i1}°), normalizados separadamente.`,
    screenLegend: (b, cap, m) => `Linha de separação frente ao objeto mais próximo ${b}: distância ECI limitada a ${cap} km, linha vermelha tracejada é o limite, ponto rosa é a aproximação máxima ${m} km.`,
    noSat: 'Nenhum satélite selecionado.',
    trackTitle: (n) => `${n}: traço no solo (últimos 45 min → próximos 90 min, ponto amarelo é o ponto subsatélite)`,
    inc: 'inclinação',
    mm: 'movimento médio',
    historyLegend: (c, i0, i1, m0, m1) => `Gráfico de evolução (${c} amostras): azul inclinação ${i0}°–${i1}°, laranja movimento médio ${m0}–${m1} rev/day, cada um normalizado à sua faixa do arquivo. Passe o cursor para valores ou clique para ir a essa época.`,
  },
  fr: {
    rise: 'lever',
    set: 'coucher',
    skyLegend: (v, el) => `Carte du ciel (premier passage affiché) : zénith au centre, horizon au bord, nord en haut, est à droite ; ${v ? 'vert = probablement visible' : 'bleu = passage géométrique'}, point rose culmination ${el}°.`,
    compareLegend: (a0, a1, i0, i1) => `Graphique comparatif : barres bleues altitude actuelle (${a0}–${a1} km), points orange inclinaison (${i0}°–${i1}°), chacun normalisé.`,
    screenLegend: (b, cap, m) => `Chronologie de séparation face à l’objet le plus proche ${b} : distance ECI plafonnée à ${cap} km, ligne rouge pointillée = seuil, point rose = rapprochement maximal ${m} km.`,
    noSat: 'Aucun satellite sélectionné.',
    trackTitle: (n) => `${n} : trace au sol (45 min passées → 90 min suivantes, point jaune = point sous-satellite)`,
    inc: 'inclinaison',
    mm: 'moyen mouvement',
    historyLegend: (c, i0, i1, m0, m1) => `Graphique d’évolution (${c} échantillons) : bleu inclinaison ${i0}°–${i1}°, orange moyen mouvement ${m0}–${m1} rev/day, chacun normalisé sur sa plage d’archive. Survolez pour les valeurs, cliquez pour aller à cette époque.`,
  },
};

const chartLocale = (lang?: string): ChartLocale => CHART_LOCALES[lang ?? 'en'] ?? CHART_LOCALES.en;

export function renderSkyChart(
  canvas: HTMLCanvasElement,
  legend: HTMLElement,
  pass: Pass | null,
  satrec: SatRec | null,
  view: { lat: number; lon: number; heightKm: number },
  skyMode: boolean,
  lang: Lang,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx || !pass || !skyMode || !satrec || pass.riseMs == null || pass.setMs == null) {
    canvas.hidden = true;
    legend.textContent = '';
    return;
  }
  const path = sampleSkyPath(
    satrec,
    { latDeg: view.lat, lonDeg: view.lon, heightKm: view.heightKm },
    pass.riseMs,
    pass.setMs,
  ).filter((point) => point.elDeg >= 0);
  if (path.length < 2) {
    canvas.hidden = true;
    legend.textContent = '';
    return;
  }
  const { width, height } = canvas;
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width, height) / 2 - 26;
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '12px system-ui, sans-serif';
  for (const el of [0, 30, 60]) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius * (1 - el / 90), 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillText(`${el}°`, cx + 4, cy - radius * (1 - el / 90) + 12);
  }
  for (const [az, label] of [[0, 'N'], [90, 'E'], [180, 'S'], [270, 'W']] as const) {
    const rim = skyPointXY(az, 0, cx, cy, radius);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(rim.x, rim.y);
    ctx.stroke();
    const labelPos = skyPointXY(az, -7, cx, cy, radius);
    ctx.fillText(label, labelPos.x - 4, labelPos.y + 4);
  }
  ctx.beginPath();
  path.forEach((point, index) => {
    const pos = skyPointXY(point.azDeg, point.elDeg, cx, cy, radius);
    if (index === 0) ctx.moveTo(pos.x, pos.y);
    else ctx.lineTo(pos.x, pos.y);
  });
  ctx.strokeStyle = pass.visibleLikely ? '#7dff9a' : '#6fd3ff';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.lineWidth = 1;
  const mark = (point: (typeof path)[number], color: string, label: string) => {
    const pos = skyPointXY(point.azDeg, point.elDeg, cx, cy, radius);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillText(label, pos.x + 7, pos.y + 4);
  };
  const loc = chartLocale(lang);
  mark(path[0], '#ffd76f', loc.rise);
  const peak = path.reduce((best, point) => (point.elDeg > best.elDeg ? point : best), path[0]);
  mark(peak, '#ff6eb4', `${formatNumber(peak.elDeg, 0)}°`);
  mark(path[path.length - 1], '#ffb86b', loc.set);
  canvas.hidden = false;
  legend.textContent = loc.skyLegend(pass.visibleLikely, formatNumber(pass.maxElevationDeg, 1));
}

export function renderCompareChart(
  canvas: HTMLCanvasElement,
  legend: HTMLElement,
  rows: OrbitSnapshot[],
  lang: Lang,
): void {
  const ctx = canvas.getContext('2d');
  const usable = rows.filter((row) => row.altKm != null);
  if (!ctx || usable.length < 2) {
    canvas.hidden = true;
    legend.textContent = '';
    return;
  }
  const { width, height } = canvas;
  const pad = 34;
  const alts = usable.map((row) => row.altKm as number);
  const incs = usable.map((row) => row.inclinationDeg);
  const altMin = Math.min(...alts);
  const altMax = Math.max(...alts);
  const incMin = Math.min(...incs);
  const incMax = Math.max(...incs);
  const norm = (value: number, min: number, max: number) =>
    max - min < 1e-9 ? 0.5 : (value - min) / (max - min);
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.strokeRect(pad, 10, width - pad * 1.4, height - 44);
  const slot = (width - pad * 1.4) / usable.length;
  usable.forEach((row, index) => {
    const cx = pad + slot * (index + 0.5);
    const altY = 10 + (1 - norm(row.altKm as number, altMin, altMax)) * (height - 44);
    ctx.fillStyle = '#6fd3ff';
    ctx.fillRect(cx - Math.min(26, slot / 3), altY, Math.min(52, slot / 1.5), height - 34 - altY);
    const incY = 10 + (1 - norm(row.inclinationDeg, incMin, incMax)) * (height - 44);
    ctx.fillStyle = '#ffb86b';
    ctx.beginPath();
    ctx.arc(cx, incY, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '11px system-ui, sans-serif';
    const label = row.name.length > 14 ? `${row.name.slice(0, 13)}…` : row.name;
    ctx.fillText(label, cx - ctx.measureText(label).width / 2, height - 18);
    const altLabel = `${formatNumber(row.altKm as number, 0)} km`;
    ctx.fillText(altLabel, cx - ctx.measureText(altLabel).width / 2, Math.max(12, altY - 4));
  });
  canvas.hidden = false;
  legend.textContent = chartLocale(lang).compareLegend(
    formatNumber(altMin, 0),
    formatNumber(altMax, 0),
    formatNumber(incMin, 2),
    formatNumber(incMax, 2),
  );
}

export function renderScreenChart(
  canvas: HTMLCanvasElement,
  legend: HTMLElement,
  event: { bName: string; missKm: number; tMs: number },
  series: { tMs: number; km: number }[],
  startMs: number,
  windowMinutes: number,
  thresholdKm: number,
  lang: Lang,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx || series.length < 2) {
    canvas.hidden = true;
    legend.textContent = '';
    return;
  }
  const { width, height } = canvas;
  const pad = 44;
  const cap = Math.max(thresholdKm * 4, event.missKm * 2, 10);
  const x = (tMs: number) => pad + ((tMs - startMs) / (windowMinutes * 60_000)) * (width - pad * 1.3);
  const y = (km: number) => 12 + (1 - Math.min(km, cap) / cap) * (height - 44);
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.strokeRect(pad, 12, width - pad * 1.3, height - 44);
  ctx.strokeStyle = 'rgba(255,107,107,0.8)';
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(pad, y(thresholdKm));
  ctx.lineTo(width - pad * 0.3, y(thresholdKm));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  series.forEach((point, index) => {
    if (index === 0) ctx.moveTo(x(point.tMs), y(point.km));
    else ctx.lineTo(x(point.tMs), y(point.km));
  });
  ctx.strokeStyle = '#6fd3ff';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.fillStyle = '#ff6eb4';
  ctx.beginPath();
  ctx.arc(x(event.tMs), y(event.missKm), 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(`${formatNumber(cap, 0)} km`, 4, 22);
  ctx.fillText(`${formatNumber(thresholdKm, 0)} km`, 4, y(thresholdKm) + 3);
  ctx.fillText(formatUtc(startMs).slice(11, 16), pad, height - 8);
  const endLabel = formatUtc(startMs + windowMinutes * 60_000).slice(11, 16);
  ctx.fillText(endLabel, width - pad * 0.3 - ctx.measureText(endLabel).width, height - 8);
  canvas.hidden = false;
  legend.textContent = chartLocale(lang).screenLegend(
    event.bName,
    formatNumber(cap, 0),
    formatNumber(event.missKm, 2),
  );
}

export function renderTrackMap(
  canvas: HTMLCanvasElement,
  entryName: string | null,
  satrec: SatRec | null,
  simMs: number,
  view: { lat: number; lon: number; label: string } | null,
  lang: Lang,
): void {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width < 10 || height < 10) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 1.75);
  canvas.width = Math.floor(width * ratio);
  canvas.height = Math.floor(height * ratio);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = '#071018';
  ctx.fillRect(0, 0, width, height);
  const top = 34;
  const plotH = height - top - 10;
  const px = (lon: number) => ((lon + 180) / 360) * width;
  const py = (lat: number) => top + ((90 - lat) / 180) * plotH;
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '11px system-ui, sans-serif';
  for (let lon = -180; lon <= 180; lon += 30) {
    ctx.beginPath(); ctx.moveTo(px(lon), top); ctx.lineTo(px(lon), top + plotH); ctx.stroke();
    ctx.fillText(`${lon}°`, px(lon) + 2, top + plotH - 4);
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    ctx.beginPath(); ctx.moveTo(0, py(lat)); ctx.lineTo(width, py(lat)); ctx.stroke();
    ctx.fillText(`${lat}°`, 4, py(lat) - 3);
  }
  ctx.fillStyle = '#d7f6ff';
  ctx.font = '13px system-ui, sans-serif';
  const loc = chartLocale(lang);
  if (!entryName || !satrec) {
    ctx.fillText(loc.noSat, 12, 20);
    return;
  }
  const projection = groundProjection(satrec, new Date(simMs), 45, 90);
  ctx.strokeStyle = '#6fd3ff';
  ctx.lineWidth = 2;
  for (const segment of projection.segments) {
    ctx.beginPath();
    segment.forEach((point, index) => {
      if (index === 0) ctx.moveTo(px(point.lon), py(point.lat));
      else ctx.lineTo(px(point.lon), py(point.lat));
    });
    ctx.stroke();
  }
  ctx.lineWidth = 1;
  if (projection.nadir) {
    ctx.fillStyle = '#ffd76f';
    ctx.beginPath();
    ctx.arc(px(projection.nadir.lon), py(projection.nadir.lat), 5, 0, Math.PI * 2);
    ctx.fill();
  }
  if (view) {
    ctx.fillStyle = '#7dff9a';
    ctx.beginPath();
    ctx.arc(px(view.lon), py(view.lat), 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillText(view.label, px(view.lon) + 8, py(view.lat) + 4);
  }
  ctx.fillStyle = '#d7f6ff';
  ctx.fillText(loc.trackTitle(entryName), 12, 20);
}

export function pickHistoryPoint(
  points: TleSet[],
  clientX: number,
  rectLeft: number,
  rectWidth: number,
  canvasWidth: number,
  pad = 28,
): TleSet | null {
  if (!points.length || !(rectWidth > 0)) return null;
  const plotWidth = canvasWidth - pad * 1.4;
  if (!(plotWidth > 0)) return points[0];
  const x = ((clientX - rectLeft) / rectWidth) * canvasWidth;
  const t0 = points[0].epochMs;
  const t1 = points[points.length - 1].epochMs;
  const target = t0 + Math.min(1, Math.max(0, (x - pad) / plotWidth)) * (t1 - t0);
  let best = points[0];
  for (const set of points) {
    if (Math.abs(set.epochMs - target) < Math.abs(best.epochMs - target)) best = set;
  }
  return best;
}

export function formatHistoryHover(baseLegend: string, set: TleSet, lang: Lang): string {
  const loc = chartLocale(lang);
  return `${baseLegend}\n${formatUtc(set.epochMs)} · ${loc.inc} ${formatNumber(set.inclinationDeg, 4)}° · ${loc.mm} ${formatNumber(set.meanMotion, 5)} rev/day`;
}

export function renderHistoryChart(
  canvas: HTMLCanvasElement,
  legend: HTMLElement,
  points: TleSet[],
  summary: LegacySummary | null,
  lang: Lang,
): string {
  const ctx = canvas.getContext('2d');
  if (!ctx || points.length < 2 || !summary) {
    canvas.hidden = true;
    legend.textContent = '';
    return '';
  }
  const { width, height } = canvas;
  const pad = 28;
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.strokeRect(pad, pad / 2, width - pad * 1.4, height - pad * 1.4);
  const t0 = points[0].epochMs;
  const t1 = points[points.length - 1].epochMs;
  const series = [
    { values: points.map((set) => set.inclinationDeg), range: summary.inclinationDeg, color: '#6fd3ff' },
    { values: points.map((set) => set.meanMotion), range: summary.meanMotion, color: '#ffb86b' },
  ];
  for (const line of series) {
    const span = line.range.max - line.range.min || 1;
    ctx.beginPath();
    points.forEach((set, index) => {
      const x = pad + ((set.epochMs - t0) / Math.max(1, t1 - t0)) * (width - pad * 1.4);
      const y = pad / 2 + (1 - (line.values[index] - line.range.min) / span) * (height - pad * 1.4);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = line.color;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText(String(new Date(t0).getUTCFullYear()), pad, height - 6);
  const lastYear = String(new Date(t1).getUTCFullYear());
  ctx.fillText(lastYear, width - pad - ctx.measureText(lastYear).width, height - 6);
  canvas.hidden = false;
  const base = chartLocale(lang).historyLegend(
    points.length,
    formatNumber(summary.inclinationDeg.min, 3),
    formatNumber(summary.inclinationDeg.max, 3),
    formatNumber(summary.meanMotion.min, 4),
    formatNumber(summary.meanMotion.max, 4),
  );
  legend.textContent = base;
  return base;
}
