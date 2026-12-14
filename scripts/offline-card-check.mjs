/** Export and native-share handoff checks using a genuine archived ISS pass. */
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const url=new URL(process.env.BASE_URL??'http://127.0.0.1:4173/');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:[
  '--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader',
]});
async function fresh(mobile){
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},
    locale:'zh-CN',hasTouch:mobile,isMobile:mobile,serviceWorkers:'block',acceptDownloads:true});
  const page=await context.newPage(), errors=[];
  page.on('pageerror',error=>errors.push(String(error)));
  await page.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort());
  await page.addInitScript(isMobile=>{
    let n=0;window.requestAnimationFrame=()=>++n;window.cancelAnimationFrame=()=>{};
    const fill=CanvasRenderingContext2D.prototype.fillText;
    window.__cardText=[];
    CanvasRenderingContext2D.prototype.fillText=function(s,...args){
      if(this.canvas.width===1080&&this.canvas.height===1440)window.__cardText.push(String(s));
      return fill.call(this,s,...args);
    };
    Object.defineProperty(navigator,'canShare',{configurable:true,value:({files})=>isMobile&&files?.[0]?.type==='image/png'});
    Object.defineProperty(navigator,'share',{configurable:true,value:async({files})=>{
      const f=files[0];window.__cardShared={name:f.name,type:f.type,size:f.size};
      if(window.__abortShare)throw new DOMException('Canceled','AbortError');
    }});
  },mobile);
  await page.clock.setFixedTime(new Date('2026-12-13T09:00:00Z'));
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:30_000});
  await page.waitForFunction(()=>document.querySelector('#list-rows .row [data-star]'),null,{polling:125,timeout:25_000});
  return {context,page,errors};
}
const click=node=>node.evaluate(element=>element.click());
async function tap(page,node){
  await node.evaluate(element=>element.scrollIntoView({block:'center',inline:'center'}));
  const box=await node.boundingBox();assert(box);
  await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
}
async function openCard(p,action){
  await action(p.locator('#tonight-open'));
  await action(p.locator('#tonight-cities').getByRole('button',{name:'北京',exact:true}));
  const iss=p.locator('.tonight-pass').filter({hasText:'NORAD 25544'}).first();
  await iss.waitFor({state:'visible'});
  await action(iss.getByRole('button',{name:'现场引导'}));
  await p.locator('#field-dialog').waitFor({state:'visible'});
  await action(p.locator('#field-offline'));
  await ready(p);
}
async function ready(p) {
  await p.waitForFunction(()=>{
    const img=document.querySelector('#offline-card-preview');
    return document.querySelector('#offline-card-dialog').dataset.ready==='true'&&img.complete&&img.naturalWidth===1080;
  },null,{polling:125,timeout:18000});
}
async function download(p, action) {
  const event=p.waitForEvent('download');
  await action(p.locator('#offline-card-download'));
  const file=await event;
  assert.match(file.suggestedFilename(), /^OrbitWatch-.*Z\.png$/);
  const bytes=await readFile(await file.path());
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(bytes.readUInt32BE(16),1080);
  assert.equal(bytes.readUInt32BE(20),1440);
  return bytes;
}
async function save(name,bytes){
  if(!process.env.CARD_SHOT)return;
  await mkdir(process.env.CARD_SHOT,{recursive:true});
  await writeFile(process.env.CARD_SHOT+'/'+name+'.png',bytes);
}
try {
  const d=await fresh(false), p=d.page;
  await openCard(p,click);
  assert(await p.locator('#offline-card-share').isHidden());
  const labels=await p.evaluate(()=>window.__cardText);
  assert(labels.some(line=>line.includes('北京')&&line.includes('Asia/Shanghai')));
  assert(!labels.some(line=>/\b39\.90|\b116\.39/.test(line)));
  const blue=await download(p,click);
  await save('offline-card-day',blue);
  await click(p.locator('#offline-card-theme'));
  await ready(p);
  const dim=await download(p,click);
  assert.notDeepEqual(blue,dim);
  await save('offline-card-night',dim);
  const afterTwoRenders=await p.evaluate(()=>window.__cardText.length);
  await click(p.locator('#offline-card-theme'));
  await ready(p);
  assert.equal(await p.evaluate(()=>window.__cardText.length),afterTwoRenders,'Returning to blue reuses its PNG');
  assert.deepEqual(await download(p,click),blue);
  await click(p.locator('#offline-card-theme'));
  await ready(p);
  assert.equal(await p.evaluate(()=>window.__cardText.length),afterTwoRenders,'Returning to dim reuses its PNG');
  assert.deepEqual(await download(p,click),dim);

  const offline=await browser.newContext({offline:true});
  const opened=await offline.newPage();
  await opened.setContent('<img alt="Offline pass snapshot" src="data:image/png;base64,'+blue.toString('base64')+'">');
  await opened.waitForFunction(()=>document.images[0]?.naturalWidth===1080);
  assert.equal(await opened.locator('img').evaluate(i=>i.naturalHeight),1440);
  await offline.close();
  await click(p.locator('#offline-card-close'));
  assert(await p.locator('#field-dialog').isVisible());
  const queued=await p.evaluate(()=>{
    document.querySelector('#field-offline').click();
    const dialog=document.querySelector('#offline-card-dialog');
    const state={open:dialog.open,ready:dialog.dataset.ready,drawn:window.__cardText.length};
    document.querySelector('#offline-card-close').click();
    return state;
  });
  assert.deepEqual(queued,{open:true,ready:'false',drawn:afterTwoRenders},'Dialog opens before drawing');
  // Go through a later browser task so an uncanceled timer could have run.
  await p.evaluate(()=>new Promise(resolve=>setTimeout(resolve,120)));
  assert.equal(await p.evaluate(()=>window.__cardText.length),afterTwoRenders,'Closing early cancels the queued draw');
  await click(p.locator('#field-offline'));
  await ready(p);
  assert((await p.evaluate(()=>window.__cardText.length))>afterTwoRenders,'Reopening starts a fresh card');
  await click(p.locator('#offline-card-close'));
  assert.deepEqual(d.errors,[]);
  await d.context.close();
  console.log('PASS desktop: deferred drawing, canceled work on early close, cached palettes and exact downloadable PNGs, opens offline');

  const m=await fresh(true), q=m.page;
  await openCard(q,node=>tap(q,node));
  assert(await q.locator('#offline-card-share').isVisible());
  assert.equal(await q.locator('#offline-card-dialog').evaluate(node=>node.scrollWidth<=node.clientWidth+2),true);
  assert(!await q.evaluate(()=>window.__cardShared));
  await tap(q,q.locator('#offline-card-share'));
  const handoff=await q.evaluate(()=>window.__cardShared);
  assert.equal(handoff.type,'image/png');
  assert(handoff.size>10000);
  assert.match(handoff.name,/\.png$/);
  let downloaded=false;
  q.on('download',()=>{downloaded=true;});
  await q.evaluate(()=>window.__abortShare=true);
  await tap(q,q.locator('#offline-card-share'));
  assert(!downloaded,'Canceling the share sheet must not download automatically');
  await tap(q,q.locator('#offline-card-close'));
  assert(await q.locator('#field-dialog').isVisible());
  assert.deepEqual(m.errors,[]);
  await m.context.close();
  console.log('PASS phone viewport: local preview, share file handoff via a mock, cancel stays local, no horizontal overflow');
} finally {await browser.close();}
