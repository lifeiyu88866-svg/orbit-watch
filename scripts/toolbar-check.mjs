/** Run after build with BASE_URL and CHROME_PATH. BEFORE=1 measures the old build. */
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:4173/');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const before = !!process.env.BEFORE;
async function run(width, height, locale) {
  const phone = width < 600, errors = [];
  const p = await browser.newPage({ viewport: {width,height}, locale, timezoneId: 'Asia/Singapore',
    deviceScaleFactor: 1, hasTouch: phone, isMobile: phone, serviceWorkers: 'block' });
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const u = new URL(r.request().url());
    return u.origin === base.origin && !u.pathname.startsWith('/api/') ? r.continue() : r.abort();
  });
  await p.clock.setFixedTime(new Date('2026-12-20T04:00:00Z'));
  await p.addInitScript(() => {
    const queue = [];
    window.requestAnimationFrame = fn => queue.push(fn);
    window.step = () => queue.splice(0).forEach(fn => fn(performance.now()));
  });
  const wait = fn => p.waitForFunction(fn, null, { polling: 75 });
  await p.goto(base.href + '?cam=18,110,3.7#sat=25544', { waitUntil: 'domcontentloaded' });
  await wait(() => document.querySelector('#list-rows .row') &&
    /^(内置快照|BUNDLED).*UTC$/.test(document.querySelector('#status-pill').innerText) &&
    !/正在刷新|REFRESH/.test(document.querySelector('#status-pill').innerText));
  await p.evaluate(() => document.fonts.ready);
  if (process.env.SHOTS && [320,1280].includes(width)) {
    const model = p.waitForResponse(r => r.url().includes('/models/iss-preview.glb') && r.ok());
    await p.evaluate(() => window.step());
    await (await model).finished();
    await p.evaluate(() => window.step());
    await p.screenshot({ path: process.env.SHOTS + '-' + width + '.png' });
  }
  const report = await p.evaluate(() => {
    const box = s => document.querySelector(s).getBoundingClientRect();
    const stage = box('#stage');
    const controls = [...document.querySelectorAll('#top button, #top select, #top summary, #top .pill, .wordmark, .sub')]
      .filter(e => e.getClientRects().length).map(e => {
        const r = e.getBoundingClientRect();
        return [e.id || e.className, r.width, r.height, e.scrollWidth - e.clientWidth, r.bottom > box('#top').bottom];
      });
    return { top: box('#top').height, stageY: stage.top, visible: Math.min(stage.bottom, innerHeight) - stage.top,
      scroll: document.documentElement.scrollWidth - innerWidth, controls };
  });
  console.log(width, JSON.stringify(report));
  if (!before) {
    assert.equal(report.scroll, 0);
    assert(report.top <= (phone ? 165 : 58));
    assert(report.visible >= (phone ? height * .67 : 646));
    const start = p.url(), summary = '#top-more summary';
    const press = key => p.keyboard.press(key);
    const open = () => p.locator('#top-more').evaluate(e => e.open);
    const focused = async s => assert(await p.locator(s).evaluate(e => e === document.activeElement), s);
    const hit = async selector => {
      const el = p.locator(selector);
      if (!phone) return el.press('Enter');
      const b = await el.boundingBox();
      await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    };
    const check = () => p.evaluate(() => {
      const box = e => e.getBoundingClientRect(), seen = [];
      const top = document.querySelector('#top');
      if (document.documentElement.scrollWidth > innerWidth || scrollY) throw Error('Page moved');
      for (const e of top.querySelectorAll('button, select, summary, .pill, .brand')) {
        if (!e.getClientRects().length) continue;
        const b = box(e), parent = box(e.closest('#top-panel') || top);
        const control = e.matches('button,select,summary');
        if (b.left < parent.left || b.right > parent.right || b.bottom > parent.bottom || b.top < parent.top ||
            b.bottom > innerHeight || e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1 ||
            seen.some(r => r.x < b.right && r.right > b.x && r.y < b.bottom && r.bottom > b.y) ||
            (control && (b.height < 44 || b.width < 44 ||
              !e.contains(document.elementFromPoint(b.x + b.width/2, b.y + b.height/2)))))
          throw Error('Clipped or covered: ' + e.outerHTML + JSON.stringify(b));
        seen.push(b);
      }
    });
    await check();
    if (!phone) {
      for (const s of ['#lang-select','#status-pill','#refresh','#console-btn','#quality-toggle','#theme-toggle','#fullscreen',summary]) {
        await press('Tab');
        await focused(s);
      }
      await press('Space');
      await press('Tab');
      await focused('#ip-info');
    } else {
      await hit(summary);
      await press('Tab');
      await focused('#quality-toggle');
    }
    assert(await open());
    await check();
    await hit('#theme-toggle');
    assert(await p.locator('body.solid').count());
    await press('t');
    assert.equal(await p.locator('body.solid').count(), 0);
    await press('q');
    assert.match(await p.locator('#quality-toggle').innerText(), /✓/);
    await hit('#quality-toggle');
    await hit('#fullscreen');
    await wait(() => document.fullscreenElement?.id === 'app');
    await check();
    await p.locator('#lang-select').selectOption('ru');
    if (!await open()) await hit(summary);
    await check();
    assert((await p.locator('#status-pill').boundingBox()).height <= 44);
    await press('f');
    await wait(() => !document.fullscreenElement);
    await p.locator('#lang-select').selectOption(locale.slice(0,2));
    if (!await open()) await hit(summary);
    await press('Escape');
    assert(!await open());
    await focused(summary);
    await hit(summary);
    await hit('#console-btn');
    assert(!await open() && await p.locator('#console-panel').isVisible());
    await hit('#console-close');
    const refresh = p.waitForRequest('**/gp.php?GROUP=stations*');
    await hit('#refresh');
    await refresh;
    await check();
    for (const lang of ['ru','es','pt','ja','ko','fr','en',locale.slice(0,2)]) {
      await p.locator('#lang-select').selectOption(lang);
      await hit(summary);
      await check();
      await hit(summary);
      assert(!await open());
    }
    assert.equal(p.url(), start);
    if (!phone) {
      await p.locator('#theme-toggle').focus();
      await p.setViewportSize({width:320,height:740});
      await wait(() => document.querySelector('#top-more').open);
      await focused('#theme-toggle');
      await check();
      await p.setViewportSize({width,height});
      await wait(() => !document.querySelector('#top-more').open);
      await focused('#theme-toggle');
      await check();
    }
    await p.locator('#solar-open').evaluate(e => e.scrollIntoView({block:'nearest',inline:'center'}));
    await hit('#solar-open');
    await wait(() => document.querySelector('#solar-dialog').open);
    await press('Escape');
    await wait(() => !document.querySelector('#solar-dialog').open);
    console.log('PASS toolbar', width, browser.version());
  }
  assert.deepEqual(errors, []);
  await p.close();
}
try {
  for (const [w,h] of [[320,740],[1280,900],[390,844],[1440,900]]) await run(w,h,w === 1440 ? 'en-US' : 'zh-CN');
} finally { await browser.close(); }
