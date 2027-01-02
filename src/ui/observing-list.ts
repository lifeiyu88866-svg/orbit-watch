import type { Lang } from '../i18n';
import type { TonightPass } from '../orbit/tonight';
import {
  OBSERVING_LIST_KEY, MAX_SAVED_OBSERVATIONS, isUpcoming, nearSaved, newObservation, parseObservingList,
  type SavedObservation, type SavedPlace, type ObservationOutcome,
} from '../orbit/observing-list';
import { writeStorage } from './format';

const LIST_LOCALES: Record<string, string> = {
  zh: 'zh-CN', en: 'en-GB', ja: 'ja-JP', ko: 'ko-KR', ru: 'ru-RU', es: 'es-ES', pt: 'pt-PT', fr: 'fr-FR',
};
const LIST_UI: Record<string, string> = {
  en: 'Observing list|Device storage is unavailable; the record was not changed.|Upcoming|Past observations|No upcoming passes saved. Choose Save on a pass card.|Find passes in Tonight’s sky|Device storage is unavailable in this browser.|el.|Saved estimate|Saved peak estimate|Seen|Not seen|Pass ended|Recheck & open guide|The orbit catalog is not ready. Try again shortly; your record is unchanged.|Checking the available orbital elements…|No updated prediction matched this pass. The saved record is unchanged; recalculate in Tonight’s sky.|Rechecked peak: |Could not recheck. The saved record is unchanged.|Clear outcome|Saw it|Did not see it|Confirm removal|Device storage is unavailable; nothing was removed.|Cancel|Remove|Stored in this browser, not synced. Times are the saved estimates; recheck before going out.|Close observing list',
  zh: '观测清单|无法写入本机存储，记录未更改。|待观测|过往记录|还没有待观测的过境。在过境卡里点「保存」。|去今晚观测找过境|此浏览器的本机存储不可用。|仰角|保存时的估算|保存时的最高点估算|看到了|没看到|过境已结束|复核并打开引导|轨道目录尚未就绪。稍后再试，原记录仍保留。|用当前轨道数据复核…|没有找到同一次过境的最新预报。原记录保留，请回「今晚观测」重新查询。|复核最高点：|暂时无法复核；保存记录没有改变。|清除标记|看到了|没看到|确认移除|无法写入本机存储，没有移除。|取消|移除|保存在此浏览器，不跨设备同步。时间是保存时的估算，出门前可以复核。|关闭观测清单',
  ja: '観測リスト|端末ストレージに書き込めず、記録は変更されませんでした。|予定|過去の観測|予定の通過はまだ保存されていません。通過カードで「保存」を選んでください。|今夜の空で通過を探す|このブラウザでは端末ストレージを使えません。|仰角|保存時の推定|保存時の最高点推定|見えた|見えなかった|通過終了|再確認してガイドを開く|軌道カタログが準備中です。少し待って再試行してください。記録は保持されます。|最新の軌道要素で再確認中…|同じ通過の最新予測が見つかりませんでした。記録は保持されるため今夜の空で再計算してください。|再確認の最高点：|再確認できませんでした。保存記録は変更されていません。|記録を消去|見えた|見えなかった|削除を確認|端末ストレージに書き込めず、削除できませんでした。|キャンセル|削除|このブラウザに保存され、端末間では同期されません。時刻は保存時の推定のため外出前に再確認してください。|観測リストを閉じる',
  ko: '관측 목록|기기 저장소에 쓸 수 없어 기록이 변경되지 않았습니다.|예정|지난 관측|저장된 예정 통과가 없습니다. 통과 카드에서 저장을 누르세요.|오늘 밤 하늘에서 통과 찾기|이 브라우저에서는 기기 저장소를 사용할 수 없습니다.|고도|저장된 추정|저장된 최고점 추정|관측함|못 봄|통과 종료|재확인하고 안내 열기|궤도 목록이 아직 준비되지 않았습니다. 잠시 후 다시 시도하세요. 기록은 유지됩니다.|현재 궤도 요소로 재확인 중…|같은 통과의 최신 예측을 찾지 못했습니다. 기록은 유지되니 오늘 밤 하늘에서 다시 계산하세요.|재확인 최고점: |재확인할 수 없습니다. 저장된 기록은 변경되지 않았습니다.|결과 지우기|봤음|못 봤음|삭제 확인|기기 저장소에 쓸 수 없어 삭제하지 못했습니다.|취소|삭제|이 브라우저에 저장되며 기기 간 동기화되지 않습니다. 시각은 저장 당시 추정이므로 나가기 전 재확인하세요.|관측 목록 닫기',
  ru: 'Список наблюдений|Хранилище устройства недоступно; запись не изменена.|Предстоящие|Прошлые наблюдения|Предстоящих пролётов пока нет. Нажмите «Сохранить» на карточке пролёта.|Найти пролёты в «Небо сегодня»|Хранилище устройства недоступно в этом браузере.|выс.|Сохранённый расчёт|Сохранённый максимум|Видно|Не видно|Пролёт завершён|Проверить и открыть гид|Каталог орбит не готов. Повторите позже; запись сохранена.|Проверка по текущим элементам орбиты…|Не найдено обновлённого прогноза для этого пролёта. Запись сохранена; пересчитайте в «Небо сегодня».|Проверенный максимум: |Не удалось проверить; сохранённая запись не изменена.|Сбросить отметку|Увидел(а)|Не увидел(а)|Подтвердить удаление|Хранилище недоступно; ничего не удалено.|Отмена|Удалить|Хранится в этом браузере без синхронизации. Время — расчёт при сохранении; проверьте перед выходом.|Закрыть список наблюдений',
  es: 'Lista de observación|El almacenamiento local no está disponible; no se cambió el registro.|Próximos|Observaciones pasadas|No hay pasos próximos guardados. Pulsa Guardar en una tarjeta de paso.|Buscar pasos en Cielo de hoy|El almacenamiento local no está disponible en este navegador.|elev.|Estimación guardada|Máximo guardado|Visto|No visto|Paso terminado|Revisar y abrir guía|El catálogo orbital aún no está listo. Inténtalo de nuevo; el registro sigue igual.|Revisando con los elementos orbitales actuales…|No hay predicción actualizada para este paso. El registro sigue igual; recalcula en Cielo de hoy.|Máximo revisado: |No se pudo revisar. El registro guardado no cambió.|Borrar resultado|Lo vi|No lo vi|Confirmar eliminación|Almacenamiento local no disponible; no se eliminó nada.|Cancelar|Eliminar|Guardado en este navegador, sin sincronizar. Las horas son estimaciones guardadas; revisa antes de salir.|Cerrar lista de observación',
  pt: 'Lista de observação|Armazenamento local indisponível; o registro não foi alterado.|Próximas|Observações passadas|Nenhuma passagem próxima salva. Escolha Salvar em um cartão.|Buscar passagens em Céu de hoje|Armazenamento local indisponível neste navegador.|elev.|Estimativa salva|Máximo salvo|Visto|Não visto|Passagem encerrada|Rechecar e abrir guia|O catálogo orbital não está pronto. Tente em breve; o registro não mudou.|Verificando com os elementos orbitais atuais…|Nenhuma previsão atualizada correspondeu. O registro não mudou; recalcule em Céu de hoje.|Máximo rechecado: |Não foi possível rechecar. O registro salvo não mudou.|Limpar resultado|Vi|Não vi|Confirmar remoção|Armazenamento local indisponível; nada foi removido.|Cancelar|Remover|Salvo neste navegador, sem sincronização. Os horários são estimativas salvas; recheque antes de sair.|Fechar lista de observação',
  fr: 'Liste d’observation|Stockage local indisponible ; l’entrée n’a pas changé.|À venir|Observations passées|Aucun passage à venir enregistré. Choisissez Enregistrer sur une fiche.|Trouver des passages dans Ciel ce soir|Stockage local indisponible dans ce navigateur.|haut.|Estimation enregistrée|Sommet enregistré|Vu|Non vu|Passage terminé|Revérifier et ouvrir le guide|Le catalogue orbital n’est pas prêt. Réessayez bientôt ; votre entrée reste intacte.|Vérification avec les éléments orbitaux actuels…|Aucune prévision actualisée ne correspond. L’entrée reste intacte ; recalculez dans Ciel ce soir.|Sommet revérifié : |Impossible de revérifier. L’entrée enregistrée n’a pas changé.|Effacer le résultat|Vu|Non vu|Confirmer la suppression|Stockage local indisponible ; rien n’a été supprimé.|Annuler|Supprimer|Stocké dans ce navigateur, non synchronisé. Les heures sont celles de l’enregistrement ; revérifiez avant de sortir.|Fermer la liste d’observation',
};

export function observingListLabels(lang: string) {
  const p = (LIST_UI[lang] ?? LIST_UI.en).split('|');
  return {
    locale: LIST_LOCALES[lang] ?? 'en-GB',
    list: p[0], storeFail: p[1], upcoming: p[2], past: p[3], empty: p[4], browse: p[5],
    storageOff: p[6], el: p[7], savedEst: p[8], savedPeak: p[9], seen: p[10], notSeen: p[11],
    ended: p[12], recheckBtn: p[13], catalogWait: p[14], checking: p[15], noMatch: p[16],
    rechecked: p[17], recheckFail: p[18], clearOutcome: p[19], sawIt: p[20], missedIt: p[21],
    confirmRemove: p[22], removeFail: p[23], cancel: p[24], remove: p[25], intro: p[26], closeAria: p[27],
  };
}

interface Rechecked {
  row: TonightPass;
  window: { startMs: number; endMs: number };
}
interface Options {
  language(): Lang;
  locationLabel(label: string): string;
  targetLabel(item: SavedObservation): string;
  direction(degrees: number): string;
  catalogAvailable(): boolean;
  recheck(item: SavedObservation): Promise<Rechecked | null>;
  guide(item: SavedObservation, refreshed: Rechecked, opener: HTMLElement, resolveOpener?: () => HTMLElement | null): void;
  changed(): void;
  browse(from: HTMLElement): void;
}

export function resolveObservationOpener(
  dialog: { open: boolean; querySelectorAll(selector: string): Iterable<{ dataset: { observationId?: string }; querySelector(selector: string): HTMLElement | null }> },
  id: string,
  fallback: HTMLElement,
): HTMLElement | null {
  if (!dialog.open) return null;
  for (const card of dialog.querySelectorAll('.observe-card')) {
    if (card.dataset.observationId !== id) continue;
    const btn = card.querySelector('.observe-guide') as HTMLButtonElement | null;
    if (btn && btn.isConnected && !btn.hidden && !btn.disabled) return btn;
  }
  return fallback.isConnected ? fallback : null;
}

export function mountObservingList(opts: Options) {
  const el = <T extends HTMLElement>(id: string) => document.getElementById(`observe-${id}`) as T;
  const dialog = el<HTMLDialogElement>('dialog');
  const open = el<HTMLButtonElement>('open');
  const shortcut = el<HTMLButtonElement>('shortcut');
  const status = el('status');
  let launch: HTMLElement = open;
  let browseAfterClose = false;
  let dirty = false;
  let removeKey: string | null = null;
  let checking: string | null = null;
  let token = 0;
  let items: SavedObservation[] = [];
  let error = false;
  const labels = () => observingListLabels(opts.language());

  function read() {
    try { items = parseObservingList(localStorage.getItem(OBSERVING_LIST_KEY)); }
    catch { error = true; }
  }
  read();

  function paintBadge() {
    const count = items.filter(item=>isUpcoming(item,Date.now())).length;
    const s = labels();
    for (const button of [open, shortcut]) {
      button.textContent = s.list + (count ? ` · ${count}` : '');
    }
  }

  function store(next: SavedObservation[]) {
    if (!writeStorage(OBSERVING_LIST_KEY, JSON.stringify({ version: 1, items: next }))) {
      error = true;
      return false;
    }
    error = false;
    items = next;
    paintBadge();
    return true;
  }

  function find(row: TonightPass, place: SavedPlace) {
    return nearSaved(items,{noradId:row.noradId,peakMs:row.pass.culminationMs,place});
  }
  function add(row: TonightPass, place: SavedPlace): 'saved' | 'exists' | 'full' | 'failed' {
    read();
    if (find(row,place)) return 'exists';
    if (items.length >= MAX_SAVED_OBSERVATIONS) return 'full';
    const [candidate] = parseObservingList(JSON.stringify({version:1,items:[newObservation(row,place,Date.now())]}));
    return candidate && store([...items,candidate]) ? 'saved' : 'failed';
  }

  function button(label: string, onClick: (event: MouseEvent) => void) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'ghost';
    node.textContent = label;
    node.addEventListener('click',onClick);
    return node;
  }
  function clock(item: SavedObservation, ms: number, withDate = false) {
    return new Intl.DateTimeFormat(labels().locale, {
      timeZone:item.place.tz,hourCycle:'h23',hour:'2-digit',minute:'2-digit',
      ...(withDate?{month:'short',day:'numeric'} as const:{}),
    }).format(ms);
  }
  function updateOutcome(id: string, outcome: ObservationOutcome) {
    if (store(items.map(item=>item.id===id?{...item,outcome}:item))) render();
    else status.textContent = labels().storeFail;
  }

  function render() {
    const s = labels();
    const now=Date.now();
    const upcoming = items.filter(item=>isUpcoming(item,now)).sort((a,b)=>a.peakMs-b.peakMs);
    const history = items.filter(item=>!isUpcoming(item,now)).sort((a,b)=>b.peakMs-a.peakMs);
    el('future-title').textContent = s.upcoming + ` · ${upcoming.length}`;
    el('past-title').textContent = s.past + ` · ${history.length}`;
    el('future').replaceChildren(...upcoming.map(item=>card(item,now)));
    el('past').replaceChildren(...history.map(item=>card(item,now)));
    el('past-group').hidden = history.length===0;
    if (!upcoming.length) {
      const empty = document.createElement('p');
      empty.textContent = s.empty;
      const browse = button(s.browse, () => {
        browseAfterClose = true;
        dialog.close();
      });
      el('future').append(empty, browse);
    }
    status.textContent = error ? s.storageOff : '';
  }

  function card(item: SavedObservation, now: number) {
    const s = labels();
    const row = document.createElement('article');
    row.className = 'observe-card';
    row.dataset.observationId = item.id;
    const title = document.createElement('h3'); title.textContent=opts.targetLabel(item);
    const site = document.createElement('p'); site.className='observe-site'; site.textContent=opts.locationLabel(item.place.label);
    const time = document.createElement('strong'); time.className='observe-time';
    time.textContent=`${clock(item,item.peakMs,true)} · ${opts.direction(item.azimuthDeg)} · ${s.el} ${Math.round(item.elevationDeg)}°`;
    const window = document.createElement('p'); window.className='observe-window';
    window.textContent = item.riseMs != null && item.setMs != null
      ? `${s.savedEst} ${clock(item,item.riseMs)}–${clock(item,item.setMs)} · ${item.place.tz}`
      : `${s.savedPeak} · ${item.place.tz}`;
    const flag=document.createElement('span'); flag.className='observe-outcome';
    flag.dataset.outcome=item.outcome??'none';
    flag.textContent=item.outcome==='seen'?s.seen:item.outcome==='missed'?s.notSeen
      : isUpcoming(item,now)?s.upcoming:s.ended;
    const actions=document.createElement('div'); actions.className='observe-actions';
    const note=document.createElement('p'); note.className='observe-row-note'; note.setAttribute('role','status'); note.hidden=true;
    const report=(message:string)=>{note.hidden=false;note.textContent=message;};
    if (isUpcoming(item,now)) {
      const check=button(s.recheckBtn,async ()=>{
        if (checking || !dialog.open) return;
        const cur = labels();
        if (!opts.catalogAvailable()) {
          report(cur.catalogWait);
          return;
        }
        const request=++token;
        checking=item.id;
        check.setAttribute('aria-disabled','true');
        report(cur.checking);
        try {
          const result=await opts.recheck(item);
          if (request!==token || !dialog.open || !items.some(x=>x.id===item.id)) return;
          const latest = labels();
          if (!result) {
            report(latest.noMatch);
            return;
          }
          report(latest.rechecked + clock(item,result.row.pass.culminationMs,true));
          check.removeAttribute('aria-disabled');
          opts.guide(item,result,check,()=>resolveObservationOpener(dialog,item.id,el('close')));
        } catch {
          if (request===token) report(labels().recheckFail);
        } finally {
          if (request===token) {checking=null;check.removeAttribute('aria-disabled');}
        }
      });
      check.classList.add('observe-guide');
      check.setAttribute('aria-haspopup','dialog');
      check.setAttribute('aria-controls','field-dialog');
      actions.append(check);
    }
    if (now >= (item.riseMs ?? item.peakMs)) {
      if (item.outcome) actions.append(button(s.clearOutcome,()=>updateOutcome(item.id,null)));
      else actions.append(button(s.sawIt,()=>updateOutcome(item.id,'seen')),
        button(s.missedIt,()=>updateOutcome(item.id,'missed')));
    }
    if(removeKey===item.id){
      actions.append(button(s.confirmRemove,()=>{
        if(store(items.filter(x=>x.id!==item.id))){dirty=true;removeKey=null;render();el('close').focus();}
        else report(labels().removeFail);
      }),button(s.cancel,()=>{removeKey=null;render();}));
    }else{
      actions.append(button(s.remove,()=>{
        removeKey=item.id;render();
        dialog.querySelector<HTMLButtonElement>('.observe-confirm')?.focus();
      }));
    }
    if(removeKey===item.id) actions.children[actions.children.length-2]?.classList.add('observe-confirm');
    row.append(title,site,time,window,flag,actions,note);
    return row;
  }

  function localize() {
    const s = labels();
    paintBadge();
    el('title').textContent=s.list;
    el('intro').textContent=s.intro;
    el('close').setAttribute('aria-label',s.closeAria);
    if(dialog.open) render();
  }
  function show(from:HTMLElement) {
    if(dialog.open)return;
    read();
    paintBadge();
    launch=from;
    browseAfterClose=false;
    dirty=false;
    removeKey=null;
    localize();
    render();
    dialog.showModal();
  }
  open.addEventListener('click',()=>show(open));
  shortcut.addEventListener('click',()=>show(shortcut));
  window.addEventListener('focus',()=>{ if(!dialog.open) {read();paintBadge();} });
  el('close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{
    token+=1;
    checking=null;
    removeKey=null;
    const returnTo = launch.isConnected ? launch : open;
    if (dirty) opts.changed();
    if (browseAfterClose) opts.browse(returnTo);
    else (returnTo.isConnected ? returnTo : open).focus({preventScroll:true});
  });
  localize();

  return { add, find, show, localize, isStandaloneOpen:()=>dialog.open && launch===shortcut,
    close:()=>{ if(dialog.open)dialog.close(); } };
}
