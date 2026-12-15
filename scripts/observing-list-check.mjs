/** Production browser checks using bundled orbital elements and a fixed observer clock. */
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const url=new URL(process.env.BASE_URL??'http://127.0.0.1:4173/');
const KEY='orbit-watch-observing-list-v1';
const before=new Date('2026-12-13T09:00:00Z'), after=new Date('2026-12-13T22:05:00Z');
const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||undefined,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-accelerated-2d-canvas'],
});
async function boot(p){
  await p.goto(url.href,{waitUntil:'domcontentloaded',timeout:30_000});
  await p.waitForFunction(()=>document.querySelector('#list-rows .row [data-star]'),null,{polling:125,timeout:25_000});
}
async function fresh(mobile) {
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},
    deviceScaleFactor:process.env.SAVE_SHOT?1.5:1,locale:'zh-CN',hasTouch:mobile,isMobile:mobile,serviceWorkers:'block',acceptDownloads:true});
  const errors=[];
  await context.route('**/*',route=>new URL(route.request().url()).origin===url.origin?route.continue():route.abort());
  const page=await context.newPage();
  page.on('pageerror',error=>errors.push(String(error)));
  await page.clock.setFixedTime(before);
  await page.addInitScript(()=>{
    // Step the real frame loop on demand so software WebGL stays responsive.
    const pending=new Map();
    let id=0, draws=0, frameTime;
    window.requestAnimationFrame=fn=>{pending.set(++id,fn);return id;};
    window.cancelAnimationFrame=key=>pending.delete(key);
    const gl=WebGL2RenderingContext.prototype;
    for(const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
      const draw=gl[name];
      gl[name]=function(...args){
        if(this.canvas.id==='globe')draws++;
        return draw.apply(this,args);
      };
    }
    window.stepGlobe=(elapsed=50)=>{
      const frame=[...pending.values()];
      pending.clear();
      draws=0;
      frameTime=(frameTime??performance.now())+elapsed;
      for(const fn of frame)fn(frameTime);
      return draws;
    };
  });
  await boot(page);
  return {context,page,errors};
}
async function click(node){await node.evaluate(element=>element.click());}
// The open attribute disappears before the queued close handler finishes.
async function closeBeforeReopening(button){
  await button.evaluate(node=>new Promise(resolve=>{
    node.closest('dialog').addEventListener('close',()=>resolve(),{once:true});
    node.click();
  }));
}
async function tap(page,node){
  await node.evaluate(element=>element.scrollIntoView({block:'center',inline:'center'}));
  const box=await node.boundingBox();assert(box);
  await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
}
const city=(p,name)=>p.locator('#tonight-cities').getByRole('button',{name,exact:true});
const read=(p)=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)).items,KEY);
async function saveFromBeijing(p,action){
  await action(p.locator('#tonight-open'));
  await action(city(p,'北京'));
  const pass=p.locator('.tonight-pass').filter({hasText:'NORAD 25544'}).first();
  await pass.waitFor({state:'visible'});
  await action(pass.getByRole('button',{name:'保存过境'}));
  assert.equal((await read(p)).length,1);
  assert.match((await read(p))[0].place.label,/Beijing/);
  return pass;
}
async function screen(page,id,file){
  if(!process.env.SAVE_SHOT)return;
  await mkdir(process.env.SAVE_SHOT,{recursive:true});
  const clip=await page.locator(id).boundingBox(),c=await page.context().newCDPSession(page);
  const {data}=await c.send('Page.captureScreenshot',{format:'png',clip:{...clip,scale:1.5},captureBeyondViewport:true});
  await c.detach();
  await writeFile(process.env.SAVE_SHOT+'/'+file+'.png',Buffer.from(data,'base64'));
}
async function checkShell(fallback) {
  const {context,page:p,errors}=await fresh(true);
  await saveFromBeijing(p,click);
  await closeBeforeReopening(p.locator('#tonight-close'));
  const count=997;
  const sample=JSON.parse(await readFile(new URL('../public/data/fallback-omm.json',import.meta.url),'utf8')).satellites[0].omm;
  const fixture=Array.from({length:count},(_,i)=>({...sample,NORAD_CAT_ID:90000+i,OBJECT_NAME:'SHELL TEST '+i,MEAN_ANOMALY:i%360}));
  await p.route('https://celestrak.org/**?GROUP=starlink&FORMAT=JSON',r=>r.fulfill({json:fixture,headers:{'access-control-allow-origin':'*'}}));
  await p.evaluate(({fallback,count})=>{
    const work=window.shellWork={ready:false,requests:[],replies:0,updates:0,density:[],titles:[],plots:[]};
    const ctx=CanvasRenderingContext2D.prototype, text=ctx.fillText;
    ctx.fillText=function(label,...args){
      if(this.canvas.id==='distro'){
        if(label.includes(' plotted'))work.plots.push(parseInt(label,10));
        if(label.includes('UTC') || label.includes('Starlink'))work.titles.push(label);
      }
      return text.call(this,label,...args);
    };
    // Count actual writes of propagated fixture states on the main thread.
    const set=Map.prototype.set;
    Map.prototype.set=function(id,value){
      if(typeof id==='number' && id>=90000 && id<90000+count && Number.isFinite(value?.speedKms))work.updates++;
      return set.call(this,id,value);
    };
    const post=Worker.prototype.postMessage;
    Worker.prototype.postMessage=function(message,...args){
      if(message.type==='propagate')work.requests.push(message.timeMs);
      if(message.type==='density')work.density.push(message.starlinkLatLon.filter(Number.isFinite).length/2);
      return post.call(this,message,...args);
    };
    window.Worker=class extends Worker {
      constructor(url,options) {
        const shell=String(url).includes('shell.worker');
        if(shell && fallback){work.ready=true;throw new Error('No shell worker');}
        super(url,options);
        if(shell)this.addEventListener('message',event=>{
          const {data}=event;
          if(data.type==='positions' && work.hold){
            event.stopImmediatePropagation();
            window.releaseShell=()=>{
              delete window.releaseShell;
              work.hold=false;
              this.dispatchEvent(new MessageEvent('message',{data}));
            };
            return;
          }
          if(data.type==='ready')work.ready=true;
          if(data.type==='positions')work.replies++;
        });
      }
    };
  },{fallback,count});
  const touch=id=>tap(p,p.locator('#'+id));
  const step=()=>p.evaluate(()=>window.stepGlobe());
  const work=()=>p.evaluate(()=>window.shellWork);
  const settle=()=>p.waitForFunction(()=>window.shellWork.requests.length===window.shellWork.replies,null,{polling:30,timeout:10000});
  await touch('toggle-starlink');
  await p.waitForFunction(()=>window.shellWork.ready && document.querySelector('#toggle-starlink.on'),null,{polling:50});
  await click(p.locator('#play'));
  for(let i=0;i<2;i++){assert(await step()>0);await settle();}
  const visible=await work();
  assert.equal(visible.requests.length,fallback?0:2);
  assert.equal(visible.updates,fallback?480:0);
  await touch('observe-shortcut');
  for(const id of ['observe-dialog','field-dialog','offline-card-dialog']){
    if(id==='field-dialog')await click(p.locator('.observe-guide').first());
    if(id==='offline-card-dialog')await click(p.locator('#field-offline'));
    await p.locator('#'+id).waitFor({state:'visible'});
    for(let i=0;i<4;i++)assert.equal(await step(),0);
    assert.deepEqual(await work(),visible,'No bulk Starlink work under '+id);
  }
  await p.locator('#offline-card-download').waitFor({state:'visible'});
  assert.match(await p.locator('#clock').textContent(),/09:00:42 UTC/);
  for(const id of ['offline-card-close','field-close','observe-close'])await closeBeforeReopening(p.locator('#'+id));
  assert(await step()>0);
  await settle();
  if(fallback)assert.equal((await work()).updates-visible.updates,240);
  else assert.deepEqual((await work()).requests.slice(2),[before.getTime()+45000]);

  await touch('toggle-starlink');
  const disabled=await work();
  await step();
  assert.deepEqual(await work(),disabled);
  await touch('toggle-starlink');
  await touch('observe-shortcut');
  assert.equal(await step(),0);
  assert.deepEqual(await work(),disabled);
  await closeBeforeReopening(p.locator('#observe-close'));
  await step();
  await settle();
  if(fallback){
    assert.equal((await work()).updates-disabled.updates,240);
    await touch('view-density');
    assert.deepEqual((await work()).density,[240],'Only the resumed CPU batch has fresh coordinates');
  }else{
    assert.equal((await work()).requests.at(-1),before.getTime()+54000);
    const waitFor=fn=>p.waitForFunction(fn,null,{polling:30,timeout:10000});
    const reopenMap=async()=>{
      const visible=await work();
      await touch('observe-shortcut');
      for(let i=0;i<12;i++)await step();
      assert.deepEqual(await work(),visible);
      await p.evaluate(()=>window.shellWork.hold=true);
      await touch('observe-close');
      await step(); // Inspect the first visible frame before allowing a shell reply.
      return work();
    };
    await touch('view-density');
    await waitFor(()=>window.shellWork.titles.length>=2);
    const density=await reopenMap();
    assert.deepEqual(density.density,[count,0],'Request live catalog density without stale shell points');
    await waitFor(()=>window.releaseShell && window.shellWork.titles.length>=4);
    const titles=(await work()).titles;
    assert.match(titles.at(-2),/^[1-9].*09:01:33 UTC/);
    assert(titles.at(-1).includes(' 0/'+count));
    await p.evaluate(()=>window.releaseShell());
    await step();
    assert.deepEqual((await work()).density,[count,0,count],'Fresh shell replaces catalog-only density');
    await settle();
    await waitFor(()=>window.shellWork.titles.length>=6);

    await touch('view-distro');
    const {plots}=await reopenMap();
    assert.equal(plots.length,2);
    assert(plots[1]>0 && plots[1]===plots[0]-count,'Only catalog points return on the first frame');
    await waitFor(()=>!!window.releaseShell);
    await p.evaluate(()=>window.stepGlobe(550));
    assert.equal((await work()).plots[2],plots[1],'Catalog keeps drawing with no shell reply');
    await touch('toggle-starlink');
    await step();
    await p.evaluate(()=>window.releaseShell());
    await touch('toggle-starlink');
    await touch('view-distro');
    assert.equal((await work()).plots.at(-1),plots[1],'Disabled reply never becomes visible');
    await step();
    await settle();
    await step();
    assert.equal((await work()).plots.at(-1),plots[0]);
  }
  assert.deepEqual(errors,[]);
  await context.close();
  console.log('PASS mobile Starlink',fallback?'CPU fallback':'worker','list, guide, offline card, toggle and current-time resume');
}
try{
  const d=await fresh(false),p=d.page;
  const direct=p.locator('#observe-shortcut');
  await direct.focus();
  await p.keyboard.press('Enter');
  assert(await p.locator('#observe-dialog').isVisible());
  assert(await p.locator('#tonight-dialog').isHidden());
  await click(p.locator('#observe-dialog').getByRole('button',{name:'去今晚观测找过境'}));
  await p.locator('#tonight-dialog').waitFor({state:'visible'});
  await closeBeforeReopening(p.locator('#tonight-close'));
  await p.locator('#tonight-dialog').waitFor({state:'hidden',timeout:10000});
  const pass=await saveFromBeijing(p,click);
  assert.match(await direct.textContent(),/· 1$/);
  const original=(await read(p))[0];
  await click(pass.getByRole('button',{name:'已保存'}));
  assert(await p.locator('#observe-dialog').isVisible());
  assert.equal((await read(p)).length,1,'Repeated save opens the existing local list');
  await closeBeforeReopening(p.locator('#observe-close'));
  // Change the main view’s city. The saved-plan forecast must still use Beijing.
  await click(city(p,'新加坡'));
  await click(p.locator('#observe-open'));
  const record=p.locator('#observe-future .observe-card').first();
  assert.match(await record.locator('.observe-site').textContent(),/北京/);
  await click(record.getByRole('button',{name:'复核并打开引导'}));
  await p.locator('#field-dialog').waitFor({state:'visible',timeout:18000});
  assert.match(await p.locator('#field-subtitle').textContent(),/北京/);
  assert.match(await p.locator('#field-plan-notice').textContent(),/本次复核.*原清单时间仍保留/);
  assert.deepEqual((await read(p))[0],original);
  await click(p.locator('#field-close'));
  assert(await p.locator('#observe-dialog').isVisible());
  // Shift the saved estimate to an empty part of the fixture’s night.
  await p.evaluate(key=>{
    const doc=JSON.parse(localStorage.getItem(key)), item=doc.items[0];
    for(const n of ['peakMs','riseMs','setMs']) item[n]+=35*60000;
    localStorage.setItem(key,JSON.stringify(doc));
  },KEY);
  await click(p.locator('#observe-close'));
  await p.locator('#observe-dialog').waitFor({state:'hidden'});
  await click(p.locator('#tonight-close'));
  await p.locator('#tonight-dialog').waitFor({state:'hidden'});
  await click(p.locator('#observe-shortcut'));
  assert(await p.locator('#tonight-dialog').isHidden());
  await p.locator('#observe-dialog').waitFor({state:'visible',timeout:7000});
  await p.locator('#observe-future .observe-guide').waitFor({state:'visible',timeout:7000});
  await click(p.locator('#observe-future .observe-guide'));
  await p.waitForFunction(()=>document.querySelector('.observe-row-note').textContent.includes('没有找到'),null,{polling:125,timeout:20000});
  assert(await p.locator('#field-dialog').isHidden());
  assert.equal((await read(p)).length,1);
  assert.deepEqual(d.errors,[]);
  await d.context.close();
  console.log('PASS desktop: keyboard toolbar shortcut, empty-state planner handoff, independent recheck and no-match fallback');

  const m=await fresh(true),q=m.page;
  const stepGlobe=()=>q.evaluate(()=>window.stepGlobe());
  assert(await stepGlobe()>0,'The visible globe must draw');
  await saveFromBeijing(q,click);
  assert.equal(await stepGlobe(),0,'Tonight’s sky covers the globe');
  await click(q.locator('#tonight-close'));
  assert(await stepGlobe()>0,'Closing Tonight’s sky restores the globe');
  await tap(q,q.locator('#observe-shortcut'));
  assert(await q.locator('#observe-dialog').isVisible());
  assert(await q.locator('#tonight-dialog').isHidden());
  assert.equal(await stepGlobe(),0,'The standalone list covers the globe');
  assert.match(await q.locator('.observe-time').first().textContent(),/仰角/);
  assert.equal(await q.locator('#observe-dialog').evaluate(node=>node.scrollWidth<=node.clientWidth+2),true);
  await screen(q,'#observe-dialog','observing-list-mobile');
  await click(q.locator('#observe-future .observe-guide'));
  await q.locator('#field-dialog').waitFor({state:'visible',timeout:18000});
  const countdown=await q.locator('#field-count').textContent();
  await q.clock.setFixedTime(new Date(before.getTime()+10_000));
  await q.waitForFunction(old=>document.querySelector('#field-count').textContent!==old,countdown,{polling:100});
  assert.equal(await stepGlobe(),0,'Rechecking a pass keeps the globe covered');
  assert.match(await q.locator('#clock').textContent(),/09:00:10 UTC/,'The standalone list keeps real time');
  // Activate the nested export in DOM; the dedicated card suite also exercises touch.
  await click(q.locator('#field-offline'));
  await q.locator('#offline-card-dialog').waitFor({state:'visible',timeout:18000});
  const downloadLink=q.locator('#offline-card-download');
  await downloadLink.waitFor({state:'visible',timeout:15000});
  assert.equal(await stepGlobe(),0,'The offline card does not wake the globe');
  const [download]=await Promise.all([q.waitForEvent('download',{timeout:15000}),click(downloadLink)]);
  const png=await readFile(await download.path());
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),1080);
  assert.equal(png.readUInt32BE(20),1440);
  await click(q.locator('#offline-card-close'));
  await q.locator('#offline-card-dialog').waitFor({state:'hidden'});
  await click(q.locator('#field-close'));
  await q.waitForFunction(()=>document.activeElement?.classList.contains('observe-guide'),null,{polling:100,timeout:12000});
  assert.equal(await stepGlobe(),0,'Returning to the list keeps the globe covered');
  await click(q.locator('#observe-close'));
  await q.waitForFunction(()=>document.activeElement?.id==='observe-shortcut',null,{polling:100,timeout:12000});
  assert(await stepGlobe()>0,'The first frame back on the globe must draw');
  await click(q.locator('#play'));
  await q.clock.setFixedTime(after);
  await tap(q,q.locator('#observe-shortcut'));
  assert.equal(await stepGlobe(),0,'Reopening the list suspends drawing during playback');
  assert.match(await q.locator('#clock').textContent(),/09:00:13 UTC/,'50 ms at 60× advances the simulation by three seconds');
  const old=q.locator('#observe-past .observe-card').first();
  assert(await old.isVisible());
  await click(old.getByRole('button',{name:'看到了',exact:true}));
  assert.match(await old.locator('.observe-outcome').textContent(),/看到了/);
  assert.equal((await read(q))[0].outcome,'seen');
  await closeBeforeReopening(q.locator('#observe-close'));
  await q.locator('#observe-dialog').waitFor({state:'hidden'});
  assert(await stepGlobe()>0,'The globe also resumes during playback');
  await click(q.locator('#observe-shortcut'));
  assert.match(await old.locator('.observe-outcome').textContent(),/看到了/);
  await click(old.getByRole('button',{name:'移除',exact:true}));
  assert.equal((await read(q)).length,1);
  await click(old.getByRole('button',{name:'确认移除',exact:true}));
  assert.equal((await read(q)).length,0);
  assert.doesNotMatch(await q.locator('#observe-shortcut').textContent(),/· \d/);
  assert(await old.isHidden());
  assert.deepEqual(m.errors,[]);
  await m.context.close();
  console.log('PASS phone viewport: globe suspension and resumption, playback, guide countdown, 1080×1440 PNG, focus, history and removal');
  await checkShell(false);
  await checkShell(true);
}finally{await browser.close();}
