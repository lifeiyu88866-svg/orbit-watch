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
  let token = 0;
  let night = false;

  function release() {
    file = null;
    if (url) {
      const old = url;
      // A just-clicked browser download may still be opening the blob.
      window.setTimeout(() => URL.revokeObjectURL(old), 15000);
      url = null;
    }
    preview.hidden = true;
    preview.removeAttribute('src');
    download.hidden = true;
    download.removeAttribute('href');
    share.hidden = true;
    share.disabled = true;
  }

  function make() {
    const data=entry?.details;
    if (!data) return;
    const request=++token;
    release();
    theme.textContent=night?t('暗红配色','Dim palette'):t('深蓝配色','Blue palette');
    theme.setAttribute('aria-pressed',String(night));
    dialog.dataset.ready='false';
    state.textContent=t('正在生成观测卡…','Rendering the card…');
    const failed = () => {
      if (request !== token || !dialog.open) return;
      state.textContent=t('这张观测卡未能生成，可以关闭后重试。','The card could not be rendered. Close and try again.');
      dialog.dataset.ready='error';
    };
    try {
      const canvas=document.createElement('canvas');
      drawOfflineCard(canvas,data,night);
      canvas.toBlob((blob)=>{
        if(request!==token||!dialog.open)return;
        if(!blob){failed();return;}
        try {
          const name=`OrbitWatch-${new Date(data.track.peak.tMs).toISOString().slice(0,16).replace(/[:T]/g,'-')}Z.png`;
          const prepared=new File([blob],name,{type:'image/png'});
          file=prepared;
          url=URL.createObjectURL(blob);
          preview.src=url;preview.hidden=false;
          download.download=name;download.href=url;download.hidden=false;
          let canShare=false;
          try {canShare=typeof navigator.share==='function' && !!navigator.canShare?.({files:[prepared]});}catch{/* download remains available */}
          share.hidden=!canShare;share.disabled=!canShare;
          dialog.dataset.ready='true';
          state.textContent=canShare?t('通过系统分享菜单保存或分享图片。','Use the system share sheet to save or share the image.')
            :t('下载 PNG 后，可直接打开图片离线查看。','Download the PNG and open the image offline.');
        } catch {failed();}
      },'image/png');
    } catch {failed();}
  }

  theme.addEventListener('click',()=>{night=!night;make();});
  share.addEventListener('click',()=>{
    const image=file;
    if(!image||typeof navigator.share!=='function')return;
    // Invoke synchronously in the gesture. The file was prepared on modal open.
    try {
      void navigator.share({files:[image]}).catch((err:unknown)=>{
        if(dialog.open&&!(err instanceof DOMException&&err.name==='AbortError')){
          state.textContent=t('系统分享没有完成，仍可下载 PNG。','Sharing did not complete. You can still download the PNG.');
        }
      });
    }catch{
      state.textContent=t('系统分享没有完成，仍可下载 PNG。','Sharing did not complete. You can still download the PNG.');
    }
  });
  el('close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{
    token+=1;
    release();
    const opener=entry?.opener;
    entry=null;
    if(opener?.isConnected)opener.focus({preventScroll:true});
  });

  return {
    open(data:OpenCard){
      if(dialog.open)return;
      entry=data;night=data.night;
      el('title').textContent=t('离线观测卡','Offline observing card');
      el('intro').textContent=t('保存为一张图片，没网也能看。不含精确坐标，数据不会自动更新。',
        'Save a single image for offline viewing. No exact coordinates are included, and the image does not update.');
      el('close').setAttribute('aria-label',t('返回现场引导','Return to the field guide'));
      preview.alt=t('标明当地时间、方向、仰角与天空路线的卫星观测卡','Satellite observing card with local times, directions, elevations, and the sky path');
      share.textContent=t('分享或存图','Share or save image');
      download.textContent=t('下载 PNG','Download PNG');
      dialog.showModal();
      make();
    },
    close(){if(dialog.open)dialog.close();},
  };
}
