/** Production browser checks using bundled orbital elements and a fixed observer clock. */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const url=new URL(process.env.BASE_URL??'http://127.0.0.1:4173/');
const KEY='orbit-watch-observing-list-v1';
const before=new Date('2026-12-13T09:00:00Z'), after=new Date('2026-12-13T22:05:00Z');
const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||undefined,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
async function boot(p){
  await p.goto(url.href,{waitUntil:'domcontentloaded',timeout:30_000});
  await p.waitForFunction(()=>document.querySelector('#list-rows .row [data-star]'),null,{polling:125,timeout:25_000});
}
async function fresh(mobile) {
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},
    deviceScaleFactor:process.env.SAVE_SHOT?1.5:1,locale:'zh-CN',hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'});
  const page=await context.newPage(), errors=[];
  page.on('pageerror',error=>errors.push(String(error)));
  await page.route('**/*',route=>new URL(route.request().url()).origin===url.origin?route.continue():route.abort());
  await page.addInitScript(()=>{let n=0;window.requestAnimationFrame=()=>++n;window.cancelAnimationFrame=()=>{};});
  await page.clock.setFixedTime(before);await boot(page);
  return {context,page,errors};
}
async function click(node){await node.evaluate(element=>element.click());}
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
try{
  const d=await fresh(false),p=d.page;
  const pass=await saveFromBeijing(p,click);
  const original=(await read(p))[0];
  await click(pass.getByRole('button',{name:'已保存'}));
  assert(await p.locator('#observe-dialog').isVisible());
  assert.equal((await read(p)).length,1,'Repeated save opens the existing local list');
  await click(p.locator('#observe-close'));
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
  await boot(p);
  await click(p.locator('#tonight-open'));
  await click(p.locator('#observe-open'));
  await click(p.locator('#observe-future .observe-guide'));
  await p.waitForFunction(()=>document.querySelector('.observe-row-note').textContent.includes('没有找到'),null,{polling:125,timeout:20000});
  assert(await p.locator('#field-dialog').isHidden());
  assert.equal((await read(p)).length,1);
  assert.deepEqual(d.errors,[]);
  await d.context.close();
  console.log('PASS desktop: one saved record, location-independent recheck, preserved snapshot, no-match fallback');

  const m=await fresh(true),q=m.page;
  await saveFromBeijing(q,node=>tap(q,node));
  await tap(q,q.locator('#observe-open'));
  assert(await q.locator('#observe-dialog').isVisible());
  assert.equal(await q.locator('#observe-dialog').evaluate(node=>node.scrollWidth<=node.clientWidth+2),true);
  assert.match(await q.locator('.observe-time').first().textContent(),/仰角/);
  assert.equal(await q.locator('#observe-dialog').evaluate(node=>node.scrollWidth<=node.clientWidth+2),true);
  await screen(q,'#observe-dialog','observing-list-mobile');
  await q.clock.setFixedTime(after);
  await boot(q);
  await tap(q,q.locator('#tonight-open'));
  await tap(q,q.locator('#observe-open'));
  const old=q.locator('#observe-past .observe-card').first();
  assert(await old.isVisible());
  await tap(q,old.getByRole('button',{name:'看到了',exact:true}));
  assert.match(await old.locator('.observe-outcome').textContent(),/看到了/);
  assert.equal((await read(q))[0].outcome,'seen');
  await boot(q);
  await tap(q,q.locator('#tonight-open'));
  await tap(q,q.locator('#observe-open'));
  assert.match(await old.locator('.observe-outcome').textContent(),/看到了/);
  await tap(q,old.getByRole('button',{name:'移除',exact:true}));
  assert.equal((await read(q)).length,1);
  await tap(q,old.getByRole('button',{name:'确认移除',exact:true}));
  assert.equal((await read(q)).length,0);
  assert(await old.isHidden());
  assert.deepEqual(m.errors,[]);
  await m.context.close();
  console.log('PASS phone viewport: saved list across reloads, observed history, confirm removal, no horizontal overflow');
}finally{await browser.close();}
