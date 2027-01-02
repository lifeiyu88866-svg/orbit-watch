import type { Lang } from '../i18n';
import { displayRemaining, fieldMoment, REHEARSAL_RATE, shortestTurn, type FieldPhase } from '../orbit/field-guide';
import type { SkyTrack, SkyTrackPoint } from '../orbit/sky';
import { skyRouteFigure, skyRoutePointer } from './tonight-sky';
import { mountOfflineCard } from './offline-card';
import { tonightLocalePack } from './tonight-i18n';

interface Session {
  title: string;
  site: string;
  publicSite: string;
  timeZone: string;
  track: SkyTrack | null;
  epochMs: number;
  opener: HTMLElement;
  resolveOpener?: () => HTMLElement | null;
  notice?: string;
  clock(ms: number): string;
  direction(deg: number): string;
  look(at: number): SkyTrackPoint | null;
  clouds(at: number): string;
}
const HEADINGS = [0, 90, 180, 270];
const STALE_MS = 72 * 3_600_000;

export function fieldGuideLabels(lang: string) {
  const { pack } = tonightLocalePack(lang);
  const p = pack.fieldUi.split('|');
  return {
    title: p[0], close: p[1], bearingLabel: p[2], elevationLabel: p[3],
    manualLabel: p[4], manualNote: p[5], manualReset: p[6], disclaimer: p[7],
    stale: p[8], tiltUp: p[9], keepHeading: p[10], turnAround: p[11],
    turnLeft: p[12], turnRight: p[13], waiting: p[14], tracking: p[15],
    ended: p[16], rehearsal: p[17], followNow: p[18], rehearse: p[19],
    night: p[20], offlineCard: p[21], pause: p[22], play: p[23],
    seekLabel: p[24], faceFmt: p[25], noTrack: p[26], startsIn: p[27],
    leftFmt: p[28], simTime: p[29], passEnded: p[30], dataChanged: p[31],
    endedHint: p[32], goodLight: p[33], badLight: p[34],
    compass: [p[35], p[36], p[37], p[38]] as const,
  };
}

export function mountFieldGuide(language: () => Lang) {
  const el = <T extends HTMLElement>(id: string) => document.getElementById(`field-${id}`) as T;
  const dialog = el<HTMLDialogElement>('dialog');
  const offline = mountOfflineCard(language);
  const clockButton = el<HTMLButtonElement>('clock');
  const rehearsalButton = el<HTMLButtonElement>('rehearsal');
  const nightButton = el<HTMLButtonElement>('night');
  const play = el<HTMLButtonElement>('play');
  const seek = el<HTMLInputElement>('seek');
  const manual = el('manual');
  const headingButtons = Array.from(manual.querySelectorAll<HTMLButtonElement>('[data-heading]'));
  const labels = () => fieldGuideLabels(language());
  let session: Session | null = null;
  let figure: HTMLElement | null = null;
  let timer: number | null = null;
  let previewAt: number | null = null;
  let playing = false;
  let previousTick = 0;
  let heading: number | null = null;
  let night = false;
  let announceKey = '';
  let labelLang: string | null = null;

  function syncStaticLabels(force = false) {
    const lang = tonightLocalePack(language()).lang;
    if (!force && labelLang === lang) return;
    labelLang = lang;
    const s = fieldGuideLabels(lang);
    el('title').textContent = s.title;
    el('close').setAttribute('aria-label', s.close);
    el('bearing-label').textContent = s.bearingLabel;
    el('elevation-label').textContent = s.elevationLabel;
    el('manual-label').textContent = s.manualLabel;
    el('manual-note').textContent = s.manualNote;
    el('manual-reset').textContent = s.manualReset;
    el('disclaimer').textContent = s.disclaimer;
    el('stale').textContent = s.stale;
    announceKey = '';
    calibrateUi();
    offline.localize();
  }

  function interval() {
    const track = session?.track;
    return track ? { startMs: track.start.tMs, endMs: track.end.tMs } : null;
  }

  function directionInstruction(bearing: number, altitude: number) {
    const s = labels();
    const up = s.tiltUp.replace('{deg}', String(Math.round(altitude)));
    if (heading == null) return up;
    const turn = shortestTurn(heading, bearing);
    const amount = Math.round(Math.abs(turn));
    const body = amount <= 3 ? s.keepHeading
      : amount >= 177 ? s.turnAround
        : (turn < 0 ? s.turnLeft : s.turnRight).replace('{deg}', String(amount));
    return body + ' · ' + up;
  }

  function announce(phase: FieldPhase, issue = '') {
    const key = language() + ':' + phase + ':' + issue;
    if (key === announceKey) return;
    announceKey = key;
    const s = labels();
    el('phase').textContent = issue || s[phase];
  }

  function calibrateUi() {
    const s = labels();
    clockButton.textContent = s.followNow;
    rehearsalButton.textContent = s.rehearse;
    nightButton.textContent = s.night;
    el('offline').textContent = s.offlineCard;
    nightButton.setAttribute('aria-pressed', String(night));
    dialog.dataset.night = night ? 'on' : 'off';
    clockButton.setAttribute('aria-pressed', String(previewAt == null));
    rehearsalButton.setAttribute('aria-pressed', String(previewAt != null));
    el('rehearsal-controls').hidden = previewAt == null;
    play.textContent = playing ? s.pause : s.play;
    seek.setAttribute('aria-label', s.seekLabel);
    for (const [index, button] of headingButtons.entries()) {
      const name = s.compass[index];
      button.textContent = name;
      button.setAttribute('aria-label', s.faceFmt.replace('{dir}', name));
      button.setAttribute('aria-pressed', String(heading === HEADINGS[index]));
    }
  }

  function paint() {
    if (!dialog.open || !session) return;
    syncStaticLabels();
    const s = labels();
    const range = interval();
    if (!range || !session.track) {
      announce('ended', s.noTrack);
      dialog.dataset.phase = 'unavailable';
      return;
    }
    const now = Date.now();
    const moment = fieldMoment(range, now, previewAt);
    dialog.dataset.phase = moment.phase;
    el('time').textContent = session.clock(moment.at);
    el('count').textContent = moment.phase === 'waiting'
      ? s.startsIn.replace('{time}', displayRemaining(moment.remainingMs))
      : moment.phase === 'tracking' ? s.leftFmt.replace('{time}', displayRemaining(moment.remainingMs))
        : moment.phase === 'rehearsal' ? s.simTime : s.passEnded;
    let point: SkyTrackPoint | null;
    if (moment.phase === 'waiting') point = session.track.start;
    else if (moment.phase === 'ended') point = null;
    else point = session.look(moment.at);
    const stale = now - session.epochMs > STALE_MS;
    const issue = !point && moment.phase !== 'ended' ? s.dataChanged : '';
    announce(moment.phase, issue);
    el('bearing').textContent = point ? session.direction(point.azDeg) : '—';
    el('elevation').textContent = point ? `${Math.round(point.elDeg)}°` : '—';
    el('instruction').textContent = point ? directionInstruction(point.azDeg, point.elDeg)
      : moment.phase === 'ended' ? s.endedHint : '';
    el('lighting').textContent = point ? point.favorable ? s.goodLight : s.badLight : '';
    el('lighting').dataset.good = String(!!point?.favorable);
    const clouds = el('cloud');
    const cloudText = moment.phase === 'ended' ? '' : session.clouds(moment.at);
    clouds.hidden = !cloudText;
    clouds.textContent = cloudText;
    el('stale').hidden = !stale;
    if (figure) skyRoutePointer(figure, point);
    if (previewAt != null) {
      seek.value = String(Math.round((moment.at - range.startMs) / 1000));
      seek.setAttribute('aria-valuetext', session.clock(moment.at));
    }
  }

  function stopPlaying() { playing = false; previousTick = 0; }
  function tick() {
    if (document.hidden || !dialog.open) { if (playing) { stopPlaying(); calibrateUi(); } return; }
    const range = interval();
    if (range && playing && previewAt != null) {
      const now = performance.now();
      previewAt = Math.min(range.endMs, previewAt + Math.min(now - previousTick, 450) * REHEARSAL_RATE);
      previousTick = now;
      if (previewAt >= range.endMs) { stopPlaying(); calibrateUi(); }
    }
    paint();
  }

  function open(next: Session) {
    if (dialog.open) return;
    session = next;
    heading = null;
    previewAt = null;
    announceKey = '';
    stopPlaying();
    const range = interval();
    labelLang = null;
    syncStaticLabels();
    el('subtitle').textContent = `${next.title} · ${next.site}`;
    el('plan-notice').hidden = !next.notice;
    el('plan-notice').textContent = next.notice ?? '';
    el('status-panel').hidden = !range;
    el('bearing-panel').hidden = !range;
    el('map').hidden = !range;
    el('toolbar').hidden = !range;
    manual.hidden = !range;
    if (!range) (manual as HTMLDetailsElement).open = false;
    el('disclaimer').hidden = !range;
    if (!range) el('stale').hidden = true;
    figure = next.track ? skyRouteFigure(next.track, language(), next.clock, next.direction) : null;
    el('map').replaceChildren(...(figure ? [figure] : []));
    seek.max = range ? String(Math.max(1, Math.round((range.endMs - range.startMs) / 1000))) : '1';
    calibrateUi();
    dialog.showModal();
    paint();
    timer = window.setInterval(tick, 250);
  }

  el('close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    offline.close();
    if (timer !== null) window.clearInterval(timer);
    timer = null;
    stopPlaying();
    const target = session?.opener.isConnected ? session.opener : session?.resolveOpener?.();
    if (target?.isConnected) {
      target.focus();
      target.scrollIntoView({ block: 'nearest' });
    }
    session = null;
    figure = null;
    el('map').replaceChildren();
  });
  clockButton.addEventListener('click', () => {
    previewAt = null; stopPlaying(); calibrateUi(); paint();
  });
  rehearsalButton.addEventListener('click', () => {
    if (previewAt != null) return;
    previewAt = interval()?.startMs ?? null;
    stopPlaying(); calibrateUi(); paint();
  });
  nightButton.addEventListener('click', () => { night = !night; calibrateUi(); });
  el('offline').addEventListener('click', () => {
    if (!session?.track) return;
    stopPlaying();
    calibrateUi();
    offline.open({
      details: {
        title:session.title,publicSite:session.publicSite,timeZone:session.timeZone,epochMs:session.epochMs,
        exportedMs:Date.now(),lang:language(),track:session.track,direction:session.direction,
      },
      opener:el('offline'),night,
    });
  });
  play.addEventListener('click', () => {
    const range = interval();
    if (!range || previewAt == null) return;
    if (playing) stopPlaying();
    else {
      if (previewAt >= range.endMs) previewAt = range.startMs;
      playing = true;
      previousTick = performance.now();
    }
    calibrateUi(); paint();
  });
  seek.addEventListener('input', () => {
    const range = interval();
    if (!range || previewAt == null) return;
    stopPlaying();
    previewAt = Math.min(range.endMs, range.startMs + Number(seek.value) * 1000);
    calibrateUi(); paint();
  });
  for (const [index, button] of headingButtons.entries()) {
    button.addEventListener('click', () => { heading = HEADINGS[index]; calibrateUi(); paint(); });
  }
  el('manual-reset').addEventListener('click', () => { heading = null; calibrateUi(); paint(); });

  return {
    open,
    localize: () => {
      if (!dialog.open) return;
      syncStaticLabels(true);
      if (session?.track) {
        figure = skyRouteFigure(session.track, language(), session.clock, session.direction);
        el('map').replaceChildren(figure);
      }
      paint();
    },
    close: () => { if (dialog.open) dialog.close(); },
  };
}
