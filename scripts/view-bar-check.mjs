/** Run after build with BASE_URL and CHROME_PATH. BEFORE=1 measures the old build. */
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:4173/');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const before = !!process.env.BEFORE;
async function run(width, height, locale, fallback = false) {
  const phone = width < 600, errors = [];
  const p = await browser.newPage({ viewport: {width,height}, locale, timezoneId: 'Asia/Singapore',
    deviceScaleFactor: 1, hasTouch: phone, isMobile: phone, serviceWorkers: 'block' });
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const u = new URL(r.request().url());
    return u.origin === base.origin && !u.pathname.startsWith('/api/') ? r.continue() : r.abort();
  });
  if (fallback) await p.addInitScript(() => {
    const c = HTMLCanvasElement.prototype, get = c.getContext;
    c.getContext = function (kind, ...args) { return kind.startsWith("webgl") ? null : get.call(this, kind, ...args); };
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
  if (!fallback && [320,1280].includes(width)) {
    const model = p.waitForResponse(r => r.url().includes('/models/iss-preview.glb') && r.ok());
    await p.evaluate(() => window.step());
    await (await model).finished();
    await p.evaluate(() => window.step());
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '-' + width + '.png' });
  }
  const metrics = () => p.evaluate(() => {
    const box = s => document.querySelector(s).getBoundingClientRect();
    const bar = box('#view-bar'), stage = box('#stage');
    return { header: box('#top').height, stage: stage.width, width: bar.width, height: bar.height,
      below: stage.bottom - bar.bottom, overflow: document.documentElement.scrollWidth - innerWidth,
      inside: bar.left >= stage.left && bar.right <= stage.right && bar.right <= innerWidth };
  });
  const initial = await metrics();
  console.log(width, locale, fallback, initial);
  const key = k => p.keyboard.press(k);
  const bar = p.locator('#view-bar');
  const tap = async id => {
    const b = await p.locator('#' + id).boundingBox();
    assert(b, id);
    await p.touchscreen.tap(b.x + b.width/2, b.y + b.height/2);
  };
  const visible = id => p.locator('#' + id).evaluate(e => {
    const b = e.getBoundingClientRect();
    return [b.left + 3, b.right - 3].every(x => document.elementFromPoint(x, b.y + b.height/2) === e)
      && b.height === 44 && b.width >= 44 && e.scrollWidth <= e.clientWidth;
  });
  if (!before) {
    assert(initial.inside && !initial.overflow && initial.height === 44);
    assert.equal(initial.header, phone ? 158 : 58);
    if (!phone) assert(initial.below >= 591);
    const url = p.url(), y = await p.evaluate(() => scrollY);
    const ids = await bar.locator('button').evaluateAll(list => list.map(e => e.id));
    assert.equal(ids.length, 10);
    if (!phone) await p.locator('#tonight-open').focus();
    const go = async (id, reverse) => {
      if (phone) {
        for (let n=0; n<10 && !await visible(id); n++) await tap(reverse ? 'view-prev' : 'view-next');
      } else {
        if (!await p.locator('#'+id).evaluate(e => e === document.activeElement)) await key(reverse ? 'Shift+Tab' : 'Tab');
        assert.equal(await p.evaluate(() => document.activeElement.id), id);
      }
      assert(await visible(id), id);
      assert.equal(await p.evaluate(() => scrollY), y);
    };
    const activate = id => phone ? tap(id) : key('Enter');
    for (const id of ids) {
      await go(id, false);
      if (id === 'toggle-starlink') continue; // No shell download.
      await activate(id);
      if (id.startsWith('view-')) {
        assert(await p.locator('#'+id+'.on').count());
        assert.equal(await p.locator('#distro').isHidden(), id === 'view-globe');
        assert(await visible(id));
      } else if (id === 'toggle-stations') {
        await wait(() => !document.querySelector('#station-card').hidden);
        await activate(id);
        assert(await p.locator('#station-card').isHidden());
      } else {
        const name = id.split('-')[0];
        // Chromium can restore focus before the dialog's queued close handler runs.
        await p.locator('#'+name+'-dialog[open]').evaluate(dialog => {
          window.finishedClose = false;
          dialog.addEventListener('close', () => { window.finishedClose = true; }, { once: true });
        });
        if (name === 'solar') {
          assert.equal(await p.locator('#solar-time').getAttribute('datetime'), '2026-12-20T04:00:00.000Z');
          if (fallback) assert.match(await p.locator('#solar-caption').innerText(), /WebGL/);
        }
        const start = Date.now();
        if (phone) await tap(name+'-close');
        else await key('Escape');
        await p.waitForFunction(i => window.finishedClose && !document.querySelector('dialog[open]') && document.activeElement.id === i,
          id, {polling: 60, timeout: 20000}).catch(async error => {
            console.error(id, await p.evaluate(() => [document.activeElement?.id, document.querySelector('dialog[open]')?.id]));
            throw error;
          });
        console.log('Return focus',id, Date.now() - start, 'ms');
        assert(await visible(id));
      }
    }
    for (const id of ids.reverse()) {
      await go(id, true);
      if (id === 'view-globe') {
        await activate(id);
        assert(await p.locator('#distro').isHidden());
      }
    }
    assert.equal(p.url(), url);
    if (phone && !fallback) {
      const c = await p.context().newCDPSession(p);
      const drag = async (x,y) => {
        for (let i=0;i<=6;i++) await c.send('Input.dispatchTouchEvent', {
          type:i ? 'touchMove':'touchStart', touchPoints:[{x:x-20*i,y}] });
        await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      };
      const r = await bar.boundingBox();
      await p.evaluate(() => document.querySelector('#globe').addEventListener('pointermove', e => window.moved = e.isTrusted));
      await drag(r.x+165,r.y+150);
      assert(await p.evaluate(() => window.moved));
      assert.equal(await bar.evaluate(e => e.scrollLeft), 0);
      await drag(r.x+165,r.y+22);
      await wait(() => document.querySelector('#view-bar').scrollLeft > 0);
      assert.equal(await p.evaluate(() => scrollY), y);
    }
    if (fallback) assert(await p.locator('#lunar-open').isDisabled());
  }
  if (width === 1280) {
    await p.locator('#view-track').press('Enter');
    for (const w of [1100,1101]) {
      await p.setViewportSize({width:w,height});
      for (const l of ['zh','fr','ru']) {
        await p.locator('#lang-select').focus();
        await p.locator('#lang-select').selectOption(l);
        const m = await metrics();
        console.log(w,l,m);
        if (!before) {
          // Known timeline overflow at 1101, measured separately on the old build.
          assert(m.inside && m.height === 44 && m.overflow <= (w === 1101 ? {zh:0,fr:42,ru:74}[l] : 0));
          await p.waitForFunction(() => {
            const b = document.querySelector('#view-track.on').getBoundingClientRect();
            return [b.x+3,b.right-3].every(x => document.elementFromPoint(x,b.y+22)?.id === 'view-track');
          }, null, {polling:60,timeout:5000});
          await p.locator('#view-track').focus();
          await key('Tab');
          await key('Tab');
          assert(await visible('toggle-stations'), 'Last label must survive fractional widths: ' + l);
          assert(await p.locator('#view-next').isHidden());
        }
      }
    }
  }
  assert.deepEqual(errors, []);
  await p.close();
}
try {
  for (const [w,h] of [[1280,900],[320,740],[390,844],[1440,900]]) await run(w,h,w === 1440 ? 'en-US' : 'zh-CN');
  if (!before) await run(320,740,'zh-CN',true);
  console.log('PASS',browser.version());
} finally { await browser.close(); }
