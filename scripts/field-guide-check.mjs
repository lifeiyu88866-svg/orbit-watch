/** Production field-guide interactions against the unchanged bundled orbital data. */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const url = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
const original = new Date('2026-12-13T09:00:00Z');
const during = new Date('2026-12-13T21:54:00Z');
const after = new Date('2026-12-13T22:00:00Z');
async function fresh(mobile) {
  const context = await browser.newContext({ viewport:mobile?{width:390,height:844}:{width:1440,height:900},
    deviceScaleFactor: process.env.FIELD_SHOT ? 1.5 : 1, locale:'zh-CN', hasTouch:mobile,isMobile:mobile,serviceWorkers:'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror',error => errors.push(String(error)));
  await page.route('**/*',route => new URL(route.request().url()).origin === url.origin ? route.continue() : route.abort());
  await page.addInitScript(() => { let n=0; window.requestAnimationFrame=()=>++n; window.cancelAnimationFrame=()=>{}; });
  await page.clock.setFixedTime(original);
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:30_000});
  await page.waitForFunction(() => document.querySelector('#list-rows .row [data-star]'),null,{polling:120,timeout:25_000});
  return {context,page,errors};
}
async function activate(node) { await node.evaluate(element => element.click()); }
async function tap(page, node) {
  await node.evaluate(element => element.scrollIntoView({block:'center',inline:'center'}));
  const box=await node.boundingBox(); assert(box);
  await page.touchscreen.tap(box.x+box.width/2, box.y+box.height/2);
}
async function phase(page, value) {
  await page.waitForFunction(s => document.querySelector('#field-dialog').dataset.phase === s,value,{polling:85,timeout:12_000});
}
async function openGuide(p, click) {
  await click(p.locator('#tonight-open'));
  await click(p.locator('#tonight-cities').getByRole('button',{name:'北京',exact:true}));
  const iss=p.locator('.tonight-pass').filter({hasText:'NORAD 25544'}).first();
  await iss.waitFor({state:'visible'});
  const target=iss.getByRole('button',{name:'现场引导'});
  await click(target);
  await phase(p,'waiting');
  assert(await p.locator('#field-dialog').isVisible());
  assert.match(await p.locator('#field-count').textContent(),/距开始/);
  assert(await p.locator('#field-map .sky-pointer').isVisible());
  return target;
}
async function fieldShot(page, name) {
  const directory = process.env.FIELD_SHOT;
  if (!directory) return;
  await mkdir(directory,{recursive:true});
  const rect=await page.locator('#field-dialog').boundingBox();
  const cdp=await page.context().newCDPSession(page);
  const {data}=await cdp.send('Page.captureScreenshot',{format:'png',clip:{...rect,scale:1.5},captureBeyondViewport:true});
  await cdp.detach();
  await writeFile(directory+'/'+name+'.png',Buffer.from(data,'base64'));
}

try {
  const d=await fresh(false), p=d.page;
  const opener=await openGuide(p,activate);
  await activate(p.locator('#field-rehearsal'));
  await phase(p,'rehearsal');
  const a=await p.locator('#field-map .sky-pointer').getAttribute('transform');
  await p.locator('#field-seek').evaluate(node => {
    node.value = String(Math.floor(Number(node.max)/2)); node.dispatchEvent(new Event('input',{bubbles:true}));
  });
  const b=await p.locator('#field-map .sky-pointer').getAttribute('transform');
  assert.notEqual(a,b,'Moving the rehearsal slider must move the marker through the real projected route');
  const before=Number(await p.locator('#field-seek').inputValue());
  await activate(p.locator('#field-play'));
  await p.waitForFunction(seconds => Number(document.querySelector('#field-seek').value)>seconds+1,before,{polling:100,timeout:7000});
  await activate(p.locator('#field-play'));
  assert.match(await p.locator('#field-play').textContent(),/播放/);
  await p.clock.setFixedTime(during);
  await activate(p.locator('#field-clock'));
  await phase(p,'tracking');
  assert.match(await p.locator('#field-count').textContent(),/剩余约/);
  assert.match(await p.locator('#field-time').textContent(), /05:54:00/);
  assert.match(await p.locator('#field-elevation').textContent(), /\d+°/);
  await p.clock.setFixedTime(after);
  await activate(p.locator('#field-clock'));
  await phase(p,'ended');
  assert.equal(await p.locator('#field-bearing').textContent(),'—');
  assert.equal(await p.locator('#field-map .sky-pointer').count(),0);
  await p.keyboard.press('Escape');
  assert(await p.locator('#field-dialog').isHidden());
  assert(await p.locator('#tonight-dialog').isVisible());
  await p.waitForFunction(() => document.activeElement?.classList.contains('tonight-field-link'), null, {polling:100,timeout:4000});
  assert(await opener.evaluate(node => document.activeElement===node));
  assert.deepEqual(d.errors,[]);
  await d.context.close();
  console.log('PASS desktop: upcoming/live/ended phases, moving rehearsal and play/pause, countdown and nested dialog focus');

  const m=await fresh(true), q=m.page;
  await openGuide(q,(node)=>tap(q,node));
  await q.clock.setFixedTime(during);
  await tap(q,q.locator('#field-clock'));
  await phase(q,'tracking');
  await tap(q,q.locator('#field-manual summary'));
  await tap(q,q.locator('#field-manual [data-heading="90"]'));
  assert.match(await q.locator('#field-instruction').textContent(),/向右.*抬头/);
  assert.equal(await q.locator('#field-dialog').evaluate(node=>node.scrollWidth<=node.clientWidth+2),true);
  await q.locator('#field-dialog').evaluate(node=>node.scrollTop=0);
  await fieldShot(q,'field-live');
  await tap(q,q.locator('#field-night'));
  assert.equal(await q.locator('#field-dialog').getAttribute('data-night'),'on');
  await tap(q,q.locator('#field-rehearsal'));
  await phase(q,'rehearsal');
  await q.locator('#field-seek').evaluate(node => {
    node.value = String(Math.floor(Number(node.max)*.67)); node.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.match(await q.locator('#field-phase').textContent(),/不是现在/);
  await q.locator('#field-dialog').evaluate(node=>node.scrollTop=0);
  await fieldShot(q,'field-rehearsal-night');
  await tap(q,q.locator('#field-close'));
  assert(await q.locator('#field-dialog').isHidden());
  assert(await q.locator('#tonight-dialog').isVisible());
  assert.deepEqual(m.errors,[]);
  await m.context.close();
  console.log('PASS phone viewport: touch field mode, manual turn guidance, night dimming, separate preview and return');
} finally {await browser.close();}
