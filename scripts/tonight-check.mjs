/** Production guide tests, with deterministic bundled orbital elements and a fixed clock. */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const url = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
async function fresh(mobile, date = '2026-12-13T09:00:00Z') {
  const context = await browser.newContext({ viewport: mobile ? {width:390,height:844} : {width:1440,height:900},
    deviceScaleFactor: process.env.TONIGHT_SHOT ? 1.5 : 1, locale: 'zh-CN', timezoneId: 'America/Los_Angeles',
    hasTouch: mobile, isMobile: mobile, serviceWorkers:'block', acceptDownloads:true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.route('**/*', route => new URL(route.request().url()).origin === url.origin ? route.continue() : route.abort());
  await page.addInitScript(() => { let n=0; window.requestAnimationFrame=()=>++n; window.cancelAnimationFrame=()=>{}; });
  await page.clock.setFixedTime(new Date(date));
  await page.goto(url.href, {waitUntil:'domcontentloaded', timeout:30_000});
  await page.waitForFunction(() => document.querySelector('#list-rows .row [data-star]'), null, {polling:120,timeout:25_000});
  return {context,page,errors};
}
async function activate(node) { await node.evaluate(element => element.click()); }
async function tap(page, node) {
  await node.evaluate(element => element.scrollIntoView({block:'center',inline:'center'}));
  const box = await node.boundingBox();
  assert(box);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}
async function waitStatus(page, re) {
  await page.waitForFunction((pattern) => new RegExp(pattern).test(document.querySelector('#tonight-status').textContent),
    re.source, {polling:125,timeout:25_000});
}
async function screenshot(page, path) {
  const rect = await page.locator('#tonight-dialog').boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const {data} = await cdp.send('Page.captureScreenshot', {format:'png',clip:{...rect,scale:1.5},captureBeyondViewport:true});
  await cdp.detach();
  await writeFile(path, Buffer.from(data,'base64'));
}
const city = (p,name) => p.locator('#tonight-cities').getByRole('button',{name, exact:true});
try {
  const d = await fresh(false);
  const p=d.page;
  await activate(p.locator('#tonight-open'));
  assert(await p.locator('#tonight-dialog').isVisible());
  assert.match(await p.locator('#tonight-status').textContent(), /先选/);
  await activate(city(p,'北京'));
  await waitStatus(p,/已计算/);
  assert.match(await p.locator('#tonight-place').textContent(), /Asia\/Shanghai/);
  const cards=p.locator('#tonight-results .tonight-pass');
  assert(await cards.count() >= 1, 'Beijing fixture should give a likely-lit pass');
  assert.match(await cards.first().locator('.tonight-peak').textContent(), /\d{2}:\d{2} · .+° · 仰角 \d+°/);
  await p.locator('#tonight-target-query').fill('NORAD #25544');
  await activate(p.locator('#tonight-target-search'));
  await waitStatus(p,/已计算 1 个目标/);
  assert.match(await cards.first().locator('small').textContent(), /NORAD 25544/);
  const event = p.waitForEvent('download');
  await activate(cards.first().getByRole('button',{name:'下载日历提醒'}));
  assert.match((await event).suggestedFilename(), /^orbit-watch-25544-.*\.ics$/);
  await activate(cards.first().getByRole('button',{name:'地球仪预演'}));
  assert(await p.locator('#tonight-dialog').isHidden());
  assert.match(await p.locator('#sat-id').textContent(), /NORAD 25544/);
  await activate(p.locator('#tonight-current'));
  await waitStatus(p,/已计算 1 个目标/);
  await p.keyboard.press('Escape');
  assert(await p.locator('#tonight-dialog').isHidden());
  assert.deepEqual(d.errors,[]);
  await d.context.close();
  console.log('PASS desktop: local city zone, exact NORAD lookup, computed pass, calendar and globe preview');

  const m = await fresh(true,'2026-12-14T09:00:00Z');
  const q=m.page;
  await tap(q,q.locator('#tonight-open'));
  await tap(q,city(q,'新加坡'));
  await waitStatus(q,/没有符合光照条件/);
  await tap(q,q.getByRole('button',{name:'显示其余过境'}));
  await q.locator('.tonight-pass').first().waitFor({state:'visible'});
  assert.equal(await q.locator('#tonight-visible').isChecked(),false);
  await tap(q,city(q,'北京'));
  await waitStatus(q,/已计算/);
  await tap(q,q.locator('#tonight-visible'));
  await q.locator('.tonight-pass').first().waitFor({state:'visible'});
  assert.match(await q.locator('.tonight-pass h3').first().textContent(), /哈勃/);
  assert.equal(await q.locator('#tonight-dialog').evaluate(node => node.scrollWidth <= node.clientWidth + 2),true);
  await q.locator('#tonight-dialog').evaluate(node => node.scrollTop=0);
  if (process.env.TONIGHT_SHOT) {
    await mkdir(process.env.TONIGHT_SHOT,{recursive:true});
    await screenshot(q,process.env.TONIGHT_SHOT + '/tonight-mobile.png');
  }
  await tap(q,q.locator('#tonight-close'));
  await q.reload({waitUntil:'domcontentloaded'});
  await q.waitForFunction(() => document.querySelector('#list-rows .row [data-star]'), null, {polling:120,timeout:25_000});
  await tap(q,q.locator('#tonight-open'));
  await waitStatus(q,/已计算/);
  assert.match(await q.locator('#tonight-place').textContent(), /Asia\/Shanghai/);
  assert.deepEqual(m.errors,[]);
  await m.context.close();
  console.log('PASS phone viewport: tap flow, empty-state filter recovery, visibility result, width and remembered city after reload');
} finally { await browser.close(); }
