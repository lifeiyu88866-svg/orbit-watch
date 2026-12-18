/** Production UI, BASE_URL and CHROME_PATH as in solar-atlas-check. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const base = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const utc = '2024-04-23T23:49:00.000Z'; // Full Moon, for visible surface context.
async function check(mobile) {
  const p = await browser.newPage({ locale: mobile ? 'zh-CN' : 'en-US', isMobile: mobile, hasTouch: mobile,
    viewport: mobile ? { width: 320, height: 568 } : { width: 1280, height: 900 }, serviceWorkers: 'block' });
  const errors = [], maps = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await p.route('**/textures/moon-nasa.jpg', async r => { maps.push(r.request().url()); await gate; await r.continue(); });
  await p.clock.setFixedTime(new Date(utc));
  await p.addInitScript(() => {
    // Read the camera axis in the real Moon mesh's local coordinates.
    const gl = WebGL2RenderingContext.prototype, draw = gl.drawElements;
    gl.drawElements = function (...args) {
      if (this.canvas.id === 'globe' && args[1] === 440064) {
        const program = this.getParameter(this.CURRENT_PROGRAM);
        const loc = this.getUniformLocation(program, 'modelViewMatrix');
        const m = loc && this.getUniform(program, loc);
        if (m && m[14] < 0 && m[14] > -4) window.lunarDraw = {
          lat: Math.asin(m[6]) * 180 / Math.PI, lon: Math.atan2(m[2], m[10]) * 180 / Math.PI,
          offset: Math.hypot(m[12], m[13]), distance: -m[14],
        };
      }
      return draw.apply(this, args);
    };
  });
  const go = async selector => {
    const el = p.locator(selector);
    await el.waitFor();
    if (mobile) await el.tap();
    else await el.press('Enter');
  };
  const sites = p.locator('#lunar-sites'), pin = p.locator('.lunar-site-pin');
  await p.goto(base.href, { waitUntil: 'domcontentloaded' });
  await go('#solar-open');
  await go('button[data-body="earth"]');
  if (!mobile) {
    const png = async () => {
      const [file] = await Promise.all([p.waitForEvent('download'), go('#solar-png')]);
      return readFile(await file.path());
    };
    await go('#solar-inspect');
    await p.locator('#solar-viewport[data-texture="ready"]').waitFor();
    const before = await png();
    await go('#solar-focus');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.activeElement.id === 'solar-focus');
    assert(before.equals(await png()));
  }
  assert.equal(await p.locator('#solar-time').getAttribute('datetime'), utc);
  await go('#solar-earth-moon');
  assert(await sites.isHidden());
  const loading = p.waitForRequest('**/textures/moon-nasa.jpg');
  await go('#lunar-moon');
  await loading;
  assert(await sites.isHidden());
  release();
  await go('#lunar-sites');
  assert.equal(await p.locator('#lunar-title').innerText(), mobile ? '阿波罗着陆点' : 'Apollo sites');
  const buttons = p.locator('#lunar-missions button');
  assert.equal(await buttons.count(), 6);
  assert(await buttons.evaluateAll(bs => bs.every(b => b.offsetWidth >= 44 && b.offsetHeight >= 44)));
  assert(await p.locator('#lunar-panel').evaluate(e => e.scrollWidth <= e.clientWidth));
  if (!mobile) await p.keyboard.press('Tab'); // Globe
  for (const [i, [id, lat, lon]] of [[11, .67416, 23.47314], [12, -3.0128, -23.4219], [14, -3.64589, -17.47194],
    [15, 26.13239, 3.63330], [16, -8.9734, 15.5011], [17, 20.1911, 30.7723]].entries()) {
    const button = buttons.nth(i);
    assert.match(await button.getAttribute('aria-label'), new RegExp(String(id)));
    if (mobile) await button.tap();
    else {
      await p.keyboard.press('Tab');
      assert(await button.evaluate(b => b === document.activeElement));
      await p.keyboard.press('Enter');
    }
    await p.waitForFunction(([a, b]) => {
      const f = window.lunarDraw;
      return f?.offset < .0001 && Math.abs(f.lat - a) < .001 && Math.abs(f.lon - b) < .001;
    }, [lat, lon]);
    await pin.waitFor();
    const c = await p.locator('#globe').boundingBox(), r = await pin.boundingBox();
    assert(Math.hypot(r.x + r.width / 2 - c.x - c.width / 2, r.y + r.height / 2 - c.y - c.height / 2) < 1);
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    console.log(mobile ? 'touch' : 'keyboard', id, await p.evaluate(() => window.lunarDraw));
    if (process.env.APOLLO_DIR && id === (mobile ? 11 : 12)) {
      const image = mobile ? p : p.locator('#stage');
      await image.screenshot({ path: `${process.env.APOLLO_DIR}/apollo-${id}.jpg`, quality: 90 });
    }
  }
  if (mobile) {
    const cd = await p.context().newCDPSession(p);
    const box = await p.locator('#globe').boundingBox();
    for (const [type, x] of [['touchStart', 45], ['touchMove', 260], ['touchEnd', 0]]) {
      await cd.send('Input.dispatchTouchEvent', { type, touchPoints: x ? [{ x, y: box.y + box.height / 2 }] : [] });
    }
    await pin.waitFor({ state: 'hidden' });
    await buttons.first().tap();
    await pin.waitFor();
  }
  await go('#lunar-sites');
  assert.equal(await pin.count(), 0);
  await go('#lunar-orbit');
  assert(await sites.isHidden());
  await go('#lunar-moon');
  await p.waitForFunction(() => window.lunarDraw?.distance > 1);
  assert(await p.locator('#lunar-guide').isHidden());
  assert.equal(maps.length, 1);
  assert.deepEqual(errors, []);
  await p.close();
}
try {
  await check(true);
  await check(false);
  console.log('PASS Apollo sites', browser.version());
} finally { await browser.close(); }
