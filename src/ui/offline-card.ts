import type { Lang } from '../i18n';
import type { CardDetails } from './offline-card-image';
import { createLazyLoader, createRetryGate } from './lazy-modules';
import { tonightLocalePack } from './tonight-i18n';

export function offlineCardLabels(lang: string) {
  const { pack } = tonightLocalePack(lang);
  const p = pack.cardUi.split('|');
  return {
    loading: p[0], error: p[1], shareReady: p[2], downloadReady: p[3], shareFailed: p[4],
    title: p[5], intro: p[6], backAria: p[7], previewAlt: p[8], share: p[9], download: p[10],
    dimPalette: p[11], bluePalette: p[12],
  };
}

interface OpenCard { details: CardDetails; opener: HTMLElement; night: boolean }

const loadOfflineCardImage = createLazyLoader(() => import('./offline-card-image'));

export function mountOfflineCard(language: () => Lang) {
  const el = <T extends HTMLElement>(id: string) => document.getElementById(`offline-card-${id}`) as T;
  const dialog = el<HTMLDialogElement>('dialog');
  const preview = el<HTMLImageElement>('preview');
  const download = el<HTMLAnchorElement>('download');
  const share = el<HTMLButtonElement>('share');
  const theme = el<HTMLButtonElement>('theme');
  const state = el('status');
  const labels = () => offlineCardLabels(language());
  let entry: OpenCard | null = null;
  let file: File | null = null;
  let url: string | null = null;
  let urlUsed = false;
  let token = 0;
  let night = false;
  let renderTimer: number | undefined;
  let statusKey: StatusKey = null;
  const palettes = new Map<boolean, File>();
  const cardImageGate = createRetryGate();
  let allowImageRetry = false;

  function paintStatus() {
    const s = labels();
    state.textContent = statusKey === 'loading' ? s.loading
      : statusKey === 'error' ? s.error
      : statusKey === 'share-ready' ? s.shareReady
      : statusKey === 'download-ready' ? s.downloadReady
      : statusKey === 'share-failed' ? s.shareFailed
      : '';
  }

  function paintLabels() {
    const s = labels();
    el('title').textContent=s.title;
    el('intro').textContent=s.intro;
    el('close').setAttribute('aria-label',s.backAria);
    preview.alt=s.previewAlt;
    share.textContent=s.share;
    download.textContent=s.download;
    theme.textContent=night?s.dimPalette:s.bluePalette;
    theme.setAttribute('aria-pressed',String(night));
  }

  function release() {
    window.clearTimeout(renderTimer);
    renderTimer = undefined;
    file = null;
    preview.hidden = true;
    preview.removeAttribute('src');
    download.hidden = true;
    download.removeAttribute('href');
    share.hidden = true;
    share.disabled = true;
    if (url) {
      const old = url;
      const keepOpen = urlUsed;
      url = null;
      urlUsed = false;
      // Keep a short grace window only if the user may have started saving the blob URL.
      if (keepOpen) window.setTimeout(() => URL.revokeObjectURL(old), 15000);
      else URL.revokeObjectURL(old);
    }
  }

  function make() {
    const data=entry?.details;
    if (!data) return;
    const request=++token;
    release();
    paintLabels();
    dialog.dataset.ready='false';
    statusKey='loading';
    paintStatus();
    const current = () => request === token && dialog.open;
    const failed = () => {
      if (!current()) return;
      statusKey='error';
      paintStatus();
      dialog.dataset.ready='error';
    };
    const show = (prepared: File) => {
      url=URL.createObjectURL(prepared);
      urlUsed=false;
      file=prepared;
      preview.src=url;preview.hidden=false;
      download.download=prepared.name;download.href=url;download.hidden=false;
      let canShare=false;
      try {canShare=typeof navigator.share==='function' && !!navigator.canShare?.({files:[prepared]});}catch{/* download remains available */}
      share.hidden=!canShare;share.disabled=!canShare;
      dialog.dataset.ready='true';
      statusKey=canShare?'share-ready':'download-ready';
      paintStatus();
    };
    const palette = night;
    const cached = palettes.get(palette);
    if (cached) {
      try { show(cached); } catch { failed(); }
      return;
    }
    // Let the dialog and loading message paint before creating the full-size canvas.
    // Cancel queued work if the user closes the card or switches palettes in the meantime.
    const retryImage = allowImageRetry;
    allowImageRetry = false;
    renderTimer=window.setTimeout(()=>{
      renderTimer=undefined;
      if (!current()) return;
      if (cardImageGate.skip(retryImage)) { failed(); return; }
      void loadOfflineCardImage()
        .then((mod) => {
          cardImageGate.ok();
          if (!current()) return;
          try {
            const canvas=document.createElement('canvas');
            mod.drawOfflineCard(canvas,data,palette);
            canvas.toBlob((blob)=>{
              if(!current())return;
              if(!blob){failed();return;}
              try {
                const name=`OrbitWatch-${new Date(data.track.peak.tMs).toISOString().slice(0,16).replace(/[:T]/g,'-')}Z.png`;
                const prepared=new File([blob],name,{type:'image/png'});
                show(prepared);
                palettes.set(palette,prepared);
              } catch {failed();}
            },'image/png');
          } catch {failed();}
        })
        .catch(() => {
          cardImageGate.fail();
          failed();
        });
    },48);
  }

  const markUrlUsed = () => { if (url) urlUsed = true; };
  download.addEventListener('click', markUrlUsed);
  download.addEventListener('auxclick', markUrlUsed);
  download.addEventListener('contextmenu', markUrlUsed);
  preview.addEventListener('contextmenu', markUrlUsed);
  theme.addEventListener('click',()=>{night=!night;allowImageRetry=true;make();});
  share.addEventListener('click',()=>{
    const image=file;
    if(!image||typeof navigator.share!=='function')return;
    // Invoke synchronously in the gesture. The file was prepared on modal open.
    try {
      void navigator.share({files:[image]}).catch((err:unknown)=>{
        if(dialog.open&&!(err instanceof DOMException&&err.name==='AbortError')){
          statusKey='share-failed';
          paintStatus();
        }
      });
    }catch{
      statusKey='share-failed';
      paintStatus();
    }
  });
  el('close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{
    if (dialog.open) return;
    token+=1;
    palettes.clear();
    statusKey=null;
    release();
    const opener=entry?.opener;
    entry=null;
    if (opener?.isConnected) {
      opener.focus();
      opener.scrollIntoView({ block: 'nearest' });
    }
  });

  return {
    open(data:OpenCard){
      if(dialog.open)return;
      palettes.clear();
      entry=data;night=data.night;
      paintLabels();
      dialog.showModal();
      allowImageRetry=true;
      make();
    },
    localize(){
      if(!dialog.open)return;
      paintLabels();
      paintStatus();
    },
    close(){if(dialog.open)dialog.close();},
  };
}
type StatusKey = 'loading' | 'error' | 'share-ready' | 'download-ready' | 'share-failed' | null;
