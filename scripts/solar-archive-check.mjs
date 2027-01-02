/** Run against the production server (BASE_URL and CHROME_PATH as in solar-atlas-check). */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const url = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function check(mobile) {
  const p = await browser.newPage({ serviceWorkers: 'block', isMobile: mobile, hasTouch: mobile,
    locale: mobile ? 'zh-CN' : 'en-US', viewport: mobile ? {width:320,height:740} : {width:1280,height:900} });
  await p.route('**/*', r => new URL(r.request().url()).origin === url.origin ? r.continue() : r.abort());
  // Pause the background globe as in solar-atlas-check. Decode the shipped media normally.
  await p.addInitScript(() => {
    window.nextFrame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = () => 0;
  });
  await p.goto(url.href, { waitUntil: 'domcontentloaded' });
  const key = k => p.keyboard.press(k);
  const focused = s => p.evaluate(s => document.activeElement.matches(s), s);
  async function tabTo(s, back = false) {
    for (let i = 0; i < 32 && !await focused(s); i++) await key(back ? 'Shift+Tab' : 'Tab');
    assert(await focused(s), 'Tab to ' + s);
  }
  async function choose(s, back) {
    if (!mobile) { await tabTo(s, back); return key('Enter'); }
    const el = p.locator(s);
    await el.evaluate(e => e.scrollIntoView({block:'center', inline:'center'}));
    const b = await el.boundingBox();
    await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  }
  const stage = '#solar-observation';
  const pose = () => p.locator('#solar-observation-image').evaluate(el => {
    const m = new DOMMatrix(getComputedStyle(el).transform);
    return [m.a, m.e, m.f];
  });
  const original = p.viewportSize();
  const resized = mobile ? {width:740,height:320} : {width:900,height:600};
  const framing = () => p.locator(stage).evaluate(el => {
    const box = el.getBoundingClientRect();
    const media = el.querySelector('img,video');
    const r = media.getBoundingClientRect();
    // Both decoded sources are square and use object-fit: contain.
    return { w:box.width, h:box.height, side:Math.min(r.width,r.height),
      x:r.x + r.width/2 - box.x - box.width/2, y:r.y + r.height/2 - box.y - box.height/2 };
  });
  async function roundTrip() {
    const start = await framing();
    const [zoom] = await pose();
    assert(start.x < -30 && start.y < -30 && zoom > 2);
    for (const size of [resized, original, resized, original]) {
      await p.setViewportSize(size);
      await p.evaluate(() => new Promise(done => window.nextFrame(() => window.nextFrame(done))));
      const f = await framing();
      assert.equal((await pose())[0], zoom);
      assert(Math.abs(f.side - zoom * Math.min(f.w, f.h)) < .01);
      for (const [axis, span] of [['x', f.w], ['y', f.h]]) {
        const limit = Math.max(0, (f.side - span) / 2);
        const requested = start[axis] * f.side / start.side;
        const expected = Math.max(-limit, Math.min(limit, requested));
        assert(Math.abs(f[axis] - expected) < .5, axis + ' expected ' + expected + ', got ' + f[axis]);
      }
    }
  }
  await p.waitForSelector('#solar-open', { state: 'visible' });
  if (mobile) await choose('#solar-open');
  else {
    // Start in the view bar, independent of the changing catalog rows before it.
    await p.locator('#surface-open').press('Tab');
    assert(await focused('#solar-open'));
    await key('Enter');
  }
  await p.waitForSelector('#solar-bodies button', { state: 'attached' });
  await choose('#solar-bodies [data-body="sun"]');
  await choose('#solar-inspect', true);
  await choose('[data-sun-mode="304"]');
  for (const replay of [false, true]) {
    if (replay) await choose('#solar-replay-toggle', true);
    await p.waitForSelector(stage + '[data-state="ready"] ' + (replay ? 'video' : 'img'));
    await tabTo(replay ? '#solar-seek' : '#solar-replay-focus');
    if (replay) {
      await key('ArrowRight');
      assert.equal(await p.locator('#solar-seek').inputValue(), '1');
      assert.equal(await p.locator('#solar-replay-time').innerText(), '06:23:53 TAI');
    }
    await key('Tab');
    assert(await focused(stage + ':focus-visible'), 'Ready archive must be in the Tab order');
    const name = replay ? (mobile ? '太阳耀斑回放' : 'Solar flare replay') : (mobile ? '太阳档案静图' : 'Solar archive image');
    assert.equal(await p.getByRole('group', {name, exact:true}).getAttribute('aria-describedby'), 'solar-camera-keys');
    const hint = p.locator('#solar-camera-keys');
    assert(await hint.isVisible());
    assert.match(await hint.innerText(), mobile ? /平移/ : /move image/);
    const a = await hint.boundingBox(), b = await p.locator('#solar-zoom').boundingBox();
    const badge = await p.locator('#solar-mode-note').boundingBox();
    assert(a.x + a.width <= b.x && a.y >= badge.y + badge.height);
    await key('Home');
    await key('Shift+Equal');
    assert.deepEqual(await pose(), [1.25, 0, 0]);
    await key('-');
    assert.deepEqual(await pose(), [1, 0, 0]);
    for (let i = 0; i < 8; i++) await key('+');
    await key('Shift+ArrowLeft');
    assert.deepEqual(await pose(), [4, 0, 0]);
    const [w,h] = await p.locator(stage).evaluate(el => [el.clientWidth, el.clientHeight]);
    const size = Math.min(w,h);
    for (const k of ['ArrowRight','ArrowDown']) for (let i = 0; i < 14; i++) await key(k);
    assert.deepEqual(await pose(), [4, (4*size-w)/2, (4*size-h)/2]);
    await key('ArrowLeft');
    await key('ArrowUp');
    const moved = await pose();
    assert.deepEqual(moved, [4, (4*size-w)/2-size/8, (4*size-h)/2-size/8]);
    await key('Tab');
    assert(await focused('#solar-zoom-out'));
    await key('ArrowLeft');
    assert.deepEqual(await pose(), moved);
    await key('Shift+Tab');
    await key('Home');
    assert.deepEqual(await pose(), [1, 0, 0]);
    if (replay) assert.equal(await p.locator('#solar-seek').inputValue(), '1');

    await choose('#solar-replay-focus', true);
    if (replay) await p.waitForFunction(() => {
      const v = document.querySelector('#solar-observation video');
      return v.readyState >= 2 && !v.seeking && v.paused && Math.abs(v.currentTime - 6) < .01;
    }, null, { polling: 50 });
    await roundTrip();
    await tabTo(stage);
    await key('+');
    await key('ArrowRight');
    await key('ArrowUp');
    await roundTrip();
    if (replay) {
      assert.equal(await p.locator('#solar-replay-time').innerText(), '06:59:29 TAI');
      assert(await p.locator(stage + ' video').evaluate(v => v.paused && Math.abs(v.currentTime - 6) < .01));
    }
    await key('Home');
  }
  await key('Escape');
  await p.waitForSelector('#solar-dialog', { state: 'hidden' });
  assert(await focused('#solar-open'));
  await p.close();
  console.log('PASS', browser.version(), mobile ? 'zh touch + keyboard' : 'en keyboard', 'archive still and replay');
}

try { await check(false); await check(true); } finally { await browser.close(); }
