import type { Lang } from '../i18n';
import { skyPointXY, skySegments, type SkyTrack, type SkyTrackPoint } from '../orbit/sky';
import { tonightLocalePack } from './tonight-i18n';

type Coordinates = { x: number; y: number };
const ns = 'http://www.w3.org/2000/svg';
const centre = 140, radius = 113;

export function skyFigureLabels(lang: string) {
  const { lang: resolved, pack } = tonightLocalePack(lang);
  const p = pack.skyUi.split('|');
  const sep = resolved === 'zh' || resolved === 'ja' ? '' : ' ';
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
