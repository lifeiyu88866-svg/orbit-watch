import type { City } from '../types';
import type { Lang } from '../i18n';
import type { PlanInputItem, RunPlanOptions } from '../orbit/plan-run';
import type { PassForecast } from '../orbit/passes';
import { passesToIcs, type CalendarSite } from '../orbit/ics';
import { compassIndex, matchTonightTargets, tonightRows, tonightWindow, type TonightPass } from '../orbit/tonight';
import type { SkyTrack } from '../orbit/sky';
import type { SkyTrackPoint } from '../orbit/sky';
import type { mountFieldGuide } from './field-guide';
import { createLazyLoader, createRetryGate } from './lazy-modules';
import { mountTonightWeather, type ForecastCity } from './tonight-weather';
import { mountObservingList } from './observing-list';
import { matchRefreshedPass, savedCheckWindow, type SavedPlace } from '../orbit/observing-list';
import { skyRouteFigure } from './tonight-sky';
import { readJsonStorage, triggerBlobDownload, writeStorage } from './format';
import {
  ensureTonightLanguage,
  isTonightLanguageLoaded,
  tonightLanguageFailed,
  tonightLocaleFallbackNotice,
  tonightLocalePack,
} from './tonight-i18n';

interface Site extends CalendarSite { tz: string | null }
interface Hooks {
  language(): Lang;
  place(): Site | null;
  weatherCity(): ForecastCity | null;
  search(query: string): City[] | null;
  choose(city: City): void;
  entries(): readonly PlanInputItem[];
  current(): number;
  forecast(item: PlanInputItem, options: RunPlanOptions): Promise<PassForecast>;
  track(row: TonightPass, place: Site, window: { startMs: number; endMs: number }): SkyTrack | null;
  point(row: TonightPass, place: Site, at: number): SkyTrackPoint | null;
  preview(id: number, at: number, place: Site): void;
}
type Target = Pick<PlanInputItem, 'noradId' | 'name'>;
const STARTERS = [
  25544, 48274, 20580,
] as const;
const CITY_KEYS = ['Singapore', 'Beijing', 'Tokyo', 'London'] as const;
const CITY_KEY = 'orbit-watch-tonight-city-v1';

export function formatDirection(lang: string, degrees: number): string {
  const names = tonightLocalePack(lang).pack.compass.split(' ');
  return `${names[compassIndex(degrees)]} ${((Math.round(degrees) % 360) + 360) % 360}°`;
}

export function tonightLabels(lang: string) {
  const { pack } = tonightLocalePack(lang);
  const p = pack.tonightUi.split('|');
  return {
    locale: pack.locale,
    compass: pack.compass.split(' '),
    starters: pack.starters,
    cities: pack.cities,
    savedNotice: p[0], popular: p[1], cloudFmt: p[2], customSite: p[3],
    noTz: p[4], noCity: p[5], loadingCatalog: p[6], noElements: p[7], calculating: p[8], windowError: p[9],
    checkedFmt: p[10], failedFmt: p[11], noMatchLight: p[12], showOther: p[13], noQualifying: p[14], predictFail: p[15],
    skyPath: p[16], shortPath: p[17], stale: p[18], goodLight: p[19], badLight: p[20], el: p[21],
    inProgress: p[22], passWindow: p[23], elements: p[24], noCloudNear: p[25], fieldGuide: p[26],
    saved: p[27], savePass: p[28], savedNote: p[29], listFull: p[30], storageFail: p[31],
    previewGlobe: p[32], downloadIcs: p[33], title: p[34], current: p[35], intro: p[36],
    cityLabel: p[37], cityPh: p[38], targetLabel: p[39], targetPh: p[40], findCity: p[41], findSat: p[42],
    closeAria: p[43], goodLightOnly: p[44], sort: p[45], earliest: p[46], highest: p[47], leastCloud: p[48],
    resultsAria: p[49], note: p[50], cityLoading: p[51], cityNoMatch: p[52], satNoMatch: p[53],
    guideOffline: p[54], guideRetry: p[55],
  };
}

export function mountTonight(hooks: Hooks) {
  const el = <T extends HTMLElement>(id: string) => document.getElementById(`tonight-${id}`) as T;
  const open = el<HTMLButtonElement>('open');
  const shortcut = el<HTMLButtonElement>('current');
  const dialog = el<HTMLDialogElement>('dialog');
  type FieldGuideApi = ReturnType<typeof mountFieldGuide>;
  type FieldGuideSession = Parameters<FieldGuideApi['open']>[0];
  const loadFieldGuide = createLazyLoader(() => import('./field-guide'));
  const guideGate = createRetryGate();
  let guideApi: FieldGuideApi | null = null;
  let guideToken = 0;
  let guideLoading = false;
  let pendingGuideSession: FieldGuideSession | null = null;
  const weather = mountTonightWeather({ language:hooks.language, city:hooks.weatherCity, changed:render });
  const plans = mountObservingList({
    language:hooks.language, locationLabel:label=>placeLabel(label), direction:angle=>direction(angle),
    targetLabel: (item) => {
      const name = targetName(item);
      return name === item.name ? name : `${name} · ${item.name}`;
    },
    catalogAvailable: () => hooks.entries().length > 0,
    async recheck(item) {
      const satellite = hooks.entries().find(entry => entry.noradId === item.noradId);
      if (!satellite) return null;
      const window = savedCheckWindow(item);
      const prediction = await hooks.forecast(satellite,{
        observer:{latDeg:item.place.lat,lonDeg:item.place.lon,heightKm:item.place.heightKm},observerLabel:item.place.label,
        startMs:window.startMs,windowHours:(window.endMs-window.startMs)/3_600_000,mode:'sky',minElevationDeg:10,radiusKm:0,
      });
      const pass = prediction.ok ? matchRefreshedPass(item,prediction.passes,Date.now()) : null;
      return pass ? {row:{noradId:item.noradId,name:satellite.name,epochMs:satellite.epochMs,origin:satellite.origin,pass},window} : null;
    },
    guide(item, refreshed, button, resolveOpener) {
      const zone=item.place.tz, old=clock(item.peakMs,zone,true), next=clock(refreshed.row.pass.culminationMs,zone,true);
      const notice=labels().savedNotice.replace('{old}', old).replace('{next}', next);
      openField(refreshed.row,item.place,zone,refreshed.window,button,null,notice,resolveOpener);
    },
    changed() { if (dialog.open) render(); },
    browse(from) {
      if (dialog.open) query.focus({preventScroll:true});
      else show(from,false);
    },
  });
  const city = el<HTMLInputElement>('city');
  const query = el<HTMLInputElement>('target-query');
  const cityResults = el('choices');
  const targetResults = el('target-choices');
  const placeLine = el('place');
  const status = el('status');
  const results = el('results');
  const visible = el<HTMLInputElement>('visible');
  const order = el<HTMLSelectElement>('order');
  let serial = 0;
  let picked: number | null = null;
  let opener: HTMLElement = open;
  let handingOff = false;
  let waitingForCatalog = false;
  let waitingForCities = false;
  let idleStatusKey: 'no-city' | 'no-tz' | 'loading-catalog' | 'no-elements' | 'calculating' | 'window-error' | null = null;
  let completed: { place: Site; zone: string; window: ReturnType<typeof tonightWindow>; rows: TonightPass[];
    count: number; failed: number } | null = null;
  let expandedRouteId: string | null = null;
  let localeToken = 0;

  const localeNotice = document.createElement('div');
  localeNotice.id = 'tonight-locale-notice';
  localeNotice.className = 'locale-notice';
  localeNotice.hidden = true;
  const localeNoticeText = document.createElement('span');
  localeNoticeText.setAttribute('role', 'status');
  const localeRetryBtn = document.createElement('button');
  localeRetryBtn.type = 'button';
  localeRetryBtn.className = 'ghost';
  localeRetryBtn.setAttribute('aria-disabled', 'false');
  localeRetryBtn.addEventListener('click', () => {
    if (localeRetryBtn.getAttribute('aria-disabled') === 'true') return;
    syncTonightLocale(true);
  });
  localeNotice.append(localeNoticeText, ' ', localeRetryBtn);
  el('intro').after(localeNotice);

  const guideNotice = document.createElement('div');
  guideNotice.id = 'tonight-guide-notice';
  guideNotice.className = 'locale-notice';
  guideNotice.hidden = true;
  const guideNoticeText = document.createElement('span');
  guideNoticeText.setAttribute('role', 'status');
  const guideRetryBtn = document.createElement('button');
  guideRetryBtn.type = 'button';
  guideRetryBtn.className = 'ghost';
  guideRetryBtn.setAttribute('aria-disabled', 'false');
  guideRetryBtn.addEventListener('click', () => {
    if (guideRetryBtn.getAttribute('aria-disabled') === 'true' || !pendingGuideSession) return;
    openGuide(pendingGuideSession, true);
  });
  guideNotice.append(guideNoticeText, ' ', guideRetryBtn);
  localeNotice.after(guideNotice);
  function paintGuideNotice() {
    const s = tonightLabels(hooks.language());
    guideNoticeText.textContent = s.guideOffline;
    guideRetryBtn.textContent = s.guideRetry;
  }
  paintGuideNotice();

  function openGuide(session: FieldGuideSession, retry = false) {
    pendingGuideSession = session;
    if (guideApi) {
      guideNotice.hidden = true;
      guideApi.open(session);
      return;
    }
    if (guideLoading) return;
    if (guideGate.skip(retry)) {
      paintGuideNotice();
      guideNotice.hidden = false;
      return;
    }
    guideLoading = true;
    const token = ++guideToken;
    guideRetryBtn.setAttribute('aria-disabled', 'true');
    void loadFieldGuide()
      .then((mod) => {
        guideGate.ok();
        guideLoading = false;
        guideRetryBtn.setAttribute('aria-disabled', 'false');
        if (token !== guideToken) return;
        if (!guideApi) guideApi = mod.mountFieldGuide(hooks.language);
        guideNotice.hidden = true;
        const latest = pendingGuideSession ?? session;
        guideApi.open(latest);
      })
      .catch(() => {
        guideGate.fail();
        guideLoading = false;
        guideRetryBtn.setAttribute('aria-disabled', 'false');
        if (token !== guideToken) return;
        paintGuideNotice();
        guideNotice.hidden = false;
      });
  }

  const guide = {
    open: (session: FieldGuideSession) => openGuide(session, true),
    localize: () => { guideApi?.localize(); },
    close: () => {
      guideToken += 1;
      pendingGuideSession = null;
      guideNotice.hidden = true;
      guideApi?.close();
    },
  };

  function paintLocaleNotice() {
    const target = hooks.language();
    if (isTonightLanguageLoaded(target) || !tonightLanguageFailed(target)) {
      localeNotice.hidden = true;
      return;
    }
    const msg = tonightLocaleFallbackNotice(target);
    localeNoticeText.textContent = msg.text;
    localeRetryBtn.textContent = msg.retry;
    localeNotice.hidden = false;
  }

  function syncTonightLocale(retry = false) {
    if (!dialog.open) return;
    const target = hooks.language();
    if (isTonightLanguageLoaded(target)) {
      localeToken += 1;
      localeRetryBtn.setAttribute('aria-disabled', 'false');
      paintLocaleNotice();
      return;
    }
    paintLocaleNotice();
    if (!retry && tonightLanguageFailed(target)) return;
    const token = ++localeToken;
    localeRetryBtn.setAttribute('aria-disabled', 'true');
    void ensureTonightLanguage(target, { retry }).then((ok) => {
      if (token !== localeToken) return;
      localeRetryBtn.setAttribute('aria-disabled', 'false');
      if (hooks.language() !== target || !dialog.open) return;
      paintLocaleNotice();
      if (ok) localize();
    });
  }

  const labels = () => tonightLabels(hooks.language());
  const clock = (ms: number, zone: string, withDate = false) =>
    new Intl.DateTimeFormat(labels().locale, {
      timeZone: zone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
      ...(withDate ? { month: 'short', day: 'numeric' } as const : {}),
    }).format(ms);

  const action = (label: string, handler: () => void, pressed?: boolean) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ghost';
    button.textContent = label;
    if (pressed !== undefined) button.setAttribute('aria-pressed', String(pressed));
    button.addEventListener('click', handler);
    return button;
  };

  function targetName(target: Target) {
    const idx = STARTERS.indexOf(target.noradId as (typeof STARTERS)[number]);
    return idx >= 0 ? labels().starters[idx] : target.name;
  }
  const cityName = (name: string) => {
    const idx = CITY_KEYS.indexOf(name as (typeof CITY_KEYS)[number]);
    return idx >= 0 ? labels().cities[idx] : name;
  };
  const placeLabel = (label: string) => {
    const [head, ...rest] = label.split(' · ');
    return [cityName(head), ...rest].join(' · ');
  };

  function paintTargetButtons() {
    const available = hooks.entries();
    const buttons = el('targets');
    const targets = new Map(available.map((entry) => [entry.noradId, entry]));
    const choices = STARTERS.flatMap((id) => targets.has(id) ? [targets.get(id)!] : []);
    const selected = picked == null ? null : targets.get(picked);
    if (selected && !choices.some(({ noradId }) => noradId === picked)) choices.push(selected);
    buttons.replaceChildren(
      action(labels().popular, () => selectTarget(null), picked == null),
      ...choices.map((item) => action(targetName(item), () => selectTarget(item), picked === item.noradId)),
    );
  }

  const direction = (degrees: number) => formatDirection(hooks.language(), degrees);

  function cloudLabel(at: number, zone: string, city = hooks.weatherCity()) {
    const sample = weather.near(at, city);
    if (!sample) return '';
    const pct = Math.round(sample.percent);
    return labels().cloudFmt.replace('{pct}', String(pct)).replace('{time}', clock(sample.atMs, zone));
  }

  function openField(row: TonightPass, place: Site, zone: string, period: { startMs: number; endMs: number },
    button: HTMLElement, forecastCity: ForecastCity | null, notice?: string, resolveOpener?: () => HTMLElement | null) {
    const s = labels();
    const guideClock = new Intl.DateTimeFormat(s.locale, {
      timeZone: zone, hourCycle:'h23', month:'short', day:'numeric', hour:'2-digit', minute:'2-digit', second:'2-digit',
    });
    const publicName = place.label.split(' · ')[0];
    const city = hooks.search(publicName)?.find(candidate => candidate.tz === zone
      && Math.abs(candidate.lat-place.lat) < .00001 && Math.abs(candidate.lon-place.lon) < .00001);
    // Share only a verified public city label, never coordinates or a custom address.
    const publicSite = city ? placeLabel(`${city.name} · ${city.country}`)
      : s.customSite;
    guide.open({
      title:targetName(row), site:placeLabel(place.label), publicSite, timeZone:zone, epochMs:row.epochMs, opener:button, resolveOpener, notice,
      track:hooks.track(row,place,period), clock:(ms)=>guideClock.format(ms), direction,
      look:(at)=>hooks.point(row,place,at), clouds:(at)=>cloudLabel(at,zone,forecastCity),
    });
  }

  const download = (row: TonightPass, site: Site) => {
    const ics = passesToIcs({ satelliteName: row.name, noradId: row.noradId, site, lang: hooks.language(), passes: [row.pass], nowMs: Date.now() });
    triggerBlobDownload(
      new Blob([ics], { type: 'text/calendar;charset=utf-8' }),
      `orbit-watch-${row.noradId}-${new Date(row.pass.culminationMs).toISOString().slice(0, 10)}.ics`,
    );
  };

  function render() {
    const s = labels();
    weather.sync();
    order.options[2].disabled = !weather.hasForecast();
    if (order.value === 'cloud' && order.options[2].disabled) order.value = 'earliest';
    const prevDialogScroll = dialog.scrollTop;
    const prevResultsScroll = results.scrollTop;
    results.replaceChildren();
    if (!completed) {
      const place = hooks.place();
      if (idleStatusKey === 'no-tz') {
        placeLine.textContent = place ? placeLabel(place.label) : '';
        status.textContent = s.noTz;
      } else if (idleStatusKey === 'no-city') {
        placeLine.textContent = '';
        status.textContent = s.noCity;
      } else if (idleStatusKey === 'loading-catalog') {
        status.textContent = s.loadingCatalog;
      } else if (idleStatusKey === 'no-elements') {
        status.textContent = s.noElements;
      } else if (idleStatusKey === 'calculating') {
        status.textContent = s.calculating;
      } else if (idleStatusKey === 'window-error') {
        status.textContent = s.windowError;
      }
      return;
    }
    idleStatusKey = null;
    const { place, zone, window: period, rows, count, failed } = completed;
    const now = Date.now();
    const remaining = { ...period, startMs: Math.max(now, period.startMs) };
    const allRemaining = tonightRows(rows, remaining, false);
    const shown = visible.checked ? allRemaining.filter((row) => row.pass.visibleLikely) : allRemaining;
    if (order.value === 'highest') shown.sort((a, b) => b.pass.maxElevationDeg - a.pass.maxElevationDeg);
    if (order.value === 'cloud') {
      const scores = new Map(shown.map(row => [row, weather.near(row.pass.culminationMs)?.percent ?? 101]));
      shown.sort((a, b) => scores.get(a)! - scores.get(b)!);
    }
    placeLine.textContent = `${placeLabel(place.label)} · ${clock(period.startMs, zone, true)} → ${clock(period.endMs, zone, true)} · ${zone}`;
    if (count) {
      status.textContent = s.checkedFmt.replace('{count}', String(count)).replace('{shown}', String(shown.length));
      if (failed) status.textContent += s.failedFmt.replace('{failed}', String(failed));
      if (!shown.length && allRemaining.length && visible.checked) {
        status.textContent += s.noMatchLight;
        results.append(action(s.showOther, () => { visible.checked = false; render(); }));
      } else if (!shown.length) status.textContent += s.noQualifying;
    } else status.textContent = s.predictFail;

    let expanded: { node: HTMLElement; button: HTMLButtonElement } | null = null;
    const openRoute = (
      route: HTMLElement,
      routeButton: HTMLButtonElement,
      row: TonightPass,
      scroll: boolean,
    ) => {
      route.replaceChildren();
      const heading = document.createElement('h4');
      heading.textContent = labels().skyPath;
      route.append(heading);
      const track = hooks.track(row, place, { ...period, startMs: Math.max(Date.now(), period.startMs) });
      if (track) {
        route.append(skyRouteFigure(track, hooks.language(), (ms) => clock(ms, zone), direction));
      } else {
        const note = document.createElement('p');
        note.textContent = labels().shortPath;
        route.append(note);
      }
      route.hidden = false;
      routeButton.setAttribute('aria-expanded', 'true');
      expanded = { node: route, button: routeButton };
      expandedRouteId = route.id;
      if (scroll) route.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    for (const row of shown) {
      const { pass, name, noradId, origin, epochMs } = row;
      const active = pass.riseMs != null && pass.riseMs <= now && pass.setMs != null && pass.setMs >= now;
      const stale = now - epochMs > 72 * 3_600_000;
      const card = document.createElement('article');
      card.className = 'tonight-pass';
      const main = document.createElement('div');
      const title = document.createElement('h3');
      const friendly = targetName(row);
      title.textContent = friendly === name ? name : `${friendly} · ${name}`;
      const badge = document.createElement('span');
      badge.className = pass.visibleLikely && !stale ? 'tonight-badge possible' : 'tonight-badge';
      badge.textContent = stale ? s.stale : pass.visibleLikely ? s.goodLight : s.badLight;
      const peak = document.createElement('strong');
      peak.className = 'tonight-peak';
      peak.textContent = `${clock(pass.culminationMs, zone)} · ${direction(pass.azimuthDeg)} · ${s.el} ${pass.maxElevationDeg.toFixed(0)}°`;
      const detail = document.createElement('p');
      const from = pass.riseMs == null ? '—' : clock(pass.riseMs, zone);
      const until = pass.setMs == null ? '—' : clock(pass.setMs, zone);
      detail.textContent = (active ? s.inProgress : s.passWindow) + ` ${from}–${until}`;
      const source = document.createElement('small');
      source.textContent = `NORAD ${noradId} · ${origin.toUpperCase()} · ${s.elements} ${clock(epochMs, 'UTC', true)} UTC`;
      main.append(title, badge, peak, detail);
      if (weather.hasForecast()) {
        const clouds = document.createElement('p');
        clouds.className = 'tonight-cloud';
        clouds.textContent = cloudLabel(pass.culminationMs, zone) || s.noCloudNear;
        main.append(clouds);
      }
      main.append(source);
      const links = document.createElement('div');
      links.className = 'tonight-pass-actions';
      const route = document.createElement('section');
      route.className = 'tonight-route';
      route.id = `tonight-track-${noradId}-${Math.round(pass.culminationMs)}`;
      route.hidden = true;
      const guideButton = action(s.fieldGuide, () => openField(row,place,zone,period,guideButton,hooks.weatherCity()));
      guideButton.classList.add('tonight-field-link');
      guideButton.setAttribute('aria-haspopup', 'dialog');
      guideButton.setAttribute('aria-controls', 'field-dialog');
      links.append(guideButton);
      const selectedPlace: SavedPlace = { ...place, tz: zone };
      const saveNote = document.createElement('p');
      saveNote.className = 'observe-save-note';
      saveNote.setAttribute('role','status');
      saveNote.hidden = true;
      const isSaved = () => plans.find(row,selectedPlace);
      const saveButton = action(isSaved() ? s.saved : s.savePass, () => {
        if (isSaved()) { plans.show(saveButton); return; }
        const cur = labels();
        const result = plans.add(row,selectedPlace);
        saveNote.hidden = false;
        if (result === 'saved' || result === 'exists') {
          saveButton.textContent = cur.saved;
          saveButton.dataset.saved = 'true';
          saveNote.textContent = cur.savedNote;
        } else saveNote.textContent = result === 'full' ? cur.listFull : cur.storageFail;
      });
      saveButton.dataset.saved = String(!!isSaved());
      links.append(saveButton);
      const routeButton = action(s.skyPath, () => {
        const wasOpen = !route.hidden;
        if (expanded) {
          expanded.node.hidden = true;
          expanded.button.setAttribute('aria-expanded', 'false');
          expanded = null;
          expandedRouteId = null;
        }
        if (wasOpen) return;
        openRoute(route, routeButton, row, true);
      });
      routeButton.setAttribute('aria-controls', route.id);
      routeButton.setAttribute('aria-expanded', 'false');
      if (expandedRouteId === route.id && !expanded) openRoute(route, routeButton, row, false);
      links.append(routeButton);
      links.append(action(s.previewGlobe, () => {
        handingOff = true;
        dialog.close();
        hooks.preview(noradId, pass.culminationMs, place);
      }));
      if (pass.riseMs != null && pass.riseMs >= now && pass.setMs != null) {
        links.append(action(s.downloadIcs, () => download(row, place)));
      }
      card.append(main, links, saveNote, route);
      results.append(card);
    }
    if (expandedRouteId && !expanded) expandedRouteId = null;
    dialog.scrollTop = prevDialogScroll;
    results.scrollTop = prevResultsScroll;
  }

  function localize() {
    const s = labels();
    open.textContent = el('title').textContent = s.title;
    plans.localize();
    shortcut.textContent = s.current;
    el('intro').textContent = s.intro;
    el('city-label').textContent = s.cityLabel;
    city.placeholder = s.cityPh;
    el('target-label').textContent = s.targetLabel;
    query.placeholder = s.targetPh;
    el('search').textContent = s.findCity;
    el('target-search').textContent = s.findSat;
    el('close').setAttribute('aria-label', s.closeAria);
    el('visible-label').textContent = s.goodLightOnly;
    el('sort-label').textContent = s.sort;
    order.options[0].text = s.earliest;
    order.options[1].text = s.highest;
    order.options[2].text = s.leastCloud;
    results.setAttribute('aria-label', s.resultsAria);
    el('note').textContent = s.note;
    el('cities').replaceChildren(...CITY_KEYS.map((en, i) => action(s.cities[i], () => { city.value = en; findCity(); })));
    paintTargetButtons();
    guide.localize();
    paintLocaleNotice();
    paintGuideNotice();
    render();
    if (dialog.open && !isTonightLanguageLoaded(hooks.language()) && !tonightLanguageFailed(hooks.language())) {
      syncTonightLocale();
    }
  }

  async function refresh() {
    const token = ++serial;
    completed = null;
    expandedRouteId = null;
    waitingForCatalog = false;
    weather.sync();
    if (!weather.hasForecast() && order.value === 'cloud') order.value = 'earliest';
    order.options[2].disabled = !weather.hasForecast();
    results.replaceChildren();
    const place = hooks.place();
    placeLine.textContent = place ? placeLabel(place.label) : '';
    if (!place?.tz) {
      idleStatusKey = place ? 'no-tz' : 'no-city';
      render();
      return;
    }
    const entries = hooks.entries();
    const items = picked == null ? STARTERS.flatMap((id) => entries.find((entry) => entry.noradId === id) ?? [])
      : entries.filter((entry) => entry.noradId === picked);
    if (!items.length) {
      waitingForCatalog = !entries.length;
      idleStatusKey = waitingForCatalog ? 'loading-catalog' : 'no-elements';
      render();
      return;
    }
    idleStatusKey = 'calculating';
    render();
    const zone = place.tz;
    try {
      const window = tonightWindow(Date.now(), zone);
      const options: RunPlanOptions = {
        observer: { latDeg: place.lat, lonDeg: place.lon, heightKm: place.heightKm },
        observerLabel: place.label, startMs: window.startMs, windowHours: (window.endMs - window.startMs) / 3_600_000,
        mode: 'sky', minElevationDeg: 10, radiusKm: 0,
      };
      const forecasts = await Promise.allSettled(items.map((item) => hooks.forecast(item, options)));
      if (token !== serial || !dialog.open) return;
      let count = 0;
      const rows = forecasts.flatMap((result, index) => {
        if (result.status !== 'fulfilled' || !result.value.ok) return [];
        count += 1;
        const { noradId, name, epochMs, origin } = items[index];
        return result.value.passes.map((pass) => ({ noradId, name, epochMs, origin, pass }));
      });
      completed = { place, zone, window, rows, count, failed: items.length - count };
      render();
    } catch {
      if (token === serial) { idleStatusKey = 'window-error'; render(); }
    }
  }

  function chooseCity(selected: City) {
    hooks.choose(selected);
    city.value = cityName(selected.name);
    city.blur();
    cityResults.replaceChildren();
    writeStorage(CITY_KEY, JSON.stringify({ id: selected.id, name: selected.name }));
    void refresh();
  }

  function findCity() {
    cityResults.replaceChildren();
    waitingForCities = false;
    if (!city.value.trim()) return;
    const hits = hooks.search(city.value.trim());
    if (!hits) {
      waitingForCities = true;
      cityResults.textContent = labels().cityLoading;
    } else if (!hits.length) {
      cityResults.textContent = labels().cityNoMatch;
    } else if (hits.length === 1) chooseCity(hits[0]);
    else cityResults.replaceChildren(...hits.map((item) => action(`${item.name} · ${item.country} · ${item.tz}`, () => chooseCity(item))));
  }

  function selectTarget(target: Target | null) {
    picked = target?.noradId ?? null;
    query.value = target?.name ?? '';
    query.blur();
    targetResults.replaceChildren();
    paintTargetButtons();
    void refresh();
  }

  el<HTMLFormElement>('form').addEventListener('submit', (event) => { event.preventDefault(); findCity(); });
  el<HTMLFormElement>('target-form').addEventListener('submit', (event) => {
    event.preventDefault();
    targetResults.replaceChildren();
    const hits = matchTonightTargets(hooks.entries(), query.value);
    if (hits.length === 1) selectTarget(hits[0]);
    else if (hits.length) targetResults.replaceChildren(...hits.map((item) => action(`${item.name} · #${item.noradId}`, () => selectTarget(item))));
    else targetResults.textContent = labels().satNoMatch;
  });
  city.addEventListener('input', () => { waitingForCities = false; cityResults.replaceChildren(); });
  query.addEventListener('input', () => targetResults.replaceChildren());
  visible.addEventListener('change', render);
  order.addEventListener('change', render);

  function restorePlace() {
    if (hooks.place()?.tz) return;
    const saved = readJsonStorage<{ name?: string; id?: number }>(CITY_KEY);
    const hit = saved?.name ? hooks.search(saved.name)?.find(({ id }) => id === saved.id) : null;
    if (hit) { hooks.choose(hit); city.value = cityName(hit.name); }
  }

  function show(button: HTMLElement, forCurrent: boolean) {
    if (dialog.open) return;
    opener = button;
    handingOff = false;
    if (forCurrent) picked = hooks.current();
    query.value = hooks.entries().find((entry) => entry.noradId === picked)?.name ?? '';
    completed = null;
    cityResults.replaceChildren();
    targetResults.replaceChildren();
    localize();
    // Give the native dialog the right return target even when a tap didn't focus it.
    opener.focus({preventScroll: true});
    dialog.showModal();
    syncTonightLocale();
    restorePlace();
    void refresh();
  }
  open.addEventListener('click', () => show(open, false));
  shortcut.addEventListener('click', () => show(shortcut, true));
  el('close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    serial += 1;
    expandedRouteId = null;
    weather.cancel();
    // A queued close event must not close the list just opened from the globe.
    if (plans.isStandaloneOpen()) return;
    guide.close();
    plans.close();
    // Native focus restoration and the user's next Tab can both precede this event.
    const lostFocus = () => document.activeElement === document.body || dialog.contains(document.activeElement);
    if (handingOff || dialog.open || !lostFocus()) return;
    opener.focus({preventScroll: true});
    if (lostFocus()) (opener === open ? document.getElementById('observe-shortcut') : open)?.focus();
  });
  localize();

  return {
    localize, isOpen: () => dialog.open,
    isStandaloneListOpen: plans.isStandaloneOpen,
    catalogReady() {
      if (!dialog.open) return;
      paintTargetButtons();
      if (waitingForCatalog) void refresh();
    },
    citiesReady() {
      if (!dialog.open) return;
      if (waitingForCities) findCity();
      else if (!hooks.place()?.tz) { restorePlace(); if (hooks.place()?.tz) void refresh(); }
    },
  };
}
