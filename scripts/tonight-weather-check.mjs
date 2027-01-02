/** Deterministic browser checks: orbit samples are bundled; the cloud API is mocked. */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const url=new URL(process.env.BASE_URL??'http://127.0.0.1:4173/');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const day=Date.parse('2026-12-13T00:00:00Z')/1000;
const utcHours=Array.from({length:72},(_,i)=>day+i*3600);
const sample=utcHours.map((_,i)=>i===22?18:(i*29+15)%100);
const payload={utc_offset_seconds:0,hourly_units:{cloud_cover:'%',time:'unixtime'},hourly:{time:utcHours,cloud_cover:sample}};
async function fresh(mobile) {
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},
    deviceScaleFactor:process.env.CLOUD_SHOT?1.5:1,locale:'zh-CN',timezoneId:'America/Los_Angeles',
    hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'});
  const page=await context.newPage(), calls=[], errors=[];
  page.on('pageerror',error=>errors.push(String(error)));
  await page.route('**/*',async route=>{
    const link=new URL(route.request().url());
    if(link.hostname==='api.open-meteo.com'&&link.pathname==='/v1/forecast'){
      calls.push(link);
      const singapore=Number(link.searchParams.get('latitude'))<5;
      await route.fulfill({status:singapore?503:200,contentType:'application/json',
        headers:{'access-control-allow-origin':'*'},body:JSON.stringify(singapore?{error:true}:payload)});
    } else if(link.origin===url.origin) await route.continue();
    else await route.abort();
  });
  await page.addInitScript(()=>{let n=0;window.requestAnimationFrame=()=>++n;window.cancelAnimationFrame=()=>{};});
  await page.clock.setFixedTime(new Date('2026-12-13T09:00:00Z'));
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:30_000});
  await page.waitForFunction(()=>document.querySelector('#list-rows .row [data-star]'),null,{polling:125,timeout:25_000});
  return {context,page,calls,errors};
}
const click=async node=>node.evaluate(element=>element.click());
async function tap(page,node){
  await node.evaluate(element=>element.scrollIntoView({block:'center',inline:'center'}));
  const box=await node.boundingBox();assert(box);
  await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
}
const city=(p,name)=>p.locator('#tonight-cities').getByRole('button',{name,exact:true});
async function status(p,expected){
  await p.waitForFunction(value=>document.querySelector('#tonight-weather').dataset.state===value,expected,{polling:125,timeout:12_000});
}
async function counted(p){
  await p.waitForFunction(()=>document.querySelector('#tonight-status').textContent.includes('已计算'),null,{polling:125,timeout:20_000});
}
async function shot(p, name) {
  if(!process.env.CLOUD_SHOT) return;
  await mkdir(process.env.CLOUD_SHOT,{recursive:true});
  const clip=await p.locator('#tonight-dialog').boundingBox(),c=await p.context().newCDPSession(p);
  const {data}=await c.send('Page.captureScreenshot',{format:'png',clip:{...clip,scale:1.5},captureBeyondViewport:true});
  await c.detach();
  await writeFile(process.env.CLOUD_SHOT+'/'+name+'.png',Buffer.from(data,'base64'));
}
try{
  const d=await fresh(false), p=d.page;
  await click(p.locator('#tonight-open'));
  assert(await p.locator('#tonight-cloud-go').isDisabled());
  await click(city(p,'北京'));
  await counted(p);
  assert.equal(d.calls.length,0,'Choosing a city must not automatically contact the weather provider');
  await click(p.locator('#tonight-cloud-go'));
  await status(p,'ready');
  assert.equal(d.calls.length,1);
  const q=d.calls[0].searchParams;
  assert.equal(q.get('latitude'),'39.91');
  assert.equal(q.get('longitude'),'116.40');
  assert.equal(q.get('timezone'),'GMT');
  assert.equal(q.get('timeformat'),'unixtime');
  const iss=p.locator('.tonight-pass').filter({hasText:'NORAD 25544'}).first();
  assert.match(await iss.locator('.tonight-cloud').textContent(),/18%.*06:00/);
  await click(iss.getByRole('button',{name:'现场引导'}));
  assert.match(await p.locator('#field-cloud').textContent(),/18%/);
  await click(p.locator('#field-close'));
  await click(p.locator('#tonight-visible'));
  await p.locator('#tonight-order').selectOption('cloud');
  const values=(await p.locator('.tonight-cloud').allTextContents()).map(text=>Number(text.match(/(\d+)%/)?.[1]??101));
  assert(values.length>1);
  assert.deepEqual(values,[...values].sort((a,b)=>a-b));
  await click(city(p,'新加坡'));
  await counted(p);
  assert.equal(d.calls.length,1,'Switching city must not requery weather');
  assert.equal(await p.locator('.tonight-cloud').count(),0,'Do not reuse another city’s forecast');
  await click(p.locator('#tonight-cloud-go'));
  await status(p,'error');
  assert.match(await p.locator('#tonight-cloud-status').textContent(),/仍可看过境/);
  assert.match(await p.locator('#tonight-status').textContent(),/已计算/);
  await click(city(p,'北京'));
  await counted(p);
  await status(p,'ready');
  assert.equal(d.calls.length,2,'Previously authorized city uses the in-memory cache');
  assert.deepEqual(d.errors,[]);
  await d.context.close();
  console.log('PASS desktop: opt-in weather request, coarse location, UTC hour match, field display, sorting, geographic privacy and graceful failure');

  const m=await fresh(true), q2=m.page;
  await tap(q2,q2.locator('#tonight-open'));
  await tap(q2,city(q2,'北京'));
  await counted(q2);
  assert.equal(m.calls.length,0);
  await tap(q2,q2.locator('#tonight-cloud-go'));
  await status(q2,'ready');
  assert.match(await q2.locator('.tonight-pass .tonight-cloud').first().textContent(),/18%/);
  assert.equal(await q2.locator('#tonight-dialog').evaluate(node=>node.scrollWidth<=node.clientWidth+2),true);
  await q2.locator('#tonight-dialog').evaluate(node=>node.scrollTop=0);
  await shot(q2,'tonight-cloud-mobile');
  await tap(q2,q2.getByRole('button',{name:'现场引导'}).first());
  assert.match(await q2.locator('#field-cloud').textContent(),/18%/);
  assert.deepEqual(m.errors,[]);
  await m.context.close();
  console.log('PASS phone viewport: weather opt-in, displayed model sample, nested field guide, no horizontal overflow');
}finally{await browser.close();}
