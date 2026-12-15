/** Production globe check. Set BASE_URL and CHROME_PATH as for startup-mobile-check.mjs. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const url = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

async function check(mobile, locale) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    locale, isMobile: mobile, hasTouch: mobile, reducedMotion: 'no-preference', serviceWorkers: 'block',
  });
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.route('**/*', route => new URL(route.request().url()).origin === url.origin ? route.continue() : route.abort());
  await page.clock.setFixedTime(new Date('2026-12-13T09:00:00Z'));
  await page.addInitScript(() => {
    // Step real app frames and measure the camera transform sent to the globe shaders.
    const pending = new Map(), views = new WeakSet();
    let id = 0, time, angle = null;
    window.requestAnimationFrame = fn => { pending.set(++id, fn); return id; };
    window.cancelAnimationFrame = key => pending.delete(key);
    const gl = WebGL2RenderingContext.prototype, locate = gl.getUniformLocation, upload = gl.uniformMatrix4fv;
    gl.getUniformLocation = function(program, name) {
      const loc = locate.call(this, program, name);
      if (this.canvas.id === 'globe' && name === 'viewMatrix' && loc) views.add(loc);
      return loc;
    };
    gl.uniformMatrix4fv = function(loc, transpose, m, ...rest) {
      if (views.has(loc) && m[14] < -1) angle = Math.atan2(m[8], m[0]) * 180 / Math.PI;
      return upload.call(this, loc, transpose, m, ...rest);
    };
    window.drawFrame = () => {
      const batch = [...pending.values()];
      pending.clear();
      time = (time ?? performance.now()) + 50;
      batch.forEach(fn => fn(time));
      return angle;
    };
  });

  const boot = async () => {
    if (page.url() === 'about:blank') await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    else await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#list-rows .row'), null, { polling: 100 });
  };
  const motion = async reducedMotion => {
    await page.evaluate(() => {
      window.changed = null;
      matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', event => {
        window.changed = event.matches;
      }, { once: true });
    });
    await page.emulateMedia({ reducedMotion });
    await page.waitForFunction(expected => window.changed === expected, reducedMotion === 'reduce', { polling: 50 });
  };
  const verify = async (on, saved, stoppedAt) => {
    const { a, b, checked, value } = await page.evaluate(() => ({
      a: window.drawFrame(), b: window.drawFrame(),
      checked: document.querySelector('#auto-rotate').checked,
      value: localStorage.getItem('orbit-watch-rotate'),
    }));
    assert.deepEqual([checked, value], [on, saved]);
    assert(Number.isFinite(a) && Number.isFinite(b));
    assert(on ? Math.abs(a - b) > 0.001 : a === b, JSON.stringify({ on, a, b }));
    if (stoppedAt !== undefined) assert.equal(a, stoppedAt, 'No jump or coasting when rotation stops');
    return b;
  };
  const center = selector => page.locator(selector).evaluate(el => {
    el.scrollIntoView({ block: 'center' });
    const box = el.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  const tap = async selector => {
    const { x, y } = await center(selector);
    await page.touchscreen.tap(x, y);
  };
  await boot();
  await verify(false, null);
  if (mobile) {
    await tap('#auto-rotate');
    await verify(true, 'on');
    await boot();
    await verify(true, 'on');
    await tap('#play');
    const angle = await verify(true, 'on');
    await motion('reduce');
    await verify(false, 'on', angle);
    await motion('no-preference');
    await verify(false, 'on', angle);
    assert.match(await page.locator('#clock').textContent(), /09:00:18 UTC/); // 6 × 50 ms at 60×
    await motion('reduce');
    await boot();
    await verify(false, 'on');
    await tap('#auto-rotate');
    await verify(true, 'on');
    await boot();
    const start = await verify(false, 'on');

    const { x, y } = await center('#globe');
    const cdp = await page.context().newCDPSession(page);
    for (const [type, dx] of [['touchStart', 0], ['touchMove', 60], ['touchEnd', 0]]) {
      const touchPoints = type === 'touchEnd' ? [] : [{ x: x + dx, y }];
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    }
    await cdp.detach();
    const drag = await page.evaluate(() => window.drawFrame()) - start;
    assert(Math.abs(drag) > 0.1, 'Manual orbit with reduced motion');
    console.log(locale, 'stopped angle', angle, 'manual drag (degrees)', drag);
    await motion('no-preference');
    await boot();
    const resumed = await verify(true, 'on');
    await tap('#auto-rotate');
    await verify(false, 'off', resumed);
    await boot();
    await verify(false, 'off');
  } else {
    await page.keyboard.press('o');
    const angle = await verify(true, 'on');
    await page.locator('#auto-rotate').focus();
    await page.keyboard.press('Space');
    await verify(false, 'off', angle);
    await page.keyboard.press('Shift+o');
    await verify(true, 'on');
    await motion('reduce');
    await verify(false, 'on');
    await page.keyboard.press('o');
    await verify(true, 'on');
    await boot();
    await verify(false, 'on');
    await page.locator('#search').focus();
    await page.keyboard.press('o');
    await verify(false, 'on');
  }
  assert.deepEqual(errors, []);
  await page.close();
  console.log('PASS', locale, mobile ? 'touch, playback and manual orbit' : 'keyboard', 'camera, preference and reduced motion');
}

try {
  await check(true, 'en-US');
  await check(true, 'zh-CN');
  await check(false, 'en-US');
} finally {
  await browser.close();
}
