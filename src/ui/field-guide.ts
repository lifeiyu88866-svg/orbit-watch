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

const FIELD_UI: Record<Lang, string> = {
  en: 'Field guide|Return to the passes|Direction|Elevation|If you know which way you face|Set your heading manually and update it after turning. The phone compass is not used.|Clear|Estimated from the selected city and orbital elements, not a visibility guarantee. North is up, east is right; the ring marker is the guide position.|Orbital elements are over 72 hours old. Timing and direction are approximate.|Tilt up about {deg}°|Keep this heading|Turn around|Turn left about {deg}°|Turn right about {deg}°|Before the pass: find the starting direction|Predicted pass in progress|This pass has ended|Rehearsal, not the current position|Follow now|Rehearse|Dim night view|Offline card|Pause|Play 60×|Rehearsal timeline|I face {dir}|There is no valid path for this pass. Return to the list and recalculate.|Starts in {time}|Approx. left {time}|Simulated time|Pass ended|The orbital data may have changed. Return and recalculate this pass.|Choose Rehearse to review this path.|Sunlit satellite, dark site|Lighting is unfavorable at this moment|N|E|S|W',
  zh: '现场引导|返回过境列表|朝向|仰角|如果知道自己面对哪边|手动选择朝向，转身后可重新选择。不会读取手机指南针。|清除|按所选城市和轨道数据估算，不保证肉眼能看到。图上北上东右，带光圈的点是引导位置。|轨道数据超过 72 小时，时间和方向仅供参考。|抬头约 {deg}°|保持朝向|转身向后|向左约 {deg}°|向右约 {deg}°|尚未过境，先看开始方向|按当前时刻估算，正在过境|本次过境已结束|预演，不是现在的位置|跟随现在|预演|夜间低亮|观测卡|暂停|播放 60×|预演时间轴|我面对{dir}方|这次过境缺少可用的路线数据。请返回列表重新计算。|距开始 {time}|剩余约 {time}|模拟时间|过境已结束|轨道数据可能已刷新。返回列表重新计算后再试。|可以切到「预演」回看这次路线。|卫星受日照，地点较暗|此时光照条件不佳|北|东|南|西',
  ja: '現場ガイド|通過一覧に戻る|方位|仰角|向いている方角が分かる場合|向きを手動で選び、体を回したら選び直してください。端末のコンパスは使いません。|クリア|選択都市と軌道要素から推定したもので、目視を保証しません。上は北・右は東、輪の印がガイド位置です。|軌道要素が 72 時間以上前のものです。時刻と方位は目安です。|約 {deg}° 見上げる|そのままの向き|後ろを向く|左へ約 {deg}°|右へ約 {deg}°|通過前：開始方位を確認|予測された通過中|この通過は終了しました|リハーサル（現在位置ではありません）|現在に追従|リハーサル|夜間減光|観測カード|一時停止|再生 60×|リハーサル時間軸|{dir}を向いています|この通過の経路データがありません。一覧に戻って再計算してください。|開始まで {time}|残り約 {time}|シミュレーション時刻|通過終了|軌道データが更新された可能性があります。戻って再計算してください。|「リハーサル」でこの経路を見直せます。|衛星は日照中・観測地は暗い|この時刻は光条件が良くありません|北|東|南|西',
  ko: '현장 가이드|통과 목록으로 돌아가기|방위|고도|바라보는 방향을 아는 경우|방향을 직접 선택하고 몸을 돌리면 다시 선택하세요. 휴대전화 나침반은 사용하지 않습니다.|지우기|선택 도시와 궤도 요소로 추정한 값이며 가시성을 보장하지 않습니다. 위쪽은 북쪽, 오른쪽은 동쪽이며 링 표시는 안내 위치입니다.|궤도 요소가 72시간 이상 지났습니다. 시각과 방위는 참고용입니다.|약 {deg}° 올려다보기|현재 방향 유지|뒤로 돌기|왼쪽으로 약 {deg}°|오른쪽으로 약 {deg}°|통과 전: 시작 방향 확인|예측 통과 진행 중|이번 통과가 종료되었습니다|리허설(현재 위치 아님)|현재 시각 추적|리허설|야간 어둡게|관측 카드|일시정지|재생 60×|리허설 타임라인|{dir}쪽을 바라봄|이 통과의 유효한 경로 데이터가 없습니다. 목록으로 돌아가 다시 계산하세요.|시작까지 {time}|약 {time} 남음|시뮬레이션 시각|통과 종료|궤도 데이터가 변경되었을 수 있습니다. 돌아가 다시 계산하세요.|리허설을 선택해 이 경로를 다시 볼 수 있습니다.|위성에 햇빛, 관측지는 어두움|이 시각에는 조명 조건이 좋지 않습니다|북|동|남|서',
  ru: 'Гид на месте|К списку пролётов|Азимут|Высота|Если знаете, куда смотрите|Выберите направление вручную и обновите после поворота. Компас телефона не используется.|Сброс|Оценка по городу и элементам орбиты; видимость не гарантируется. Север сверху, восток справа, кольцо отмечает точку наведения.|Элементам орбиты больше 72 часов. Время и направление приблизительны.|Поднимите взгляд на {deg}°|Держите направление|Повернитесь назад|Влево на {deg}°|Вправо на {deg}°|До пролёта: найдите направление начала|Идёт прогнозируемый пролёт|Этот пролёт завершился|Репетиция, не текущая позиция|Следовать сейчас|Репетиция|Ночной экран|Офлайн-карта|Пауза|Пуск 60×|Шкала репетиции|Я смотрю на {dir}|Для этого пролёта нет траектории. Вернитесь к списку и пересчитайте.|До начала {time}|Осталось ~{time}|Симуляция времени|Пролёт завершён|Элементы орбиты могли обновиться. Вернитесь и пересчитайте пролёт.|Выберите «Репетиция», чтобы просмотреть траекторию.|Спутник освещён, на земле темно|Сейчас условия освещения неблагоприятны|С|В|Ю|З',
  es: 'Guía de campo|Volver a los pasos|Dirección|Elevación|Si sabes hacia dónde miras|Elige tu orientación manualmente y actualízala al girar. No se usa la brújula del teléfono.|Limpiar|Estimado según la ciudad y los elementos orbitales; no garantiza visibilidad. Norte arriba, este a la derecha; el anillo marca la posición guía.|Los elementos orbitales superan 72 horas. Hora y dirección aproximadas.|Inclina unos {deg}° arriba|Mantén el rumbo|Date la vuelta|Gira unos {deg}° izquierda|Gira unos {deg}° derecha|Antes del paso: busca la dirección inicial|Paso previsto en curso|Este paso ha terminado|Ensayo, no es la posición actual|Seguir ahora|Ensayar|Modo noche tenue|Tarjeta sin conexión|Pausa|Reproducir 60×|Línea de ensayo|Miro hacia {dir}|No hay trayectoria válida para este paso. Vuelve a la lista y recalcula.|Empieza en {time}|Quedan ~{time}|Hora simulada|Paso finalizado|Los datos orbitales pueden haber cambiado. Vuelve y recalcula el paso.|Pulsa Ensayar para revisar la trayectoria.|Satélite iluminado, sitio oscuro|La iluminación no es favorable ahora|N|E|S|O',
  pt: 'Guia de campo|Voltar às passagens|Direção|Elevação|Se souber para onde está virado|Defina sua direção manualmente e atualize ao girar. A bússola do celular não é usada.|Limpar|Estimado pela cidade e elementos orbitais; não garante visibilidade. Norte acima, leste à direita; o anel marca a posição guia.|Os elementos orbitais têm mais de 72 horas. Horário e direção são aproximados.|Incline cerca de {deg}° acima|Mantenha a direção|Vire para trás|Vire cerca de {deg}° esquerda|Vire cerca de {deg}° direita|Antes da passagem: ache a direção inicial|Passagem prevista em andamento|Esta passagem terminou|Ensaio, não é a posição atual|Seguir agora|Ensaiar|Modo noite suave|Cartão offline|Pausa|Reproduzir 60×|Linha do ensaio|Estou virado para {dir}|Não há trajetória válida para esta passagem. Volte à lista e recalcule.|Começa em {time}|Faltam ~{time}|Hora simulada|Passagem encerrada|Os dados orbitais podem ter mudado. Volte e recalcule a passagem.|Escolha Ensaiar para rever a trajetória.|Satélite ao sol, local escuro|A iluminação está desfavorável agora|N|L|S|O',
  fr: 'Guide de terrain|Retour aux passages|Direction|Élévation|Si vous savez vers où vous regardez|Choisissez votre orientation manuellement et mettez-la à jour après avoir tourné. La boussole du téléphone n’est pas utilisée.|Effacer|Estimé selon la ville et les éléments orbitaux, sans garantie de visibilité. Nord en haut, est à droite ; l’anneau indique la position guide.|Les éléments orbitaux ont plus de 72 heures. L’heure et la direction sont approximatives.|Levez d’environ {deg}°|Gardez le cap|Retournez-vous|Tournez d’environ {deg}° à gauche|Tournez d’environ {deg}° à droite|Avant le passage : repérez la direction initiale|Passage prévu en cours|Ce passage est terminé|Répétition, pas la position actuelle|Suivre maintenant|Répéter|Vue nuit atténuée|Fiche hors ligne|Pause|Lecture 60×|Frise de répétition|Je regarde vers {dir}|Aucune trajectoire valide pour ce passage. Revenez à la liste et recalculez.|Début dans {time}|Reste env. {time}|Heure simulée|Passage terminé|Les données orbitales ont pu changer. Revenez et recalculez ce passage.|Choisissez Répéter pour revoir cette trajectoire.|Satellite éclairé, site sombre|L’éclairage est défavorable à cet instant|N|E|S|O',
};

export function fieldGuideLabels(lang: string) {
  const p = (FIELD_UI[lang as Lang] ?? FIELD_UI.en).split('|');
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
  let labelLang: Lang | null = null;

  function syncStaticLabels() {
    const lang = language();
    if (labelLang === lang) return;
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
