import type { Lang } from '../i18n';
import { displayRemaining, fieldMoment, REHEARSAL_RATE, shortestTurn, type FieldPhase } from '../orbit/field-guide';
import type { SkyTrack, SkyTrackPoint } from '../orbit/sky';
import { skyRouteFigure, skyRoutePointer } from './tonight-sky';
import { mountOfflineCard } from './offline-card';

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
  const t = (zh: string, en: string) => language() === 'zh' ? zh : en;
  let session: Session | null = null;
  let figure: HTMLElement | null = null;
  let timer: number | null = null;
  let previewAt: number | null = null;
  let playing = false;
  let previousTick = 0;
  let heading: number | null = null;
  let night = false;
  let announceKey = '';
  let labelLang: Lang | null = null;

  function syncStaticLabels() {
    const lang = language();
    if (labelLang === lang) return;
    labelLang = lang;
    el('title').textContent = t('现场引导', 'Field guide');
    el('close').setAttribute('aria-label', t('返回过境列表', 'Return to the passes'));
    el('bearing-label').textContent = t('朝向', 'Direction');
    el('elevation-label').textContent = t('仰角', 'Elevation');
    el('manual-label').textContent = t('如果知道自己面对哪边', 'If you know which way you face');
    el('manual-note').textContent = t('手动选择朝向，转身后可重新选择。不会读取手机指南针。', 'Set your heading manually and update it after turning. The phone compass is not used.');
    el('manual-reset').textContent = t('清除', 'Clear');
    el('disclaimer').textContent = t('按所选城市和轨道数据估算，不保证肉眼能看到。图上北上东右，带光圈的点是引导位置。', 'Estimated from the selected city and orbital elements, not a visibility guarantee. North is up, east is right; the ring marker is the guide position.');
    el('stale').textContent = t('轨道数据超过 72 小时，时间和方向仅供参考。', 'Orbital elements are over 72 hours old. Timing and direction are approximate.');
    offline.localize();
  }

  function interval() {
    const track = session?.track;
    return track ? { startMs: track.start.tMs, endMs: track.end.tMs } : null;
  }

  function directionInstruction(bearing: number, altitude: number) {
    const up = t(`抬头约 ${Math.round(altitude)}°`, `Tilt up about ${Math.round(altitude)}°`);
    if (heading == null) return up;
    const turn = shortestTurn(heading, bearing);
    const amount = Math.round(Math.abs(turn));
    const body = amount <= 3 ? t('保持朝向', 'Keep this heading')
      : amount >= 177 ? t('转身向后', 'Turn around')
        : turn < 0 ? t(`向左约 ${amount}°`, `Turn left about ${amount}°`) : t(`向右约 ${amount}°`, `Turn right about ${amount}°`);
    return body + ' · ' + up;
  }

  function announce(phase: FieldPhase, issue = '') {
    const key = phase + ':' + issue;
    if (key === announceKey) return;
    announceKey = key;
    const labels = {
      waiting: t('尚未过境，先看开始方向', 'Before the pass: find the starting direction'),
      tracking: t('按当前时刻估算，正在过境', 'Predicted pass in progress'),
      ended: t('本次过境已结束', 'This pass has ended'),
      rehearsal: t('预演，不是现在的位置', 'Rehearsal, not the current position'),
    };
    el('phase').textContent = issue || labels[phase];
  }

  function calibrateUi() {
    clockButton.textContent = t('跟随现在', 'Follow now');
    rehearsalButton.textContent = t('预演', 'Rehearse');
    nightButton.textContent = t('夜间低亮', 'Dim night view');
    el('offline').textContent = t('观测卡', 'Offline card');
    nightButton.setAttribute('aria-pressed', String(night));
    dialog.dataset.night = night ? 'on' : 'off';
    clockButton.setAttribute('aria-pressed', String(previewAt == null));
    rehearsalButton.setAttribute('aria-pressed', String(previewAt != null));
    el('rehearsal-controls').hidden = previewAt == null;
    play.textContent = playing ? t('暂停', 'Pause') : t('播放 60×', 'Play 60×');
    seek.setAttribute('aria-label', t('预演时间轴', 'Rehearsal timeline'));
    for (const [index, button] of headingButtons.entries()) {
      const name = t('北 东 南 西', 'N E S W').split(' ')[index];
      button.textContent = name;
      button.setAttribute('aria-label', t('我面对' + name + '方', 'I face ' + name));
      button.setAttribute('aria-pressed', String(heading === HEADINGS[index]));
    }
  }

  function paint() {
    if (!dialog.open || !session) return;
    syncStaticLabels();
    const range = interval();
    if (!range || !session.track) {
      announce('ended', t('这次过境缺少可用的路线数据。请返回列表重新计算。', 'There is no valid path for this pass. Return to the list and recalculate.'));
      dialog.dataset.phase = 'unavailable';
      return;
    }
    const now = Date.now();
    const moment = fieldMoment(range, now, previewAt);
    dialog.dataset.phase = moment.phase;
    el('time').textContent = session.clock(moment.at);
    el('count').textContent = moment.phase === 'waiting'
      ? t('距开始 ', 'Starts in ') + displayRemaining(moment.remainingMs)
      : moment.phase === 'tracking' ? t('剩余约 ', 'Approx. left ') + displayRemaining(moment.remainingMs)
        : moment.phase === 'rehearsal' ? t('模拟时间', 'Simulated time') : t('过境已结束', 'Pass ended');
    let point: SkyTrackPoint | null;
    if (moment.phase === 'waiting') point = session.track.start;
    else if (moment.phase === 'ended') point = null;
    else point = session.look(moment.at);
    const stale = now - session.epochMs > STALE_MS;
    const issue = !point && moment.phase !== 'ended'
      ? t('轨道数据可能已刷新。返回列表重新计算后再试。', 'The orbital data may have changed. Return and recalculate this pass.') : '';
    announce(moment.phase, issue);
    el('bearing').textContent = point ? session.direction(point.azDeg) : '—';
    el('elevation').textContent = point ? `${Math.round(point.elDeg)}°` : '—';
    el('instruction').textContent = point ? directionInstruction(point.azDeg, point.elDeg)
      : moment.phase === 'ended' ? t('可以切到「预演」回看这次路线。', 'Choose Rehearse to review this path.') : '';
    el('lighting').textContent = point ? point.favorable ? t('卫星受日照，地点较暗', 'Sunlit satellite, dark site')
      : t('此时光照条件不佳', 'Lighting is unfavorable at this moment') : '';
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
    if (target?.isConnected) target.focus({ preventScroll: true });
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

  return { open, close: () => { if (dialog.open) dialog.close(); } };
}
