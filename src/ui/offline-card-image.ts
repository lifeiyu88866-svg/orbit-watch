import type { Lang } from '../i18n';
import { skyPointXY, skySegments, type SkyTrack, type SkyTrackPoint } from '../orbit/sky';

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1440;
export interface CardDetails {
  title: string;
  publicSite: string;
  timeZone: string;
  epochMs: number;
  exportedMs: number;
  lang: Lang;
  track: SkyTrack;
  direction(az: number): string;
}

const THEMES = {
  day: { bg:'#061421', panel:'#0c2435', edge:'#477487', ink:'#e9f9ff', sub:'#abd0df', accent:'#91f1d2', warn:'#ffd194', dim:'#a4b6c0' },
  night:{ bg:'#160b09', panel:'#241412', edge:'#744539', ink:'#f6c1ac', sub:'#d3a08e', accent:'#ffa982', warn:'#f8c08c', dim:'#b98170' },
} as const;

function ellipse(ctx: CanvasRenderingContext2D,x:number,y:number,r:number) {
  ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2);
}

function cutText(ctx: CanvasRenderingContext2D, text:string, max:number) {
  if(ctx.measureText(text).width <= max)return text;
  const chars=Array.from(text);
  while(chars.length && ctx.measureText(chars.join('')+'…').width>max)chars.pop();
  return chars.join('')+'…';
}

export function drawOfflineCard(canvas: HTMLCanvasElement, details: CardDetails, night: boolean) {
  canvas.width = CARD_WIDTH; canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Card canvas is unavailable');
  const c=night?THEMES.night:THEMES.day;
  const zh=details.lang==='zh';
  const t=(cn:string,en:string)=>zh?cn:en;
  const font='system-ui, "PingFang SC", "Noto Sans CJK SC", sans-serif';
  const text=(s:string,x:number,y:number,size:number,color:string,max?:number,weight=550,align:CanvasTextAlign='left')=>{
    ctx.font=`${weight} ${size}px ${font}`;ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='alphabetic';
    ctx.fillText(max?cutText(ctx,s,max):s,x,y);
  };
  const line=(x1:number,y1:number,x2:number,y2:number,color:string,weight=2)=>{
    ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
  };
  const panel=(x:number,y:number,w:number,h:number,r:number)=>{
    const color=ctx.fillStyle;
    ctx.fillStyle=c.panel;ctx.strokeStyle=c.edge;ctx.lineWidth=2;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(x,y,w,h,r);
    else ctx.rect(x,y,w,h);
    ctx.fill();ctx.stroke();ctx.fillStyle=color;
  };

  ctx.fillStyle=c.bg;ctx.fillRect(0,0,CARD_WIDTH,CARD_HEIGHT);
  ctx.fillStyle=c.accent;ctx.fillRect(58,56,61,5);
  text('ORBIT WATCH  /  OFFLINE CARD',137,67,25,c.accent);
  text(t('卫星观测卡','Satellite field card'),58,153,68,c.ink,964,730);
  text(details.title,60,220,44,c.ink,957,670);
  text(`${details.publicSite}  ·  ${details.timeZone}`,60,271,30,c.sub,960);

  panel(54,306,972,688,24);
  const cx=540,cy=660,r=258;
  const xy=(p:SkyTrackPoint)=>skyPointXY(p.azDeg,p.elDeg,cx,cy,r);
  ctx.textBaseline='alphabetic';
  for(const alt of [0,10,30,60]){
    ellipse(ctx,cx,cy,r*(1-alt/90));
    ctx.strokeStyle=c.edge;ctx.lineWidth=alt===0?3:1.7;
    ctx.setLineDash(alt===10?[3,6]:[]);ctx.stroke();ctx.setLineDash([]);
    if(alt===30||alt===60)text(`${alt}°`,cx+10,cy-r*(1-alt/90)-8,26,c.sub);
  }
  const letters=t('北 东 南 西','N E S W').split(' ');
  for(let i=0;i<4;i++){
    const edge=skyPointXY(i*90,0,cx,cy,r);
    line(cx,cy,edge.x,edge.y,c.edge);
    const p=skyPointXY(i*90,0,cx,cy,r+30);
    text(letters[i],p.x,p.y+11,32,c.ink,undefined,680,'center');
  }
  ellipse(ctx,cx,cy,5);ctx.fillStyle=c.sub;ctx.fill();
  const segments=skySegments(details.track.samples);
  ctx.lineCap='round';ctx.lineJoin='round';
  for(const favorable of [false,true]){
    const matches=segments.filter(segment=>segment.favorable===favorable);
    ctx.strokeStyle=favorable?c.accent:c.dim;
    ctx.lineWidth=7;ctx.setLineDash(favorable?[]:[10,10]);ctx.beginPath();
    let end=-1;
    for(const {from,to} of matches){
      const a=xy(from),b=xy(to);
      if(end!==from.tMs)ctx.moveTo(a.x,a.y);
      ctx.lineTo(b.x,b.y);end=to.tMs;
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  const path=details.track.samples;
  const stage=[details.track.start,details.track.peak,details.track.end].map(xy);
  for(const fraction of [.66,.78,.35]){
    const i=Math.floor(path.length*fraction), span=Math.max(2,Math.floor(path.length/11));
    const first=path[i-span],last=path[i+span];
    if(!first||!last||!path.slice(i-span,i+span+1).every(Boolean))continue;
    const a=xy(first), b=xy(last), dx=b.x-a.x, dy=b.y-a.y, len=Math.hypot(dx,dy);
    const x=(a.x+b.x)/2,y=(a.y+b.y)/2;
    if(len<20||stage.some(p=>Math.hypot(p.x-x,p.y-y)<37))continue;
    const u=dx/len,v=dy/len;
    ctx.fillStyle=c.ink;ctx.beginPath();ctx.moveTo(x+19*u,y+19*v);
    ctx.lineTo(x-13*u-10*v,y-13*v+10*u);ctx.lineTo(x-13*u+10*v,y-13*v-10*u);ctx.closePath();ctx.fill();
    break;
  }
  const marker = (kind:number,x:number,y:number) => {
    ctx.lineWidth=4;
    if(kind===2){
      ctx.fillStyle=c.dim;ctx.fillRect(x-10,y-10,20,20);
    }else{
      ellipse(ctx,x,y,kind===0?12:11);ctx.fillStyle=kind===0?c.bg:c.warn;ctx.fill();
      if(kind===0){ctx.strokeStyle=c.accent;ctx.stroke();}
    }
  };
  stage.forEach((p,i)=>marker(i,p.x,p.y));

  const date = new Intl.DateTimeFormat(zh?'zh-CN':'en-GB', {
    timeZone:details.timeZone,month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',
  });
  const utc = new Intl.DateTimeFormat(zh?'zh-CN':'en-GB', {
    timeZone:'UTC',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',
  });
  const markers = [details.track.start,details.track.peak,details.track.end];
  const labels = [
    details.track.startsAtThreshold?t('开始找','Look up'):t('图示开始','Path start'),
    t('最高点','Highest'),
    details.track.endsAtThreshold?t('结束','Ends'):t('图示结束','Path end'),
  ];
  for (const [i,p] of markers.entries()) {
    const y=1023+i*80;
    panel(54,y,972,64,12);
    marker(i,90,y+33);
    text(labels[i],115,y+44,32,c.ink,163,720);
    text(date.format(p.tMs),288,y+44,30,c.ink,301,660);
    text(details.direction(p.azDeg),604,y+44,30,c.sub,223,620);
    text(t('仰角','el.')+` ${Math.round(p.elDeg)}°`,1000,y+44,30,c.ink,169,660,'right');
  }
  text(t('北上东右 · 圆心是头顶 · 实线表示卫星受光且当地较暗。','North up, east right, center overhead. Solid = favorable lighting.'),56,1303,25,c.sub,968);
  const stale = details.exportedMs - details.epochMs > 72 * 3_600_000;
  text(`${t('轨道根数：','Elements: ')}${utc.format(details.epochMs)} UTC  ·  ${stale?t('数据较旧，仅供参考','Older data · approximate'):t('按观测地点的当地时间','Times local to the observing site')}`,56,1344,23,stale?c.warn:c.sub,968);
  text(t('这张图是预测快照，不会自动更新；云层和遮挡会影响观测。','Prediction snapshot; this image does not update. Clouds and obstacles matter.'),56,1385,24,c.warn,968,620);
}
