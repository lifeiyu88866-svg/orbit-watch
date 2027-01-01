import type { City } from '../types';
import type { Lang } from '../i18n';
import type { PlanInputItem, RunPlanOptions } from '../orbit/plan-run';
import type { PassForecast } from '../orbit/passes';
import { passesToIcs, type CalendarSite } from '../orbit/ics';
import { compassIndex, matchTonightTargets, tonightRows, tonightWindow, type TonightPass } from '../orbit/tonight';
import type { SkyTrack } from '../orbit/sky';
import type { SkyTrackPoint } from '../orbit/sky';
import { mountFieldGuide } from './field-guide';
import { mountTonightWeather, type ForecastCity } from './tonight-weather';
import { mountObservingList } from './observing-list';
import { matchRefreshedPass, savedCheckWindow, type SavedPlace } from '../orbit/observing-list';
import { skyRouteFigure } from './tonight-sky';
import { readJsonStorage, triggerBlobDownload, writeStorage } from './format';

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
  { id: 25544, zh: '国际空间站', en: 'ISS' },
  { id: 48274, zh: '天宫', en: 'Tiangong' },
  { id: 20580, zh: '哈勃', en: 'Hubble' },
] as const;
const CITIES = [['新加坡','Singapore'], ['北京','Beijing'], ['东京','Tokyo'], ['伦敦','London']] as const;
const CITY_KEY = 'orbit-watch-tonight-city-v1';

export function mountTonight(hooks: Hooks) {
  const el = <T extends HTMLElement>(id: string) => document.getElementById(`tonight-${id}`) as T;
  const open = el<HTMLButtonElement>('open');
  const shortcut = el<HTMLButtonElement>('current');
  const dialog = el<HTMLDialogElement>('dialog');
  const guide = mountFieldGuide(hooks.language);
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
      const notice=t(`保存时 ${old} → 本次复核 ${next}。原清单时间仍保留。`,
        `Saved ${old} → rechecked ${next}. The saved time is unchanged.`);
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

  const t = (zh: string, en: string) => hooks.language() === 'zh' ? zh : en;
  const clock = (ms: number, zone: string, withDate = false) =>
    new Intl.DateTimeFormat(t('zh-CN', 'en-GB'), {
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
    const starter = STARTERS.find(({ id }) => id === target.noradId);
    return starter ? t(starter.zh, starter.en) : target.name;
  }
  const cityName = (name: string) => CITIES.find(([, en]) => en === name)?.[hooks.language() === 'zh' ? 0 : 1] ?? name;
  const placeLabel = (label: string) => {
    const [head, ...rest] = label.split(' · ');
    return [cityName(head), ...rest].join(' · ');
  };

  function paintTargetButtons() {
    const available = hooks.entries();
    const buttons = el('targets');
    const targets = new Map(available.map((entry) => [entry.noradId, entry]));
    const choices = STARTERS.flatMap(({ id }) => targets.has(id) ? [targets.get(id)!] : []);
    const selected = picked == null ? null : targets.get(picked);
    if (selected && !choices.some(({ noradId }) => noradId === picked)) choices.push(selected);
    buttons.replaceChildren(
      action(t('常见目标', 'Popular targets'), () => selectTarget(null), picked == null),
      ...choices.map((item) => action(targetName(item), () => selectTarget(item), picked === item.noradId)),
    );
  }

  const direction = (degrees: number) => {
    const name = t('北 东北 东 东南 南 西南 西 西北', 'N NE E SE S SW W NW').split(' ')[compassIndex(degrees)];
    return `${name} ${((Math.round(degrees) % 360) + 360) % 360}°`;
  };

  function cloudLabel(at: number, zone: string, city = hooks.weatherCity()) {
    const sample = weather.near(at, city);
    if (!sample) return '';
    const pct = Math.round(sample.percent);
    return t(`预报云量 ${pct}%（${clock(sample.atMs, zone)}）`,
      `Forecast cloud ${pct}% (${clock(sample.atMs, zone)})`);
  }

  function openField(row: TonightPass, place: Site, zone: string, period: { startMs: number; endMs: number },
    button: HTMLElement, forecastCity: ForecastCity | null, notice?: string, resolveOpener?: () => HTMLElement | null) {
    const guideClock = new Intl.DateTimeFormat(t('zh-CN', 'en-GB'), {
      timeZone: zone, hourCycle:'h23', month:'short', day:'numeric', hour:'2-digit', minute:'2-digit', second:'2-digit',
    });
    const publicName = place.label.split(' · ')[0];
    const city = hooks.search(publicName)?.find(candidate => candidate.tz === zone
      && Math.abs(candidate.lat-place.lat) < .00001 && Math.abs(candidate.lon-place.lon) < .00001);
    // Share only a verified public city label, never coordinates or a custom address.
    const publicSite = city ? placeLabel(`${city.name} · ${city.country}`)
      : t('自定义观测地点', 'Custom observing site');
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
        status.textContent = t('当前地点没有已知时区。选一座附近的城市来计算今晚。', 'This site has no known time zone. Choose a nearby city.');
      } else if (idleStatusKey === 'no-city') {
        placeLine.textContent = '';
        status.textContent = t('先选一座观测城市。', 'Choose an observing city first.');
      } else if (idleStatusKey === 'loading-catalog') {
        status.textContent = t('正在加载卫星目录…', 'Loading the satellite catalog…');
      } else if (idleStatusKey === 'no-elements') {
        status.textContent = t('没有加载这个目标的轨道数据。请换一个目标。', 'No orbital elements are loaded for this selection. Try another target.');
      } else if (idleStatusKey === 'calculating') {
        status.textContent = t('正在计算今晚的过境…', 'Calculating tonight’s passes…');
      } else if (idleStatusKey === 'window-error') {
        status.textContent = t('无法确定当地的观测时段，请试试另一座城市。', 'Could not determine the observing window. Try another city.');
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
      status.textContent = t(`已计算 ${count} 个目标 · ${shown.length} 次过境`, `${count} targets checked · ${shown.length} passes`);
      if (failed) status.textContent += t(` · ${failed} 个无法计算`, ` · ${failed} unavailable`);
      if (!shown.length && allRemaining.length && visible.checked) {
        status.textContent += t('。没有符合光照条件的过境。', '. No passes match the lighting filter.');
        results.append(action(t('显示其余过境', 'Show other passes'), () => { visible.checked = false; render(); }));
      } else if (!shown.length) status.textContent += t('。此时段没有符合条件的过境。', '. No qualifying passes in this window.');
    } else status.textContent = t('当前轨道数据无法计算。刷新目录后再试。', 'Could not predict passes from the available elements. Refresh the catalog and retry.');

    let expanded: { node: HTMLElement; button: HTMLButtonElement } | null = null;
    const openRoute = (
      route: HTMLElement,
      routeButton: HTMLButtonElement,
      row: TonightPass,
      scroll: boolean,
    ) => {
      route.replaceChildren();
      const heading = document.createElement('h4');
      heading.textContent = t('天空路线', 'Sky path');
      route.append(heading);
      const track = hooks.track(row, place, { ...period, startMs: Math.max(Date.now(), period.startMs) });
      if (track) {
        route.append(skyRouteFigure(track, hooks.language(), (ms) => clock(ms, zone), direction));
      } else {
        const note = document.createElement('p');
        note.textContent = t('剩余过境时段过短，或当前数据不足以绘制路线。', 'The remaining pass is too short, or there is not enough data to draw the path.');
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
      badge.textContent = stale ? t('轨道数据较旧，时间仅供参考', 'Older orbital elements · approximate')
        : pass.visibleLikely ? t('最高点光照合适', 'Favorable lighting at peak') : t('最高点光照不佳', 'Unfavorable lighting at peak');
      const peak = document.createElement('strong');
      peak.className = 'tonight-peak';
      peak.textContent = `${clock(pass.culminationMs, zone)} · ${direction(pass.azimuthDeg)} · ${t('仰角', 'el.')} ${pass.maxElevationDeg.toFixed(0)}°`;
      const detail = document.createElement('p');
      const from = pass.riseMs == null ? '—' : clock(pass.riseMs, zone);
      const until = pass.setMs == null ? '—' : clock(pass.setMs, zone);
      detail.textContent = (active ? t('正在过境', 'In progress') : t('过境时段', 'Pass window')) + ` ${from}–${until}`;
      const source = document.createElement('small');
      source.textContent = `NORAD ${noradId} · ${origin.toUpperCase()} · ${t('轨道数据', 'Elements')} ${clock(epochMs, 'UTC', true)} UTC`;
      main.append(title, badge, peak, detail);
      if (weather.hasForecast()) {
        const clouds = document.createElement('p');
        clouds.className = 'tonight-cloud';
        clouds.textContent = cloudLabel(pass.culminationMs, zone) || t('这次过境附近没有逐小时云量数据。', 'No hourly cloud estimate near this pass.');
        main.append(clouds);
      }
      main.append(source);
      const links = document.createElement('div');
      links.className = 'tonight-pass-actions';
      const route = document.createElement('section');
      route.className = 'tonight-route';
      route.id = `tonight-track-${noradId}-${Math.round(pass.culminationMs)}`;
      route.hidden = true;
      const guideButton = action(t('现场引导', 'Field guide'), () => openField(row,place,zone,period,guideButton,hooks.weatherCity()));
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
      const saveButton = action(isSaved() ? t('已保存','Saved') : t('保存过境','Save pass'), () => {
        if (isSaved()) { plans.show(saveButton); return; }
        const result = plans.add(row,selectedPlace);
        saveNote.hidden = false;
        if (result === 'saved' || result === 'exists') {
          saveButton.textContent = t('已保存','Saved');
          saveButton.dataset.saved = 'true';
          saveNote.textContent = t('已存入本机观测清单。','Added to the observing list on this device.');
        } else saveNote.textContent = result === 'full'
          ? t('清单已满，移除一项后再试。','The list is full. Remove an item and retry.')
          : t('无法写入本机存储，没有保存。','Device storage is unavailable; nothing was saved.');
      });
      saveButton.dataset.saved = String(!!isSaved());
      links.append(saveButton);
      const routeButton = action(t('天空路线', 'Sky path'), () => {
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
      links.append(action(t('地球仪预演', 'Preview on globe'), () => {
        handingOff = true;
        dialog.close();
        hooks.preview(noradId, pass.culminationMs, place);
      }));
      if (pass.riseMs != null && pass.riseMs >= now && pass.setMs != null) {
        links.append(action(t('下载日历事件', 'Download calendar event'), () => download(row, place)));
      }
      card.append(main, links, saveNote, route);
      results.append(card);
    }
    if (expandedRouteId && !expanded) expandedRouteId = null;
    dialog.scrollTop = prevDialogScroll;
    results.scrollTop = prevResultsScroll;
  }

  function localize() {
    open.textContent = el('title').textContent = t('今晚观测', 'Tonight’s sky');
    plans.localize();
    shortcut.textContent = t('今晚看当前目标', 'Tonight for this satellite');
    el('intro').textContent = t('选城市和卫星，一眼看清几点抬头、朝哪边看。', 'Choose a city and satellite to see when and where to look.');
    el('city-label').textContent = t('观测城市', 'Observing city');
    city.placeholder = t('例如：新加坡', 'e.g. Singapore');
    el('target-label').textContent = t('观测目标', 'Satellite');
    query.placeholder = t('例如：天宫、ISS、25544', 'e.g. Tiangong, ISS, 25544');
    el('search').textContent = t('找城市', 'Find city');
    el('target-search').textContent = t('找卫星', 'Find satellite');
    el('close').setAttribute('aria-label', t('关闭今晚观测', 'Close tonight’s sky'));
    el('visible-label').textContent = t('只看光照合适', 'Good lighting only');
    el('sort-label').textContent = t('排序', 'Sort');
    order.options[0].text = t('最早过境', 'Earliest first');
    order.options[1].text = t('仰角最高', 'Highest first');
    order.options[2].text = t('云量低优先', 'Least cloud first');
    results.setAttribute('aria-label', t('预测过境', 'Predicted passes'));
    el('note').textContent = t(
      '按当地 18:00 至次日 06:00 计算，最低仰角 10°。光照过滤看卫星受光和地影。云量是单独的城市逐小时预报，不代表卫星方向实况。',
      'Local 18:00–06:00 window above 10°. The lighting filter checks sunlight and shadow. Cloud cover is a separate hourly city forecast, not conditions along the line of sight.',
    );
    el('cities').replaceChildren(...CITIES.map(([zh, en]) => action(t(zh, en), () => { city.value = en; findCity(); })));
    paintTargetButtons();
    render();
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
    const items = picked == null ? STARTERS.flatMap(({ id }) => entries.find((entry) => entry.noradId === id) ?? [])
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
      cityResults.textContent = t('城市目录正在加载…', 'The city index is loading…');
    } else if (!hits.length) {
      cityResults.textContent = t('目录里没找到这个城市，可以试试附近的大城市。', 'No city match. Try a nearby major city.');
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
    else targetResults.textContent = t('当前目录没找到；可换名字或输入完整 NORAD 编号。', 'No loaded match. Try another name or the full NORAD number.');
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
