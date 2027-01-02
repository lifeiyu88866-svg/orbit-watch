import type { Lang } from '../i18n';
import { skyPointXY, skySegments, type SkyTrack, type SkyTrackPoint } from '../orbit/sky';

type Coordinates = { x: number; y: number };
const ns = 'http://www.w3.org/2000/svg';
const centre = 140, radius = 113;

const SKY_FIG_TEXT: Record<string, string> = {
  en: 'Satellite path: north up, east right, zenith at the center|N E S W|Follow the arrow.|Follow the route from the circle to the square.|North is up, east is right, the rim is the horizon, and the center is overhead.|el.|Rises above 10°|Chart start|Highest point|Drops below 10°|Chart end|Solid: sunlit satellite while the site is dark. Dashed: unfavorable lighting, not a cloud report.',
  zh: '卫星天空路线图，北上东右，中心是头顶|北 东 南 西|沿箭头追踪。|沿圆点到方块的方向追踪。|北上东右，外圈是地平线，圆心是头顶。|仰角|升到 10°|图示起点|最高点|降到 10°|图示结束|实线：卫星受日照且当地较暗。虚线：光照不合适；不代表有无云层。',
  ja: '衛星の空の軌跡：北が上・東が右・中心が天頂|北 東 南 西|矢印に沿って追います。|丸から四角の順に追います。|北が上、東が右、外周が地平線、中心が天頂です。|仰角|10°を超える|図の開始|最高点|10°を下回る|図の終了|実線：衛星は日照下で現地は暗い。破線：照明条件が不向き（雲の有無ではない）。',
  ko: '위성 하늘 경로: 위쪽 북, 오른쪽 동, 중앙 천정|북 동 남 서|화살표를 따라가세요.|원에서 사각형 방향으로 따라가세요.|위쪽이 북, 오른쪽이 동, 바깥 원이 지평선, 중앙이 천정입니다.|고도|10° 이상 상승|차트 시작|최고점|10° 미만 하강|차트 종료|실선: 관측지가 어두울 때 햇빛 받는 위성. 점선: 조명 불리(구름 여부 아님).',
  ru: 'Траектория спутника: север сверху, восток справа, центр — зенит|С В Ю З|Следуйте по стрелке.|Следуйте от круга к квадрату.|Север сверху, восток справа, внешний круг — горизонт, центр — зенит.|выс.|Выход выше 10°|Начало схемы|Максимум|Уход ниже 10°|Конец схемы|Сплошная: освещённый спутник при тёмном небе. Пунктир: неудачный свет (не облачность).',
  es: 'Ruta del satélite: norte arriba, este derecha, cenit al centro|N E S O|Sigue la flecha.|Sigue la ruta del círculo al cuadrado.|Norte arriba, este derecha, el borde es el horizonte y el centro es el cenit.|elev.|Sube de 10°|Inicio gráfico|Punto más alto|Baja de 10°|Fin gráfico|Continua: satélite iluminado con cielo oscuro. Discontinua: luz desfavorable (no indica nubes).',
  pt: 'Trajetória do satélite: norte acima, leste à direita, zênite ao centro|N L S O|Siga a seta.|Siga o trajeto do círculo ao quadrado.|Norte acima, leste à direita, a borda é o horizonte e o centro é o zênite.|elev.|Sobe acima de 10°|Início gráfico|Ponto mais alto|Desce abaixo de 10°|Fim gráfico|Contínua: satélite iluminado com céu escuro. Tracejada: luz desfavorável (não indica nuvens).',
  fr: 'Trajectoire du satellite : nord en haut, est à droite, zénith au centre|N E S O|Suivez la flèche.|Suivez le tracé du cercle au carré.|Nord en haut, est à droite, le bord est l’horizon et le centre le zénith.|haut.|Monte au-dessus de 10°|Début tracé|Point culminant|Descend sous 10°|Fin tracé|Continu : satellite éclairé et nuit locale. Pointillé : éclairage défavorable (sans info nuages).',
};

export function skyFigureLabels(lang: string) {
  const p = (SKY_FIG_TEXT[lang] ?? SKY_FIG_TEXT.en).split('|');
  const sep = lang === 'zh' || lang === 'ja' ? '' : ' ';
  return {
    ariaLabel: p[0],
    cardinals: p[1].split(' '),
    arrowKey: `${p[2]}${sep}${p[4]}`,
    circleKey: `${p[3]}${sep}${p[4]}`,
    elevation: p[5],
    rises: p[6],
    chartStart: p[7],
    highest: p[8],
    drops: p[9],
    chartEnd: p[10],
    legend: p[11],
  };
}

function node<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) {
  const item = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attrs)) item.setAttribute(key, String(value));
  return item;
}
const polar = (p: SkyTrackPoint) => skyPointXY(p.azDeg, p.elDeg, centre, centre, radius);
const loc = (az: number, el: number) => skyPointXY(az, el, centre, centre, radius);

export function skyRoutePointer(figure: HTMLElement, point: SkyTrackPoint | null) {
  const svg = figure.querySelector('svg');
  if (!svg) return;
  let cursor = svg.querySelector('.sky-pointer');
  if (!point) { cursor?.remove(); return; }
  if (!cursor) {
    cursor = node('g', { class: 'sky-pointer', 'aria-hidden': 'true' });
    cursor.append(node('circle', { r: 8.5 }), node('circle', { r: 1.8 }));
    svg.append(cursor);
  }
  const { x, y } = polar(point);
  cursor.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
}

export function skyRouteFigure(track: SkyTrack, lang: Lang, clock: (ms: number) => string, direction: (deg: number) => string) {
  const s = skyFigureLabels(lang);
  const figure = document.createElement('figure');
  figure.className = 'tonight-route-figure';
  const svg = node('svg', { viewBox: '0 0 280 280', role: 'img',
    'aria-label': s.ariaLabel });
  for (const altitude of [0, 10, 30, 60]) {
    svg.append(node('circle',{ cx:centre, cy:centre, r:radius*(1-altitude/90),
      class: altitude === 0 ? 'sky-horizon' : altitude === 10 ? 'sky-threshold' : 'sky-gridline' }));
    if (altitude >= 30) {
      const tag = node('text', { x:centre+5, y:loc(0,altitude).y-4, class:'sky-angle' });
      tag.textContent = `${altitude}°`;
      svg.append(tag);
    }
  }
  const marks = s.cardinals;
  for (let i = 0; i < 4; i++) {
    const az = i * 90, rim = loc(az,0);
    svg.append(node('line',{x1:centre,y1:centre,x2:rim.x,y2:rim.y,class:'sky-gridline'}));
    const labelX = centre + (rim.x - centre) * 1.115;
    const labelY = centre + (rim.y - centre) * 1.115;
    const label = node('text',{x:labelX,y:labelY,class:'sky-cardinal'});
    label.textContent=marks[i];
    svg.append(label);
  }
  svg.append(node('circle',{cx:centre,cy:centre,r:3,class:'sky-zenith'}));

  const segments = skySegments(track.samples);
  // Render a single path per lighting class. Separate subpaths prevent bridging gaps.
  const points = (p: Coordinates) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
  for (const favorable of [false,true]) {
    const matching = segments.filter(segment => segment.favorable === favorable);
    // Keep contiguous strokes as one subpath, so dash patterns remain meaningful.
    const runs: { end: number; stroke: string }[] = [];
    for (const {from,to} of matching) {
      const previous = runs.at(-1);
      if (previous?.end === from.tMs) { previous.stroke += `L${points(polar(to))}`; previous.end=to.tMs; }
      else runs.push({end:to.tMs,stroke:`M${points(polar(from))}L${points(polar(to))}`});
    }
    if (runs.length) svg.append(node('path',{d:runs.map(r => r.stroke).join(' '),class:favorable?'sky-good':'sky-dim'}));
  }

  const a = polar(track.start), b = polar(track.end), peak = polar(track.peak);
  // Point in chronological direction using a chord spanning nearby samples;
  // individual adjacent points can be less than a pixel apart.
  const samples = track.samples;
  const span = Math.max(2, Math.floor(samples.length / 12));
  let showArrow = false;
  for (const fraction of [.69, .80, .30, .55]) {
    const index = Math.floor((samples.length - 1) * fraction);
    const startArrow = samples[index - span], endArrow = samples[index + span];
    if (!startArrow || !endArrow || !samples.slice(index-span,index+span+1).every(Boolean)) continue;
    const p = polar(startArrow), q = polar(endArrow);
    const dx=q.x-p.x, dy=q.y-p.y, len=Math.hypot(dx,dy);
    const x=(p.x+q.x)/2, y=(p.y+q.y)/2;
    if (len <= 9 || [a,b,peak].some(marker => Math.hypot(x-marker.x,y-marker.y) < 16)) continue;
    const ux=dx/len, uy=dy/len;
    svg.append(node('polygon',{class:'sky-arrow',points:`${x+7*ux},${y+7*uy} ${x-6*ux-4*uy},${y-6*uy+4*ux} ${x-6*ux+4*uy},${y-6*uy-4*ux}`}));
    showArrow = true;
    break;
  }
  svg.append(node('circle',{cx:a.x,cy:a.y,r:5,class:'sky-start'}));
  svg.append(node('rect',{x:b.x-4,y:b.y-4,width:8,height:8,rx:1,class:'sky-end'}));
  svg.append(node('circle',{cx:peak.x,cy:peak.y,r:5,class:'sky-peak'}));
  figure.append(svg);

  const body = document.createElement('figcaption');
  const key = document.createElement('p');
  key.className = 'sky-key';
  key.textContent = showArrow ? s.arrowKey : s.circleKey;
  const timings = document.createElement('ol');
  const row = (p: SkyTrackPoint, label: string, kind: string) => {
    const item = document.createElement('li');
    item.className = kind;
    const strong = document.createElement('strong');
    strong.textContent = label;
    const detail = document.createElement('span');
    detail.textContent = `${clock(p.tMs)} · ${direction(p.azDeg)} · ${s.elevation} ${Math.round(p.elDeg)}°`;
    item.append(strong,detail);
    return item;
  };
  timings.append(
    row(track.start, track.startsAtThreshold ? s.rises : s.chartStart, 'sky-start-label'),
    row(track.peak, s.highest, 'sky-peak-label'),
    row(track.end, track.endsAtThreshold ? s.drops : s.chartEnd, 'sky-end-label'),
  );
  const legend = document.createElement('p');
  legend.className = 'sky-key';
  legend.textContent = s.legend;
  body.append(key,timings,legend);
  figure.append(body);
  return figure;
}
