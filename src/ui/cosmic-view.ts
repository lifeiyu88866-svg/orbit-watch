import {
  COSMIC_DEEP_OBJECTS,
  COSMIC_EPOCH_ISO,
  COSMIC_LAYERS,
  COSMIC_STOPS,
  DEEP_SPACE_PROBES,
  LY_IN_AU,
  cosmicAUForSlider,
  cosmicDeepLabels,
  cosmicLabels,
  cosmicLogRadius,
  cosmicSliderForAU,
  formatCosmicDistance,
  icrsToGalacticDeg,
  outerSolarLabels,
  suggestedCosmicCameraFar,
  type CosmicLayerId,
  type CosmicObjectId,
  type CosmicStop,
  type OuterSolarScaleMode,
  type OuterSolarTargetId,
} from '../orbit/cosmic-scale';
import type { Cosmic3DApi } from '../scene/cosmic-3d';
import type { OuterSolar3DApi } from '../scene/outer-solar-3d';
import { createLazyLoader, createLocaleNotice, createRetryGate, resolveModuleExport } from './lazy-modules';
import type { Lang } from '../i18n';

export interface CosmicViewOptions {
  onInspectModel?: (id: 'jwst' | 'voyager1' | 'cassini' | 'parker' | 'juno' | 'osirisrex' | 'perseverance' | 'ingenuity') => void;
  retryLabel?: () => string;
}

export interface CosmicViewApi {
  localize(lang: Lang): void;
  select(stopId: CosmicStop['id']): void;
  destroy(): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const OUTER_TARGETS: readonly OuterSolarTargetId[] = ['jwst', 'kuiper', 'newhorizons', 'heliopause', 'voyager2', 'voyager1', 'oort'];

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

export function mountCosmicView(
  host: HTMLElement,
  initialLang: Lang,
  opts: CosmicViewOptions = {},
): CosmicViewApi {
  let lang: Lang = initialLang;
  let activeStop: CosmicStop = COSMIC_STOPS[0];
  let sliderValue = cosmicSliderForAU(activeStop.radiusAU);
  let activeOuterTarget: OuterSolarTargetId = 'heliopause';
  let scaleMode: OuterSolarScaleMode = 'log';
  let deepLayer: CosmicLayerId = 'milky-way';
  let deepScaleMode: OuterSolarScaleMode = 'log';
  let selectedDeepObj: CosmicObjectId | null = null;
  let destroyed = false;

  host.replaceChildren();
  host.className = 'cosmic-panel';

  const header = document.createElement('div');
  header.className = 'cosmic-head';
  const title = document.createElement('h3');
  const subtitle = document.createElement('p');
  header.append(title, subtitle);

  // Lazy-loaded 3D outer solar system extension (excluded from SW_ASSETS: 35)
  const outerSection = document.createElement('section');
  outerSection.className = 'cosmic-3d-section';
  const outerHead = document.createElement('div');
  outerHead.className = 'cosmic-3d-head';
  const outerTitle = document.createElement('h4');
  const modeGroup = document.createElement('div');
  modeGroup.className = 'cosmic-scale-toggle';
  modeGroup.setAttribute('role', 'group');
  const logBtn = document.createElement('button');
  logBtn.type = 'button';
  logBtn.className = 'ghost cosmic-mode-btn';
  logBtn.dataset.mode = 'log';
  const trueBtn = document.createElement('button');
  trueBtn.type = 'button';
  trueBtn.className = 'ghost cosmic-mode-btn';
  trueBtn.dataset.mode = 'true';
  modeGroup.append(logBtn, trueBtn);
  outerHead.append(outerTitle, modeGroup);

  const outerWrap = document.createElement('div');
  outerWrap.className = 'cosmic-3d-wrap';
  const outerNotice = createLocaleNotice('cosmic-3d-notice', () => ensureOuter3D(true));
  const outerStatus = document.createElement('p');
  outerStatus.className = 'cosmic-3d-desc';
  outerStatus.setAttribute('role', 'status');
  const outerHint = document.createElement('p');
  outerHint.className = 'cosmic-3d-hint';

  const outerChips = document.createElement('div');
  outerChips.className = 'cosmic-chips cosmic-3d-chips';
  outerChips.setAttribute('role', 'group');
  const outerButtons = new Map<OuterSolarTargetId, HTMLButtonElement>();
  for (const target of OUTER_TARGETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ghost cosmic-chip';
    btn.dataset.outer = target;
    btn.addEventListener('click', () => selectOuterTarget(target));
    outerChips.append(btn);
    outerButtons.set(target, btn);
  }

  const inspectBtn = document.createElement('button');
  inspectBtn.type = 'button';
  inspectBtn.className = 'ghost cosmic-inspect-btn';
  inspectBtn.hidden = true;
  inspectBtn.addEventListener('click', () => {
    const probe = DEEP_SPACE_PROBES.find((p) => p.id === activeOuterTarget);
    if (probe?.modelId) opts.onInspectModel?.(probe.modelId);
  });

  outerSection.append(outerHead, outerNotice.el, outerWrap, outerChips, outerStatus, inspectBtn, outerHint);

  const loadOuter3D = createLazyLoader<typeof import('../scene/outer-solar-3d')>(
    () => import('../scene/outer-solar-3d'),
  );
  const outerGate = createRetryGate();
  let outerApi: OuterSolar3DApi | null = null;
  let outerLoading = false;
  let outerNoWebgl = false;
  let outerToken = 0;

  function ensureOuter3D(retry = false) {
    if (outerApi || outerNoWebgl || outerLoading || destroyed) return;
    const retryText = opts.retryLabel?.() ?? 'Retry';
    if (outerGate.skip(retry)) {
      outerNotice.show(outerSolarLabels(lang).noWebgl, retryText);
      return;
    }
    outerLoading = true;
    const token = ++outerToken;
    outerNotice.setBusy(true);
    void loadOuter3D()
      .then((mod) => {
        const mountOuter = resolveModuleExport<typeof import('../scene/outer-solar-3d').mountOuterSolar3D>(
          mod,
          'mountOuterSolar3D',
        );
        if (!mountOuter) throw new Error('mountOuterSolar3D export missing');
        outerGate.ok();
        outerLoading = false;
        outerNotice.setBusy(false);
        if (destroyed || token !== outerToken) return;
        outerNotice.hide();
        outerApi = mountOuter(outerWrap, lang, {
          initialMode: scaleMode,
          onSelectTarget: (target) => {
            activeOuterTarget = target;
            paintOuter();
          },
          onUnavailable: () => {
            outerNoWebgl = true;
            outerWrap.hidden = true;
            paintOuter();
          },
        });
        if (outerApi) outerApi.focus(activeOuterTarget);
        paintOuter();
      })
      .catch(() => {
        outerGate.fail();
        outerLoading = false;
        outerNotice.setBusy(false);
        if (destroyed || token !== outerToken) return;
        outerNotice.show(outerSolarLabels(lang).noWebgl, opts.retryLabel?.() ?? 'Retry');
      });
  }

  function setScaleMode(next: OuterSolarScaleMode) {
    scaleMode = next;
    outerApi?.setScaleMode(next);
    paintOuter();
  }

  logBtn.addEventListener('click', () => setScaleMode('log'));
  trueBtn.addEventListener('click', () => setScaleMode('true'));

  function selectOuterTarget(target: OuterSolarTargetId) {
    activeOuterTarget = target;
    outerApi?.focus(target);
    if (target === 'kuiper' || target === 'newhorizons') select('pluto');
    else if (target === 'heliopause' || target === 'voyager2' || target === 'voyager1') select('heliopause');
    else if (target === 'oort') select('oort');
    paintOuter();
  }

  // Lazy-loaded Deep Cosmic 3D extension (Nearby Stars → Milky Way → Local Group → Observable Universe)
  const deepSection = document.createElement('section');
  deepSection.className = 'cosmic-3d-section cosmic-deep-section';
  const deepHead = document.createElement('div');
  deepHead.className = 'cosmic-3d-head';
  const deepTitle = document.createElement('h4');
  const deepModeGroup = document.createElement('div');
  deepModeGroup.className = 'cosmic-scale-toggle';
  deepModeGroup.setAttribute('role', 'group');
  const deepLogBtn = document.createElement('button');
  deepLogBtn.type = 'button';
  deepLogBtn.className = 'ghost cosmic-mode-btn';
  deepLogBtn.dataset.deepMode = 'log';
  const deepTrueBtn = document.createElement('button');
  deepTrueBtn.type = 'button';
  deepTrueBtn.className = 'ghost cosmic-mode-btn';
  deepTrueBtn.dataset.deepMode = 'true';
  deepModeGroup.append(deepLogBtn, deepTrueBtn);
  deepHead.append(deepTitle, deepModeGroup);

  const deepLayerTabs = document.createElement('div');
  deepLayerTabs.className = 'cosmic-chips cosmic-layer-tabs';
  deepLayerTabs.setAttribute('role', 'group');
  const deepLayerButtons = new Map<CosmicLayerId, HTMLButtonElement>();
  for (const layerId of COSMIC_LAYERS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ghost cosmic-chip';
    btn.dataset.layer = layerId;
    btn.addEventListener('click', () => {
      deepLayer = layerId;
      selectedDeepObj = null;
      deepApi?.setLayer(layerId);
      if (layerId === 'stars') select('proxima');
      else if (layerId === 'milky-way') select('milky-way');
      else if (layerId === 'local-group') select('andromeda');
      else select('observable-universe');
      paintDeep();
    });
    deepLayerTabs.append(btn);
    deepLayerButtons.set(layerId, btn);
  }

  const deepWrap = document.createElement('div');
  deepWrap.className = 'cosmic-3d-wrap';
  const deepNotice = createLocaleNotice('cosmic-deep-notice', () => ensureDeep3D(true));
  const deepStatus = document.createElement('p');
  deepStatus.className = 'cosmic-3d-desc';
  deepStatus.setAttribute('role', 'status');
  const deepTelemetry = document.createElement('div');
  deepTelemetry.className = 'cosmic-telemetry';
  deepTelemetry.setAttribute('role', 'region');
  deepTelemetry.setAttribute('aria-live', 'polite');
  const telHead = document.createElement('div');
  telHead.className = 'cosmic-telemetry-head';
  const telName = document.createElement('strong');
  const telReset = document.createElement('button');
  telReset.type = 'button';
  telReset.className = 'ghost cosmic-telemetry-reset';
  telReset.addEventListener('click', () => {
    selectedDeepObj = null;
    deepApi?.focus(null);
    paintDeep();
  });
  telHead.append(telName, telReset);
  const telGrid = document.createElement('dl');
  telGrid.className = 'cosmic-telemetry-grid';
  const telFact = document.createElement('p');
  telFact.className = 'cosmic-telemetry-fact';
  const telMicro = document.createElement('p');
  telMicro.className = 'cosmic-telemetry-micro';
  deepTelemetry.append(telHead, telGrid, telFact, telMicro);
  const deepHint = document.createElement('p');
  deepHint.className = 'cosmic-3d-hint';
  deepSection.append(deepHead, deepLayerTabs, deepNotice.el, deepWrap, deepStatus, deepTelemetry, deepHint);

  const loadDeep3D = createLazyLoader<typeof import('../scene/cosmic-3d')>(
    () => import('../scene/cosmic-3d'),
  );
  const deepGate = createRetryGate();
  let deepApi: Cosmic3DApi | null = null;
  let deepLoading = false;
  let deepNoWebgl = false;
  let deepToken = 0;

  function ensureDeep3D(retry = false) {
    if (deepApi || deepNoWebgl || deepLoading || destroyed) return;
    const retryText = opts.retryLabel?.() ?? 'Retry';
    if (deepGate.skip(retry)) {
      deepNotice.show(cosmicDeepLabels(lang).noWebgl, retryText);
      return;
    }
    deepLoading = true;
    const token = ++deepToken;
    deepNotice.setBusy(true);
    void loadDeep3D()
      .then((mod) => {
        const mountDeep = resolveModuleExport<typeof import('../scene/cosmic-3d').mountCosmic3D>(
          mod,
          'mountCosmic3D',
        );
        if (!mountDeep) throw new Error('mountCosmic3D export missing');
        deepGate.ok();
        deepLoading = false;
        deepNotice.setBusy(false);
        if (destroyed || token !== deepToken) return;
        deepNotice.hide();
        deepApi = mountDeep(deepWrap, lang, {
          initialLayer: deepLayer,
          initialMode: deepScaleMode,
          onSelectObject: (id) => {
            selectedDeepObj = id;
            paintDeep();
          },
          onUnavailable: () => {
            deepNoWebgl = true;
            deepWrap.hidden = true;
            paintDeep();
          },
        });
        paintDeep();
      })
      .catch(() => {
        deepGate.fail();
        deepLoading = false;
        deepNotice.setBusy(false);
        if (destroyed || token !== deepToken) return;
        deepNotice.show(cosmicDeepLabels(lang).noWebgl, opts.retryLabel?.() ?? 'Retry');
      });
  }

  const setDeepScaleMode = (next: OuterSolarScaleMode) => {
    deepScaleMode = next;
    selectedDeepObj = null;
    deepApi?.setScaleMode(next);
    paintDeep();
  };
  deepLogBtn.addEventListener('click', () => setDeepScaleMode('log'));
  deepTrueBtn.addEventListener('click', () => setDeepScaleMode('true'));

  function paintDeep() {
    const l = cosmicDeepLabels(lang);
    deepTitle.textContent = l.title;
    deepModeGroup.setAttribute('aria-label', l.title);
    deepLayerTabs.setAttribute('aria-label', l.title);
    deepLogBtn.textContent = l.scaleLog;
    deepLogBtn.setAttribute('aria-pressed', String(deepScaleMode === 'log'));
    deepTrueBtn.textContent = l.scaleTrue;
    deepTrueBtn.setAttribute('aria-pressed', String(deepScaleMode === 'true'));
    for (const layerId of COSMIC_LAYERS) {
      const btn = deepLayerButtons.get(layerId)!;
      btn.textContent = l.layers[layerId];
      btn.setAttribute('aria-pressed', String(layerId === deepLayer));
    }
    deepStatus.textContent = deepNoWebgl ? l.noWebgl : l.layerDescs[deepLayer];
    deepHint.textContent = deepScaleMode === 'true' ? l.hintTrue : l.hintLog;
    deepTelemetry.setAttribute('aria-label', l.title);
    telReset.textContent = l.telemetry.resetView;
    const showMicro = deepLayer === 'observable' && deepScaleMode === 'true';
    telMicro.hidden = !showMicro;
    if (showMicro) telMicro.textContent = l.telemetry.microScaleNote;
    const selItem = selectedDeepObj ? COSMIC_DEEP_OBJECTS.find((o) => o.id === selectedDeepObj) : null;
    if (!selItem) {
      telName.textContent = l.layers[deepLayer];
      telReset.hidden = true;
      telGrid.hidden = true;
      telFact.textContent = l.telemetry.selectPrompt;
    } else {
      const fmtDist = selItem.distLy > 0
        ? formatCosmicDistance(selItem.distLy * LY_IN_AU, lang)
        : { primary: '0', parsec: '0' };
      const gal = icrsToGalacticDeg(selItem.raDeg, selItem.decDeg);
      const numFmt = new Intl.NumberFormat(cosmicLabels(lang).locale, { maximumFractionDigits: 2 });
      const signed = (v: number) => `${v >= 0 ? '+' : ''}${numFmt.format(v)}°`;
      telName.textContent = l.objects[selItem.id];
      telReset.hidden = false;
      telGrid.hidden = false;
      const makeRow = (k: string, v: string) => {
        const wrap = document.createElement('div');
        const dt = document.createElement('dt');
        dt.textContent = k;
        const dd = document.createElement('dd');
        dd.textContent = v;
        wrap.append(dt, dd);
        return wrap;
      };
      telGrid.replaceChildren(
        makeRow(l.telemetry.distLabel, selItem.distLy > 0 ? `${fmtDist.primary} (${fmtDist.parsec})` : '0 AU (Origin)'),
        makeRow(l.telemetry.icrsLabel, `${numFmt.format(selItem.raDeg)}° / ${signed(selItem.decDeg)}`),
        makeRow(l.telemetry.galacticLabel, `${numFmt.format(gal.lDeg)}° / ${signed(gal.bDeg)}`),
        makeRow(l.telemetry.layerLabel, l.layers[selItem.layer]),
      );
      telFact.textContent = l.facts[selItem.id];
    }
    if (!deepNotice.el.hidden) deepNotice.show(l.noWebgl, opts.retryLabel?.() ?? 'Retry');
    deepApi?.localize(lang);
  }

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

  host.append(header, outerSection, deepSection, stage, control, chips, note);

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

  function paintOuter() {
    const l = outerSolarLabels(lang);
    outerTitle.textContent = l.sectionTitle;
    outerChips.setAttribute('aria-label', l.sectionTitle);
    modeGroup.setAttribute('aria-label', l.sectionTitle);
    logBtn.textContent = l.scaleLog;
    logBtn.setAttribute('aria-pressed', String(scaleMode === 'log'));
    trueBtn.textContent = l.scaleTrue;
    trueBtn.setAttribute('aria-pressed', String(scaleMode === 'true'));
    outerStatus.textContent = outerNoWebgl ? l.noWebgl : l.descs[activeOuterTarget];
    outerHint.textContent = scaleMode === 'true'
      ? `${l.scaleTrueHint} · ${l.epochLabel}`
      : `${l.dragHint} · ${l.epochLabel}`;
    outerHint.dataset.epoch = COSMIC_EPOCH_ISO;

    for (const target of OUTER_TARGETS) {
      const btn = outerButtons.get(target)!;
      const probe = DEEP_SPACE_PROBES.find((p) => p.id === target);
      const distText = probe ? ` · ${formatCosmicDistance(probe.radiusAU, lang).primary}` : '';
      btn.textContent = `${l.targets[target]}${distText}`;
      btn.setAttribute('aria-pressed', String(target === activeOuterTarget));
    }

    const activeProbe = DEEP_SPACE_PROBES.find((p) => p.id === activeOuterTarget);
    const modelId = activeProbe?.modelId;
    inspectBtn.hidden = !modelId || !opts.onInspectModel;
    if (modelId) inspectBtn.textContent = `${l.inspectModel}: ${l.targets[modelId]}`;
    if (!outerNotice.el.hidden) outerNotice.show(l.noWebgl, opts.retryLabel?.() ?? 'Retry');
    outerApi?.localize(lang);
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
    paintOuter();
    paintDeep();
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
  ensureOuter3D(false);
  ensureDeep3D(false);

  return {
    localize(nextLang: Lang) {
      lang = nextLang;
      paint();
    },
    select,
    destroy() {
      destroyed = true;
      outerToken += 1;
      deepToken += 1;
      outerApi?.dispose();
      outerApi = null;
      deepApi?.dispose();
      deepApi = null;
      host.replaceChildren();
    },
  };
}
