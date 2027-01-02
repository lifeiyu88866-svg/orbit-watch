import {
  COSMIC_STOPS,
  cosmicAUForSlider,
  cosmicLabels,
  cosmicLogRadius,
  cosmicSliderForAU,
  formatCosmicDistance,
  suggestedCosmicCameraFar,
  type CosmicStop,
} from '../orbit/cosmic-scale';
import type { Lang } from '../i18n';

export interface CosmicViewApi {
  localize(lang: Lang): void;
  select(stopId: CosmicStop['id']): void;
  destroy(): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

export function mountCosmicView(host: HTMLElement, initialLang: Lang): CosmicViewApi {
  let lang: Lang = initialLang;
  let activeStop: CosmicStop = COSMIC_STOPS[0];
  let sliderValue = cosmicSliderForAU(activeStop.radiusAU);

  host.replaceChildren();
  host.className = 'cosmic-panel';

  const header = document.createElement('div');
  header.className = 'cosmic-head';
  const title = document.createElement('h3');
  const subtitle = document.createElement('p');
  header.append(title, subtitle);

  const stage = document.createElement('div');
  stage.className = 'cosmic-stage';
  const svg = svgEl('svg', { viewBox: '0 0 280 280', role: 'img', 'aria-label': 'Cosmic scale map' });
  svg.classList.add('cosmic-map');

  // Subtle concentric background shells for every landmark stop
  const ringNodes = new Map<CosmicStop['id'], SVGCircleElement>();
  const dotNodes = new Map<CosmicStop['id'], SVGCircleElement>();
  const cx = 140;
  const cy = 140;
  const maxR = 122;

  for (let i = 0; i < COSMIC_STOPS.length; i++) {
    const stop = COSMIC_STOPS[i];
    const r = 10 + (cosmicLogRadius(stop.radiusAU, 100) / 100) * (maxR - 10);
    const ring = svgEl('circle', {
      cx: String(cx), cy: String(cy), r: r.toFixed(1),
      fill: 'none', stroke: stop.color, 'stroke-opacity': '0.32', 'stroke-width': '1',
      'stroke-dasharray': stop.tier === 'cosmic' ? '4 3' : '',
    });
    svg.append(ring);
    ringNodes.set(stop.id, ring);

    const angle = (-Math.PI / 2) + (i * 0.72);
    const dot = svgEl('circle', {
      cx: (cx + Math.cos(angle) * r).toFixed(1),
      cy: (cy + Math.sin(angle) * r).toFixed(1),
      r: '4', fill: stop.color, stroke: '#061120', 'stroke-width': '1.2',
    });
    svg.append(dot);
    dotNodes.set(stop.id, dot);
  }

  // Sun/origin marker + active dynamic radius ring
  svg.append(svgEl('circle', { cx: String(cx), cy: String(cy), r: '3.5', fill: '#ffd88a' }));
  const cursorRing = svgEl('circle', {
    cx: String(cx), cy: String(cy), r: '20',
    fill: '#6aefff', 'fill-opacity': '0.07',
    stroke: '#6aefff', 'stroke-width': '2',
  });
  svg.append(cursorRing);
  stage.append(svg);

  const readout = document.createElement('div');
  readout.className = 'cosmic-readout';
  readout.setAttribute('role', 'status');
  const distPrimary = document.createElement('strong');
  const distParsec = document.createElement('span');
  const farLine = document.createElement('small');
  const stopName = document.createElement('p');
  stopName.className = 'cosmic-stop-name';
  const stopDesc = document.createElement('p');
  stopDesc.className = 'cosmic-stop-desc';
  readout.append(distPrimary, distParsec, stopName, stopDesc, farLine);
  stage.append(readout);

  const control = document.createElement('label');
  control.className = 'cosmic-slider-wrap';
  const sliderText = document.createElement('span');
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.id = 'cosmic-slider';
  slider.min = '0';
  slider.max = '100';
  slider.step = '0.2';
  slider.value = sliderValue.toFixed(1);
  control.append(sliderText, slider);

  const chips = document.createElement('div');
  chips.className = 'cosmic-chips';
  chips.setAttribute('role', 'group');
  const chipButtons = new Map<CosmicStop['id'], HTMLButtonElement>();
  for (const stop of COSMIC_STOPS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ghost cosmic-chip';
    btn.dataset.stop = stop.id;
    btn.style.setProperty('--stop-color', stop.color);
    btn.addEventListener('click', () => select(stop.id));
    chips.append(btn);
    chipButtons.set(stop.id, btn);
  }

  const note = document.createElement('p');
  note.className = 'cosmic-note';

  host.append(header, stage, control, chips, note);

  function nearestStop(au: number): CosmicStop {
    const target = cosmicSliderForAU(au);
    let best = COSMIC_STOPS[0];
    let bestDiff = Infinity;
    for (const s of COSMIC_STOPS) {
      const diff = Math.abs(cosmicSliderForAU(s.radiusAU) - target);
      if (diff < bestDiff) { bestDiff = diff; best = s; }
    }
    return best;
  }

  function paint() {
    const labels = cosmicLabels(lang);
    const au = cosmicAUForSlider(sliderValue);
    const dist = formatCosmicDistance(au, lang);
    const sceneR = cosmicLogRadius(au, 100);
    const far = suggestedCosmicCameraFar(sceneR);
    const drawR = 10 + (sceneR / 100) * (maxR - 10);

    title.textContent = labels.title;
    subtitle.textContent = labels.subtitle;
    sliderText.textContent = labels.sliderLabel;
    slider.setAttribute('aria-label', labels.sliderLabel);
    svg.setAttribute('aria-label', `${labels.title} — ${dist.primary}`);
    chips.setAttribute('aria-label', labels.title);
    cursorRing.setAttribute('r', drawR.toFixed(1));

    distPrimary.textContent = dist.primary;
    distParsec.textContent = ` (${dist.parsec})`;
    stopName.textContent = labels.stops[activeStop.id].name;
    stopDesc.textContent = labels.stops[activeStop.id].desc;
    farLine.textContent = `${labels.farHint}: ${far}`;
    note.textContent = `${labels.solarLimit} ${labels.scaleNote}`;

    for (const stop of COSMIC_STOPS) {
      const isCurrent = stop.id === activeStop.id;
      const btn = chipButtons.get(stop.id)!;
      const stopDist = formatCosmicDistance(stop.radiusAU, lang).primary;
      btn.textContent = `${labels.stops[stop.id].name} · ${stopDist}`;
      btn.setAttribute('aria-pressed', String(isCurrent));
      ringNodes.get(stop.id)!.setAttribute('stroke-opacity', isCurrent ? '0.92' : '0.28');
      ringNodes.get(stop.id)!.setAttribute('stroke-width', isCurrent ? '1.8' : '1');
      dotNodes.get(stop.id)!.setAttribute('r', isCurrent ? '6' : '3.8');
    }
  }

  function select(stopId: CosmicStop['id']) {
    const found = COSMIC_STOPS.find((s) => s.id === stopId);
    if (!found) return;
    activeStop = found;
    sliderValue = cosmicSliderForAU(found.radiusAU);
    slider.value = sliderValue.toFixed(1);
    paint();
  }

  slider.addEventListener('input', () => {
    sliderValue = Number(slider.value);
    activeStop = nearestStop(cosmicAUForSlider(sliderValue));
    paint();
  });

  paint();
  return {
    localize(nextLang: Lang) {
      lang = nextLang;
      paint();
    },
    select,
    destroy() {
      host.replaceChildren();
    },
  };
}
