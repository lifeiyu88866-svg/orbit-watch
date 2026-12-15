/** Run against the production server with BASE_URL and CHROME_PATH as in solar-atlas-check. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const base = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const phone = { width: 360, height: 844 }, wide = { width: 844, height: 360 };
const errors = [];

async function open(viewport, mobile, noContext = false) {
  const p = await browser.newPage({ viewport, isMobile: mobile, hasTouch: mobile, locale: 'en-US', serviceWorkers: 'block' });
  p.on('pageerror', e => errors.push(String(e)));
  await p.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  await p.clock.setFixedTime(new Date('2028-02-29T23:59:57.123Z'));
  await p.addInitScript(disable => {
    // Pause the background globe as in solar-atlas-check. Leave ResizeObserver native.
    window.requestAnimationFrame = () => 0;
    if (disable) {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return !this.id && type.startsWith('webgl') ? null : get.call(this, type, ...args);
      };
      return;
    }
    // Read the actual draw of a mesh centered on the target (Sun in overview).
    // Its view-space depth gives distance, the normalized third row gives direction.
    const gl = WebGL2RenderingContext.prototype, draw = gl.drawElements;
    window.draws = 0;
    gl.drawElements = function (...args) {
      if (this.canvas.parentElement?.id === 'solar-viewport') {
        window.draws++;
        const program = this.getParameter(this.CURRENT_PROGRAM);
        const loc = this.getUniformLocation(program, 'modelViewMatrix');
        const m = loc && this.getUniform(program, loc);
        if (m && Math.abs(m[12]) + Math.abs(m[13]) < .0001 && m[14] < -1) {
          const axis = [m[2], m[6], m[10]];
          window.frame = { d: -m[14], axis: axis.map(x => x / Math.hypot(...axis)),
            w: this.drawingBufferWidth, h: this.drawingBufferHeight };
        }
      }
      draw.apply(this, args);
      if (window.record && this.canvas.parentElement?.id === 'solar-viewport') {
        window.reference = this.canvas.toDataURL();
      }
    };
  }, noContext);
  await p.goto(base.href, { waitUntil: 'domcontentloaded' });
  const wait = fn => p.waitForFunction(fn, null, { polling: 40 });
  await wait(() => document.querySelector('#solar-bodies button'));
  async function press(selector) {
    const el = p.locator(selector);
    if (!mobile) return el.evaluate(e => e.click());
    await el.evaluate(e => e.scrollIntoView({ block: 'center', inline: 'center' }));
    const b = await el.boundingBox();
    await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  }
  async function frame(size) {
    if (size) await p.setViewportSize(size);
    await wait(() => {
      const v = document.querySelector('#solar-viewport');
      return window.frame?.w === v.clientWidth && window.frame.h === v.clientHeight;
    });
    return p.evaluate(() => window.frame);
  }
  await press('#solar-open');
  return { p, wait, press, frame };
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < .0001, `got ${actual}, expected ${expected}`);
}
function same(actual, reference, distance = reference.d) {
  near(actual.d, distance);
  actual.axis.forEach((x, i) => near(x, reference.axis[i]));
}
const fit = f => Math.min(1, Math.max(.53, f.w / f.h));

// Compare the downloaded file with the last real draw BEFORE tapping Save.
async function checkPng(p, press, expected) {
  const reference = await p.evaluate(() => {
    window.record = false;
    const canvas = document.querySelector('#solar-viewport canvas');
    if (canvas.getContext('webgl2').getContextAttributes().preserveDrawingBuffer) throw Error('Preserved buffer');
    return window.reference;
  });
  const [file] = await Promise.all([p.waitForEvent('download'), press('#solar-png')]);
  assert.equal(file.suggestedFilename(), 'orbit-watch-saturn-2028-02-29T23-59-57.123Z.png');
  const data = await readFile(await file.path());
  assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const offline = await browser.newPage({ offline: true });
  const result = await offline.evaluate(async sources => {
    const pixels = await Promise.all(sources.map(async src => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const { width, height } = image;
      const ctx = new OffscreenCanvas(width, height).getContext('2d');
      ctx.drawImage(image, 0, 0);
      return { width, height, rgba: ctx.getImageData(0, 0, width, height).data };
    }));
    const [a, b] = pixels;
    return { w: b.width, h: b.height, colors: new Set(new Uint32Array(b.rgba.buffer)).size,
      equal: a.width === b.width && a.height === b.height && a.rgba.every((v, i) => v === b.rgba[i]) };
  }, [reference, 'data:image/png;base64,' + data.toString('base64')]);
  await offline.close();
  console.log('Offline PNG', result);
  assert.ok(result.colors > 100 && result.equal && result.w === expected.w && result.h === expected.h);
}

async function mobile() {
  const { p, wait, press, frame } = await open(phone, true);
  await press('button[data-body="saturn"]');
  await press('#solar-inspect');
  await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
  const home = await frame();
  await press('#solar-zoom-in');
  const start = await frame();
  near(start.d, home.d * .8);
  const trips = [];
  for (let i = 0; i < 3; i++) trips.push([await frame(wide), await frame(phone)]);
  console.log('Saturn portrait distances', start.d, ...trips.map(([, back]) => back.d));
  for (const [landscape, back] of trips) {
    same(back, start);
    same(landscape, start, start.d * fit(start));
  }
  const small = await frame({ ...phone, width: 364 });
  assert.ok(fit(small) > fit(start) && fit(small) - fit(start) < .03);
  same(small, start, start.d * fit(start) / fit(small));

  const before = await frame(wide);
  const canvas = p.locator('#solar-viewport canvas');
  await canvas.evaluate(e => e.scrollIntoView({ block: 'center' }));
  const b = await canvas.boundingBox();
  const cdp = await p.context().newCDPSession(p);
  for (const [type, dx] of [['touchStart', 0], ['touchMove', 50], ['touchEnd', 0]]) {
    const touchPoints = type === 'touchEnd' ? [] : [{ x: b.x + b.width / 2 + dx, y: b.y + b.height / 2 }];
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  }
  await cdp.detach();
  await p.evaluate(() => { window.record = true; });
  await press('#solar-zoom-in');
  const chosen = await frame();
  near(chosen.d, before.d * .8);
  assert.ok(chosen.axis.some((x, i) => Math.abs(x - before.axis[i]) > .01));
  await checkPng(p, press, chosen);
  await p.evaluate(() => { window.record = true; window.reference = null; });
  const rotated = await frame(phone);
  same(rotated, chosen, chosen.d / fit(start));
  await checkPng(p, press, rotated);
  same(await frame(wide), chosen);
  await frame(phone);
  await press('#solar-reset-view');
  same(await frame(), home);

  // Clamp temporarily on the other side of the rotation, then recover the user's zoom.
  for (const [button, limit, away, back] of [['in', 2.7, wide, phone], ['out', 32, phone, wide]]) {
    await p.locator('#solar-zoom-' + button).evaluate(e => { for (let i = 0; i < 8; i++) e.click(); });
    const end = await frame();
    near(end.d, limit);
    same(await frame(away), end);
    same(await frame(back), end);

    // Zooming away and back to the same limit in the other orientation is a new choice.
    const other = await frame(away);
    await press(button === 'in' ? '#solar-zoom-out' : '#solar-zoom-in');
    await press('#solar-zoom-' + button);
    same(await frame(), end);
    same(await frame(back), end, limit * fit(other) / fit(end));
    if (back !== wide) await frame(wide);
    await press('#solar-reset-view');
  }

  await press('button[data-body="sun"]');
  await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
  const sun = await frame();
  await press('[data-sun-mode="304"]');
  await wait(() => document.querySelector('#solar-observation').dataset.state === 'ready');
  await press('#solar-zoom-in');
  assert(await p.locator('#solar-png').isHidden());
  const archive = () => p.evaluate(() => [window.draws, document.querySelector('#solar-observation-image').style.transform]);
  const still = await archive();
  assert.match(still[1], /scale\(1\.25\)/);
  for (const size of [phone, wide]) {
    await p.setViewportSize(size);
    await wait(() => {
      const c = document.querySelector('#solar-viewport canvas');
      return c.width === c.clientWidth && c.height === c.clientHeight;
    });
    assert.deepEqual(await archive(), still);
  }
  await press('[data-sun-mode="model"]');
  assert.ok(await p.evaluate(() => window.draws) > still[0]);
  same(await frame(), sun);
  await p.close();
}

async function desktop() {
  const narrow = { width: 740, height: 970 };
  const { p, press, frame } = await open(narrow, false);
  async function roundTrip() {
    const initial = await frame();
    same(await frame({ width: 1320, height: 800 }), initial, initial.d * fit(initial));
    same(await frame(narrow), initial);
    return initial;
  }
  await roundTrip();
  await p.locator('#solar-scale').selectOption('distance');
  const linear = await roundTrip();
  await press('#solar-top-view');
  near((await roundTrip()).axis[1], 1);
  await press('#solar-reset-view');
  same(await frame(), linear);
  await p.close();
}

try {
  await mobile();
  await desktop();
  const { p, press } = await open(phone, true, true);
  await p.setViewportSize(wide);
  await press('#solar-inspect');
  await p.setViewportSize(phone);
  assert(await p.locator('#solar-png').isHidden());
  assert.match(await p.locator('#solar-caption').innerText(), /WebGL is unavailable/);
  await p.close();
  assert.deepEqual(errors, []);
  console.log('Solar framing passed', browser.version());
} finally {
  await browser.close();
}
