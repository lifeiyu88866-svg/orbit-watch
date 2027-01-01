import type { Lang } from '../i18n';
import { drawOfflineCard, type CardDetails } from './offline-card-image';

interface OpenCard { details: CardDetails; opener: HTMLElement; night: boolean }

export function mountOfflineCard(language: () => Lang) {
  const el = <T extends HTMLElement>(id: string) => document.getElementById(`offline-card-${id}`) as T;
  const dialog = el<HTMLDialogElement>('dialog');
  const preview = el<HTMLImageElement>('preview');
  const download = el<HTMLAnchorElement>('download');
  const share = el<HTMLButtonElement>('share');
  const theme = el<HTMLButtonElement>('theme');
  const state = el('status');
  const t = (zh: string, en: string) => language() === 'zh' ? zh : en;
  let entry: OpenCard | null = null;
  let file: File | null = null;
  let url: string | null = null;
  let urlUsed = false;
  let token = 0;
  let night = false;
  let renderTimer: number | undefined;
  let statusKey: StatusKey = null;
  const palettes = new Map<boolean, File>();

  function paintStatus() {
    state.textContent = statusKey === 'loading' ? t('正在生成观测卡…','Rendering the card…')
      : statusKey === 'error' ? t('这张观测卡未能生成，可以关闭后重试。','The card could not be rendered. Close and try again.')
      : statusKey === 'share-ready' ? t('通过系统分享菜单保存或分享图片。','Use the system share sheet to save or share the image.')
      : statusKey === 'download-ready' ? t('下载 PNG 后，可直接打开图片离线查看。','Download the PNG and open the image offline.')
      : statusKey === 'share-failed' ? t('系统分享没有完成，仍可下载 PNG。','Sharing did not complete. You can still download the PNG.')
      : '';
  }

  function paintLabels() {
    el('title').textContent=t('离线观测卡','Offline observing card');
    el('intro').textContent=t('保存为一张图片，没网也能看。不含精确坐标，数据不会自动更新。',
      'Save a single image for offline viewing. No exact coordinates are included, and the image does not update.');
    el('close').setAttribute('aria-label',t('返回现场引导','Return to the field guide'));
    preview.alt=t('标明当地时间、方向、仰角与天空路线的卫星观测卡','Satellite observing card with local times, directions, elevations, and the sky path');
    share.textContent=t('分享或存图','Share or save image');
    download.textContent=t('下载 PNG','Download PNG');
    theme.textContent=night?t('暗红配色','Dim palette'):t('深蓝配色','Blue palette');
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
    renderTimer=window.setTimeout(()=>{
      renderTimer=undefined;
      if (!current()) return;
      try {
        const canvas=document.createElement('canvas');
        drawOfflineCard(canvas,data,palette);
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
    },48);
  }

  const markUrlUsed = () => { if (url) urlUsed = true; };
  download.addEventListener('click', markUrlUsed);
  download.addEventListener('auxclick', markUrlUsed);
  download.addEventListener('contextmenu', markUrlUsed);
  preview.addEventListener('contextmenu', markUrlUsed);
  theme.addEventListener('click',()=>{night=!night;make();});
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
    if(opener?.isConnected)opener.focus({preventScroll:true});
  });

  return {
    open(data:OpenCard){
      if(dialog.open)return;
      palettes.clear();
      entry=data;night=data.night;
      paintLabels();
      dialog.showModal();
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
