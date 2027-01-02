import type { Lang } from '../i18n';
import { drawOfflineCard, type CardDetails } from './offline-card-image';

const CARD_UI: Record<string, string> = {
  en: 'Rendering the card…|The card could not be rendered. Close and try again.|Use the system share sheet to save or share the image.|Download the PNG and open the image offline.|Sharing did not complete. You can still download the PNG.|Offline observing card|Save a single image for offline viewing. No exact coordinates are included, and the image does not update.|Return to the field guide|Satellite observing card with local times, directions, elevations, and the sky path|Share or save image|Download PNG|Dim palette|Blue palette',
  zh: '正在生成观测卡…|这张观测卡未能生成，可以关闭后重试。|通过系统分享菜单保存或分享图片。|下载 PNG 后，可直接打开图片离线查看。|系统分享没有完成，仍可下载 PNG。|离线观测卡|保存为一张图片，没网也能看。不含精确坐标，数据不会自动更新。|返回现场引导|标明当地时间、方向、仰角与天空路线的卫星观测卡|分享或存图|下载 PNG|暗红配色|深蓝配色',
  ja: '観測カードを作成中…|カードを作成できませんでした。閉じて再試行してください。|システムの共有シートで画像を保存・共有できます。|PNG をダウンロードすればオフラインで開けます。|共有を完了できませんでした。PNG のダウンロードは可能です。|オフライン観測カード|オフライン確認用の1枚画像に保存します。正確な座標は含まず、画像は自動更新されません。|現場ガイドに戻る|現地時刻・方位・仰角・空の経路を含む衛星観測カード|共有または保存|PNG をダウンロード|暗赤パレット|濃青パレット',
  ko: '관측 카드를 만드는 중…|카드를 만들지 못했습니다. 닫은 뒤 다시 시도하세요.|시스템 공유 시트로 이미지를 저장하거나 공유하세요.|PNG를 내려받으면 오프라인에서 볼 수 있습니다.|공유가 완료되지 않았습니다. PNG는 계속 내려받을 수 있습니다.|오프라인 관측 카드|오프라인 보기용 이미지 한 장으로 저장합니다. 정확한 좌표는 포함되지 않으며 자동 갱신되지 않습니다.|현장 안내로 돌아가기|현지 시각·방위·고도·하늘 경로가 담긴 위성 관측 카드|공유 또는 저장|PNG 내려받기|어두운 적색 테마|진청색 테마',
  ru: 'Создание карты…|Не удалось создать карту. Закройте и попробуйте снова.|Сохраните или отправьте изображение через системное меню «Поделиться».|Скачайте PNG, чтобы открывать изображение без сети.|Отправка не завершилась. PNG всё ещё можно скачать.|Офлайн-карта наблюдений|Сохраните одно изображение для просмотра без сети. Точных координат нет, карта не обновляется.|Назад к гиду на месте|Карта наблюдений с местным временем, направлениями, высотой и трассой|Поделиться или сохранить|Скачать PNG|Тёмно-красная палитра|Синяя палитра',
  es: 'Generando la tarjeta…|No se pudo generar la tarjeta. Cierra e inténtalo de nuevo.|Usa la hoja para compartir del sistema para guardar o enviar la imagen.|Descarga el PNG para abrir la imagen sin conexión.|No se completó el envío. Aún puedes descargar el PNG.|Tarjeta sin conexión|Guarda una imagen para verla sin conexión. Sin coordenadas exactas y sin actualización automática.|Volver a la guía|Tarjeta de observación con hora local, rumbos, elevación y trayectoria|Compartir o guardar|Descargar PNG|Paleta rojiza|Paleta azul',
  pt: 'Gerando o cartão…|Não foi possível gerar o cartão. Feche e tente novamente.|Use o menu de compartilhamento do sistema para salvar ou enviar a imagem.|Baixe o PNG para abrir a imagem offline.|O compartilhamento não foi concluído. Você ainda pode baixar o PNG.|Cartão offline|Salve uma imagem para ver offline. Sem coordenadas exatas e sem atualização automática.|Voltar ao guia|Cartão de observação com hora local, rumos, elevação e trajetória|Compartilhar ou salvar|Baixar PNG|Paleta vermelha|Paleta azul',
  fr: 'Génération de la fiche…|Impossible de générer la fiche. Fermez et réessayez.|Utilisez le menu de partage du système pour enregistrer ou partager l’image.|Téléchargez le PNG pour consulter l’image hors ligne.|Le partage n’a pas abouti. Vous pouvez toujours télécharger le PNG.|Fiche hors ligne|Enregistrez une image pour la voir hors ligne. Sans coordonnées exactes et sans mise à jour.|Retour au guide|Fiche d’observation avec heures locales, azimuts, hauteur et trajectoire|Partager ou enregistrer|Télécharger le PNG|Palette rouge|Palette bleue',
};

export function offlineCardLabels(lang: string) {
  const p = (CARD_UI[lang] ?? CARD_UI.en).split('|');
  return {
    loading: p[0], error: p[1], shareReady: p[2], downloadReady: p[3], shareFailed: p[4],
    title: p[5], intro: p[6], backAria: p[7], previewAlt: p[8], share: p[9], download: p[10],
    dimPalette: p[11], bluePalette: p[12],
  };
}

interface OpenCard { details: CardDetails; opener: HTMLElement; night: boolean }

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
