import type { Lang } from '../i18n';
import type { TonightPass } from '../orbit/tonight';
import {
  OBSERVING_LIST_KEY, MAX_SAVED_OBSERVATIONS, isUpcoming, nearSaved, newObservation, parseObservingList,
  type SavedObservation, type SavedPlace, type ObservationOutcome,
} from '../orbit/observing-list';
import { writeStorage } from './format';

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
  const t = (zh: string, en: string) => opts.language() === 'zh' ? zh : en;

  function read() {
    try { items = parseObservingList(localStorage.getItem(OBSERVING_LIST_KEY)); }
    catch { error = true; }
  }
  read();

  function paintBadge() {
    const count = items.filter(item=>isUpcoming(item,Date.now())).length;
    for (const button of [open, shortcut]) {
      button.textContent = t('观测清单', 'Observing list') + (count ? ` · ${count}` : '');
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
    return new Intl.DateTimeFormat(t('zh-CN','en-GB'), {
      timeZone:item.place.tz,hourCycle:'h23',hour:'2-digit',minute:'2-digit',
      ...(withDate?{month:'short',day:'numeric'} as const:{}),
    }).format(ms);
  }
  function updateOutcome(id: string, outcome: ObservationOutcome) {
    if (store(items.map(item=>item.id===id?{...item,outcome}:item))) render();
    else status.textContent = t('无法写入本机存储，记录未更改。', 'Device storage is unavailable; the record was not changed.');
  }

  function render() {
    const now=Date.now();
    const upcoming = items.filter(item=>isUpcoming(item,now)).sort((a,b)=>a.peakMs-b.peakMs);
    const history = items.filter(item=>!isUpcoming(item,now)).sort((a,b)=>b.peakMs-a.peakMs);
    el('future-title').textContent = t('待观测', 'Upcoming') + ` · ${upcoming.length}`;
    el('past-title').textContent = t('过往记录', 'Past observations') + ` · ${history.length}`;
    el('future').replaceChildren(...upcoming.map(item=>card(item,now)));
    el('past').replaceChildren(...history.map(item=>card(item,now)));
    el('past-group').hidden = history.length===0;
    if (!upcoming.length) {
      const empty = document.createElement('p');
      empty.textContent = t('还没有待观测的过境。在过境卡里点「保存」。', 'No upcoming passes saved. Choose Save on a pass card.');
      const browse = button(t('去今晚观测找过境', 'Find passes in Tonight’s sky'), () => {
        browseAfterClose = true;
        dialog.close();
      });
      el('future').append(empty, browse);
    }
    status.textContent = error ? t('此浏览器的本机存储不可用。', 'Device storage is unavailable in this browser.') : '';
  }

  function card(item: SavedObservation, now: number) {
    const row = document.createElement('article');
    row.className = 'observe-card';
    row.dataset.observationId = item.id;
    const title = document.createElement('h3'); title.textContent=opts.targetLabel(item);
    const site = document.createElement('p'); site.className='observe-site'; site.textContent=opts.locationLabel(item.place.label);
    const time = document.createElement('strong'); time.className='observe-time';
    time.textContent=`${clock(item,item.peakMs,true)} · ${opts.direction(item.azimuthDeg)} · ${t('仰角','el.')} ${Math.round(item.elevationDeg)}°`;
    const window = document.createElement('p'); window.className='observe-window';
    window.textContent = item.riseMs != null && item.setMs != null
      ? `${t('保存时的估算','Saved estimate')} ${clock(item,item.riseMs)}–${clock(item,item.setMs)} · ${item.place.tz}`
      : `${t('保存时的最高点估算','Saved peak estimate')} · ${item.place.tz}`;
    const flag=document.createElement('span'); flag.className='observe-outcome';
    flag.dataset.outcome=item.outcome??'none';
    flag.textContent=item.outcome==='seen'?t('看到了','Seen'):item.outcome==='missed'?t('没看到','Not seen')
      : isUpcoming(item,now)?t('待观测','Upcoming'):t('过境已结束','Pass ended');
    const actions=document.createElement('div'); actions.className='observe-actions';
    const note=document.createElement('p'); note.className='observe-row-note'; note.setAttribute('role','status'); note.hidden=true;
    const report=(message:string)=>{note.hidden=false;note.textContent=message;};
    if (isUpcoming(item,now)) {
      const check=button(t('复核并打开引导','Recheck & open guide'),async ()=>{
        if (checking || !dialog.open) return;
        if (!opts.catalogAvailable()) {
          report(t('轨道目录尚未就绪。稍后再试，原记录仍保留。','The orbit catalog is not ready. Try again shortly; your record is unchanged.'));
          return;
        }
        const request=++token;
        checking=item.id;
        check.setAttribute('aria-disabled','true');
        report(t('用当前轨道数据复核…','Checking the available orbital elements…'));
        try {
          const result=await opts.recheck(item);
          if (request!==token || !dialog.open || !items.some(x=>x.id===item.id)) return;
          if (!result) {
            report(t('没有找到同一次过境的最新预报。原记录保留，请回「今晚观测」重新查询。','No updated prediction matched this pass. The saved record is unchanged; recalculate in Tonight’s sky.'));
            return;
          }
          report(t('复核最高点：','Rechecked peak: ') + clock(item,result.row.pass.culminationMs,true));
          check.removeAttribute('aria-disabled');
          opts.guide(item,result,check,()=>resolveObservationOpener(dialog,item.id,el('close')));
        } catch {
          if (request===token) report(t('暂时无法复核；保存记录没有改变。','Could not recheck. The saved record is unchanged.'));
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
      if (item.outcome) actions.append(button(t('清除标记','Clear outcome'),()=>updateOutcome(item.id,null)));
      else actions.append(button(t('看到了','Saw it'),()=>updateOutcome(item.id,'seen')),
        button(t('没看到','Did not see it'),()=>updateOutcome(item.id,'missed')));
    }
    if(removeKey===item.id){
      actions.append(button(t('确认移除','Confirm removal'),()=>{
        if(store(items.filter(x=>x.id!==item.id))){dirty=true;removeKey=null;render();el('close').focus();}
        else report(t('无法写入本机存储，没有移除。','Device storage is unavailable; nothing was removed.'));
      }),button(t('取消','Cancel'),()=>{removeKey=null;render();}));
    }else{
      actions.append(button(t('移除','Remove'),()=>{
        removeKey=item.id;render();
        dialog.querySelector<HTMLButtonElement>('.observe-confirm')?.focus();
      }));
    }
    if(removeKey===item.id) actions.children[actions.children.length-2]?.classList.add('observe-confirm');
    row.append(title,site,time,window,flag,actions,note);
    return row;
  }

  function localize() {
    paintBadge();
    el('title').textContent=t('观测清单','Observing list');
    el('intro').textContent=t('保存在此浏览器，不跨设备同步。时间是保存时的估算，出门前可以复核。',
      'Stored in this browser, not synced. Times are the saved estimates; recheck before going out.');
    el('close').setAttribute('aria-label',t('关闭观测清单','Close observing list'));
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
