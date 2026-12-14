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
  await context.addInitScript(()=>{let n=0;window.requestAnimationFrame=()=>++n;window.cancelAnimationFrame=()=>{};});

  const page=await context.newPage();
  page.on('pageerror',error=>errors.push(String(error)));
  await page.clock.setFixedTime(before);
  await boot(page);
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
  const direct=p.locator('#observe-shortcut');
  await direct.focus();
  await p.keyboard.press('Enter');
  assert(await p.locator('#observe-dialog').isVisible());
  assert(await p.locator('#tonight-dialog').isHidden());
  await click(p.locator('#observe-dialog').getByRole('button',{name:'去今晚观测找过境'}));
  await p.locator('#tonight-dialog').waitFor({state:'visible'});
  await click(p.locator('#tonight-close'));
  await p.locator('#tonight-dialog').waitFor({state:'hidden',timeout:10000});
  const pass=await saveFromBeijing(p,click);
  assert.match(await direct.textContent(),/· 1$/);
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
  await saveFromBeijing(q,click);
  await click(q.locator('#tonight-close'));
  await tap(q,q.locator('#observe-shortcut'));
  assert(await q.locator('#observe-dialog').isVisible());
  assert(await q.locator('#tonight-dialog').isHidden());
  assert.equal(await q.locator('#observe-dialog').evaluate(node=>node.scrollWidth<=node.clientWidth+2),true);
  assert.match(await q.locator('.observe-time').first().textContent(),/仰角/);
  assert.equal(await q.locator('#observe-dialog').evaluate(node=>node.scrollWidth<=node.clientWidth+2),true);
  await screen(q,'#observe-dialog','observing-list-mobile');
  await click(q.locator('#observe-future .observe-guide'));
  await q.locator('#field-dialog').waitFor({state:'visible',timeout:18000});
  // Activate the nested export in DOM; the dedicated card suite also exercises touch.
  await click(q.locator('#field-offline'));
  await q.locator('#offline-card-dialog').waitFor({state:'visible',timeout:18000});
  const downloadLink=q.locator('#offline-card-download');
  await downloadLink.waitFor({state:'visible',timeout:15000});
  const [download]=await Promise.all([q.waitForEvent('download',{timeout:15000}),click(downloadLink)]);
  const png=await readFile(await download.path());
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),1080);
  assert.equal(png.readUInt32BE(20),1440);
  await click(q.locator('#offline-card-close'));
  await q.locator('#offline-card-dialog').waitFor({state:'hidden'});
  await click(q.locator('#field-close'));
  await q.waitForFunction(()=>document.activeElement?.classList.contains('observe-guide'),null,{polling:100,timeout:12000});
  await click(q.locator('#observe-close'));
  await q.waitForFunction(()=>document.activeElement?.id==='observe-shortcut',null,{polling:100,timeout:12000});
  await q.clock.setFixedTime(after);
  await click(q.locator('#observe-shortcut'));
  const old=q.locator('#observe-past .observe-card').first();
  assert(await old.isVisible());
  await click(old.getByRole('button',{name:'看到了',exact:true}));
  assert.match(await old.locator('.observe-outcome').textContent(),/看到了/);
  assert.equal((await read(q))[0].outcome,'seen');
  await click(q.locator('#observe-close'));
  await q.locator('#observe-dialog').waitFor({state:'hidden'});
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
  console.log('PASS phone viewport: direct shortcut to guide, downloaded 1080×1440 PNG, focus return, preserved history and removal');
}finally{await browser.close();}
