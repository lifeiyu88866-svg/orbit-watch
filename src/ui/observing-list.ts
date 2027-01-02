import type { Lang } from '../i18n';
import type { TonightPass } from '../orbit/tonight';
import {
  OBSERVING_LIST_KEY, MAX_SAVED_OBSERVATIONS, isUpcoming, nearSaved, newObservation, parseObservingList,
  type SavedObservation, type SavedPlace, type ObservationOutcome,
} from '../orbit/observing-list';
import { writeStorage } from './format';
import { tonightLocalePack } from './tonight-i18n';

export function observingListLabels(lang: string) {
  const { pack } = tonightLocalePack(lang);
  const p = pack.observingUi.split('|');
  return {
    locale: pack.locale,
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
    else {
      const target = returnTo.isConnected ? returnTo : open;
      target.focus();
      target.scrollIntoView({ block: 'nearest' });
    }
  });
  localize();

  return { add, find, show, localize, isStandaloneOpen:()=>dialog.open && launch===shortcut,
    close:()=>{ if(dialog.open)dialog.close(); } };
}
