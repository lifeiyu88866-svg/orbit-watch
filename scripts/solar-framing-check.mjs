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

async function open(viewport, mobile, noContext = false, locale = 'en-US') {
  const p = await browser.newPage({ viewport, isMobile: mobile, hasTouch: mobile, locale, serviceWorkers: 'block' });
  const maps = [];
  p.on('request', r => {
    const match = /\/(ceres|vesta|pluto|charon|miranda|triton|europa|ganymede|io|callisto)\.webp$/.exec(r.url());
    if (match) maps.push(match[1]);
  });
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
    const arrays = gl.drawArrays;
    gl.drawArrays = function (mode, start, count) {
      if (mode === this.LINE_STRIP && count === 1280 && this.canvas.parentElement?.id === 'solar-viewport') window.cometDrawn = true;
      if (mode === this.POINTS && this.canvas.parentElement?.id === 'solar-viewport') window.grains = count;
      arrays.call(this, mode, start, count);
    };
    window.draws = 0;
    gl.drawElements = function (...args) {
      if (this.canvas.parentElement?.id === 'solar-viewport') {
        window.draws++;
        const program = this.getParameter(this.CURRENT_PROGRAM);
        const loc = this.getUniformLocation(program, 'modelViewMatrix');
        const m = loc && this.getUniform(program, loc);
        if (m && Math.abs(m[12]) + Math.abs(m[13]) < .0001 && m[14] < -1) {
          const axis = [m[2], m[6], m[10]];
          const projection = this.getUniform(program, this.getUniformLocation(program, 'projectionMatrix'));
          window.frame = { f: projection[5], d: -m[14], axis: axis.map(x => x / Math.hypot(...axis)),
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
  await wait(() => document.querySelector('#solar-open'));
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
  if (mobile) await press('#solar-open');
  else await p.locator('#solar-open').press('Enter');
  await wait(() => document.querySelector('#solar-bodies button'));
  return { p, wait, press, frame, maps };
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
  async function download() {
    const [file] = await Promise.all([p.waitForEvent('download'), press('#solar-png')]);
    assert.equal(file.suggestedFilename(), 'orbit-watch-saturn-2028-02-29T23-59-57.123Z.png');
    const data = await readFile(await file.path());
    assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    return 'data:image/png;base64,' + data.toString('base64');
  }
  const option = p.getByRole('checkbox', { name: 'Transparent background' });
  assert.equal(await option.isChecked(), false);
  const dark = await download();
  await press('#solar-transparent-label');
  assert(await option.isChecked());
  const transparent = await download();
  await press('#solar-transparent-label');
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
    const [a, b, flat] = pixels;
    if (flat.width !== b.width || flat.height !== b.height) throw Error('Dark PNG resized');
    const bg = [8, 13, 23];
    let partial = 0;
    for (let i = 0; i < b.rgba.length; i += 4) {
      const alpha = b.rgba[i + 3] / 255;
      if (flat.rgba[i + 3] !== 255) throw Error('Non-opaque dark PNG');
      const blended = alpha > 0 && alpha < 1;
      if (blended) partial++;
      for (let c = 0; c < 3; c++) {
        const expected = Math.round(b.rgba[i + c] * alpha + bg[c] * (1 - alpha));
        if (Math.abs(flat.rgba[i + c] - expected) > (blended ? 1 : 0)) throw Error('Wrong PNG blend');
      }
    }
    if (b.rgba[3] !== 0 || partial < b.width * b.height * .01) throw Error('Missing background or rings');
    return { w: b.width, h: b.height, partial, colors: new Set(new Uint32Array(b.rgba.buffer)).size,
      equal: a.width === b.width && a.height === b.height && a.rgba.every((v, i) => v === b.rgba[i]) };
  }, [reference, transparent, dark]);
  await offline.close();
  console.log('Offline PNG', result);
  assert.ok(result.colors > 100 && result.equal && result.w === expected.w && result.h === expected.h);
}

async function skyPixels(p) {
  const sky = p.locator('#solar-sky');
  assert(await sky.isVisible());
  return sky.evaluate(c => {
    const model = document.querySelector('#solar-viewport canvas');
    if (c.width !== model.width || c.height !== model.height) throw Error('Sky size mismatch');
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    // Compare exact positions and alpha. Chromium can round RGB on repeated readback.
    const lit = [];
    for (let i = 3; i < data.length; i += 4) if (data[i]) lit.push(i, data[i]);
    if (lit.length < 200 || lit.length > c.width * c.height * .1) throw Error('Missing or crowded sky');
    return lit.join(',');
  });
}

async function retryDetails() {
  const { p, press, frame, wait } = await open({ width: 320, height: 640 }, true);
  const hits = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await p.route('**/textures/solar/*', async r => {
    const file = r.request().url().split('/').pop();
    hits.push(file);
    if (file === 'saturn-pps.png') {
      if (hits.filter(x => x === file).length <= 2) return r.abort('internetdisconnected');
      await gate;
    }
    await r.continue();
  });
  const saturn = 'button[data-body="saturn"]';
  const retry = p.locator('#solar-retry');
  const canvas = p.locator('#solar-viewport canvas');
  const ready = () => wait(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
  const capture = async () => {
    const [file] = await Promise.all([p.waitForEvent('download'), press('#solar-png')]);
    assert.equal(file.suggestedFilename(), 'orbit-watch-saturn-2028-02-29T23-59-57.123Z.png');
    return readFile(await file.path());
  };
  const pose = async () => {
    await canvas.focus();
    await p.keyboard.press('ArrowRight');
    await press('#solar-zoom-in');
  };
  await press(saturn);
  await press('#solar-inspect');
  await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'partial');
  assert(await p.locator('#solar-focus').isHidden());
  assert.match(await p.locator('#solar-issue').innerText(), /legacy rings/);
  assert((await retry.boundingBox()).height >= 44);
  assert(await p.locator('#solar-dialog').evaluate(el => el.scrollWidth <= el.clientWidth));
  await p.locator('#solar-phase').press('ArrowRight');
  await pose();
  const chosen = await frame();
  const legacy = await capture();
  await press('#solar-retry');
  await wait(() => document.querySelector('#solar-retry').getAttribute('aria-disabled') === 'false');
  assert(await retry.isVisible());
  assert(legacy.equals(await capture()));
  await retry.press('Enter');
  await p.keyboard.press('Enter');
  assert(await retry.isDisabled());
  assert(legacy.equals(await capture()), 'Keep legacy pixels throughout the delayed retry');
  await retry.focus();
  release();
  await ready();
  assert(await canvas.evaluate(el => el === document.activeElement));
  assert(await retry.isHidden());
  assert.deepEqual(await frame(), chosen);
  assert.equal(await p.locator('#solar-phase').inputValue(), '52');
  assert.deepEqual(hits.sort(), ['saturn-pps.png', 'saturn-pps.png', 'saturn-pps.png', 'saturn-rings.webp', 'saturn.webp']);
  const upgraded = await capture();
  const sky = await skyPixels(p);
  assert((await p.locator('#solar-stars-control').boundingBox()).height >= 44);
  await press('#solar-stars-label');
  assert(await p.locator('#solar-sky').isHidden());
  assert(upgraded.equals(await capture()), 'Screen stars must not change the model PNG');
  await press('#solar-stars-label');
  assert(await skyPixels(p) === sky);
  assert(!legacy.equals(upgraded));
  await press(saturn);
  await ready();
  await pose();
  assert(upgraded.equals(await capture()), 'Rings and shadow must match a clean measured render');
  console.log('PASS in-place Saturn retry', chosen);
  await p.close();
}

async function focusView() {
  const portrait = { width: 320, height: 568 };
  const { p, wait, press, frame } = await open(portrait, true, false, 'zh-CN');
  const toggle = p.locator('#solar-focus');
  const png = async () => {
    const [file] = await Promise.all([p.waitForEvent('download'), press('#solar-png')]);
    return readFile(await file.path());
  };
  assert(await toggle.isHidden());
  await press('button[data-body="saturn"]');
  await press('#solar-inspect');
  await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
  await p.locator('#solar-viewport canvas').press('ArrowRight');
  await press('#solar-zoom-in');
  const before = await frame(), pixels = await png();
  const scroll = await toggle.evaluate(e => {
    e.scrollIntoView({ block: 'center' });
    return e.closest('dialog').scrollTop;
  });
  await press('#solar-focus');
  const full = await frame();
  assert(full.w * full.h > 2 * before.w * before.h);
  same(full, before, before.d * fit(before) / fit(full));
  assert.equal(await toggle.innerText(), '退出专注');
  assert.equal(await p.locator('#solar-focus-name').innerText(), '土星');
  assert(await p.locator('#solar-bodies').isHidden());
  const turned = await frame({ width: 568, height: 320 });
  same(turned, before, before.d * fit(before));
  same(await frame(portrait), full);
  await press('#solar-focus');
  same(await frame(), before);
  assert(await toggle.evaluate(e => e === document.activeElement));
  assert.equal(await toggle.evaluate(e => e.closest('dialog').scrollTop), scroll);
  assert(pixels.equals(await png()), 'Focus round trip must preserve the downloaded PNG');
  await press('#solar-focus');
  await frame();
  const wideFocus = await frame({ width: 568, height: 320 });
  await press('#solar-zoom-in');
  await press('#solar-focus');
  const normal = await frame();
  assert(wideFocus.w * wideFocus.h > 1.4 * normal.w * normal.h);
  same(normal, turned, turned.d * .8);
  await p.close();
  console.log('PASS touch focus and PNG', { before, full, wideFocus, normal });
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
  // Repeat with a warm renderer. Chromium can deliver touchend after a
  // fast drag without activating the next tap, even on the right target.
  let chosen;
  for (let i = 0; i < 3; i++) {
    if (i) {
      await press('#solar-reset-view');
      await press('#solar-zoom-in');
      await frame(phone);
      same(await frame(wide), before);
    }
    await canvas.evaluate(e => e.scrollIntoView({ block: 'center' }));
    const b = await canvas.boundingBox();
    const cdp = await p.context().newCDPSession(p);
    for (const [type, dx] of [['touchStart', 0], ['touchMove', 50], ['touchEnd', 0]]) {
      const touchPoints = type === 'touchEnd' ? [] : [{ x: b.x + b.width / 2 + dx, y: b.y + b.height / 2 }];
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    }
    await cdp.detach();
    await p.evaluate(() => {
      window.reference = null;
      document.querySelector('#solar-zoom-in').addEventListener('click', e => {
        if (e.isTrusted && e.pointerType === 'touch') {
          window.dragged = window.frame;
          window.record = true;
        }
      }, { capture: true, once: true });
    });
    await press('#solar-zoom-in');
    await p.waitForFunction(() => window.record && !!window.reference, null, { polling: 40, timeout: 5000 });
    chosen = await frame();
    const dragged = await p.evaluate(() => { window.record = false; return window.dragged; });
    near(chosen.d, before.d * .8);
    assert.ok(chosen.axis.some((x, i) => Math.abs(x - before.axis[i]) > .01));
    same(chosen, dragged, dragged.d * .8);
  }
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
  assert.equal(await canvas.getAttribute('tabindex'), null);
  await press('#solar-zoom-in');
  assert(await p.locator('#solar-png').isHidden());
  assert(await p.locator('#solar-transparent').isHidden());
  assert(await p.locator('#solar-focus').isHidden());
  assert(await p.locator('#solar-sky').isHidden());
  assert(await p.locator('#solar-stars').isHidden());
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

async function keyboard() {
  const { p, wait, frame } = await open({ width: 1050, height: 780 }, false);
  const canvas = p.locator('#solar-viewport canvas');
  const key = k => p.keyboard.press(k);
  const focused = selector => p.evaluate(s => document.activeElement.matches(s), selector);
  async function tabTo(selector, direction = 'Tab') {
    for (let i = 0; i < 25; i++) {
      if (await focused(selector)) return;
      await key(direction);
    }
    assert.fail('Cannot tab to ' + selector);
  }
  assert.equal(await canvas.getAttribute('tabindex'), null);
  await frame();
  const overview = await skyPixels(p);
  await tabTo('#solar-stars');
  assert(await p.getByRole('checkbox', { name: 'Illustrative stars' }).isChecked());
  await key('Space');
  assert(await p.locator('#solar-sky').isHidden());
  await key('Space');
  assert(await skyPixels(p) === overview);
  await tabTo('#solar-inspect', 'Shift+Tab');
  await key('Enter');
  assert(await focused('#solar-inspect'));
  await tabTo('#solar-query');
  await p.keyboard.type('Sat');
  assert.equal(await p.locator('#solar-dialog button[data-body]:visible').count(), 1);
  await key('Tab');
  assert(await focused('#solar-clear'));
  await key('Enter');
  assert(await focused('#solar-query'));
  assert.equal(await p.locator('#solar-bodies button:visible').count(), 9);
  await tabTo('button[data-body="saturn"]');
  await key('Enter');
  await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
  await tabTo('canvas:focus-visible');
  assert.match(await canvas.getAttribute('aria-label'), /Saturn/);
  assert(await p.locator('#solar-camera-keys').isVisible());
  const home = await frame();
  await p.evaluate(() => window.addEventListener('keydown', e => { window.handled = e.defaultPrevented; }));
  for (const k of ['Control++', 'Meta+-', 'Shift+ArrowUp', 'Alt+ArrowDown', 'o']) {
    await key(k);
    assert.equal(await p.evaluate(() => window.handled), false, k);
    same(await frame(), home);
  }
  for (const [out, back, axis] of [['ArrowRight', 'ArrowLeft', 0], ['ArrowUp', 'ArrowDown', 1]]) {
    await key(out);
    assert(await p.evaluate(() => window.handled));
    const moved = await frame();
    near(moved.d, home.d);
    assert(moved.axis[axis] > home.axis[axis] + .03);
    await key(back);
    same(await frame(), home);
  }
  const initial = await skyPixels(p);
  await key('ArrowLeft');
  const rotated = await skyPixels(p);
  assert(rotated !== initial, 'Rotate the sky with the camera');
  const turned = await frame();
  await key('Shift+Equal');
  same(await frame(), turned, home.d * .8);
  for (let i = 0; i < 5; i++) await key('+');
  same(await frame(), turned, 2.7);
  for (let i = 0; i < 13; i++) await key('-');
  same(await frame(), turned, 32);
  assert(await skyPixels(p) === rotated, 'Dolly zoom must not move the stars');
  await key('Home');
  assert(await skyPixels(p) === initial, 'Reset must restore the same stars');
  same(await frame(), home);
  await key('Tab');
  assert(await focused('#solar-zoom-out'));
  await key('ArrowRight');
  same(await frame(), home);
  await tabTo('#solar-compare-title');
  await key('Enter');
  assert.equal(await p.locator('#solar-ratio').innerText(), '≈ 9.45×');
  assert(await focused('#solar-compare-title'));
  same(await frame(), home);
  await key('Space');
  assert(await p.locator('#solar-ratio').isHidden());
  await tabTo('#solar-phase');
  const phase = p.locator('#solar-phase');
  const before = Number(await phase.inputValue());
  await key('ArrowRight');
  assert.equal(Number(await phase.inputValue()), before + 1);
  same(await frame(), home);
  await tabTo('#solar-jump');
  await key('Enter');
  assert(await focused('#solar-date'));
  const date = p.locator('#solar-date');
  const original = await date.inputValue();
  await key('ArrowUp');
  assert.notEqual(await date.inputValue(), original);
  same(await frame(), home);
  await key('Escape');
  assert(await focused('#solar-jump'));
  await tabTo('canvas', 'Shift+Tab');
  await tabTo('#solar-focus');
  for (let i = 0; i < 3; i++) {
    await key('Enter');
    assert(await focused('canvas'));
    assert.equal(await p.locator('#solar-focus').innerText(), 'Exit focus');
    const full = await frame();
    await key('ArrowUp');
    const changed = await frame();
    assert.notDeepEqual(changed.axis, full.axis);
    await key('Escape');
    assert(await focused('#solar-focus'));
    same(await frame(), changed);
  }
  await key('Escape');
  await wait(() => document.activeElement.id === 'solar-open');
  await p.close();
  console.log('PASS keyboard camera, clamps, focus, modifiers and native controls');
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

async function belt(locale, fallback = false) {
  const { p, press, frame, wait, maps } = await open({ width: 320, height: 700 }, true, fallback, locale);
  const zh = locale === 'zh-CN';
  const chip = id => 'button[data-body=' + id + ']';
  const text = id => p.locator('#solar-' + id).innerText();
  const query = p.locator('#solar-query');
  const visible = () => p.locator('#solar-dialog button[data-body]:visible').evaluateAll(bs => bs.map(b => b.dataset.body));
  const initial = await visible();
  const selected = await text('selected');
  assert.equal(initial.length, 13);
  await query.fill('  GeRaSiMeNkO ');
  assert.deepEqual(await visible(), ['comet67p']);
  await query.fill(zh ? '冥王' : 'dwarf');
  assert.deepEqual(await visible(), ['pluto']);
  await query.fill('xyz-no-match');
  assert.deepEqual(await visible(), []);
  assert.match(await text('empty'), zh ? /没有匹配/ : /No matching/);
  assert.equal(await text('selected'), selected);
  await press('#solar-clear');
  assert.deepEqual(await visible(), initial);
  assert(await query.evaluate(el => document.activeElement === el));
  if (!fallback) {
    await frame();
    assert(await p.evaluate(() => window.grains > 0));
    await press('#solar-belt-label');
    assert(await p.locator(chip('ceres')).isHidden());
    await query.fill('Ceres');
    assert.deepEqual(await visible(), []);
    assert(await p.locator('#solar-sky').isVisible());
    await press('#solar-belt-label');
    assert.deepEqual(await visible(), ['ceres']);
  }
  await query.fill('');
  const comparison = p.locator('#solar-compare');
  assert(await comparison.isHidden()); // Earth
  const summary = p.locator('#solar-compare-title');
  for (const [id, radius] of [['sun', 695700], ['mercury', 2440.53], ['jupiter', 71492]]) {
    await press(chip(id));
    assert.equal(await text('compare-title'), zh ? '与地球比较直径' : 'Diameter vs Earth');
    assert(await p.locator('#solar-ratio').isHidden());
    await summary.evaluate(el => el.scrollIntoView({ block: 'center' }));
    const viewport = p.locator('#solar-viewport');
    const before = await viewport.boundingBox();
    await press('#solar-compare-title');
    assert.deepEqual(await viewport.boundingBox(), before);
    const ratio = radius / 6378.137;
    assert.equal(await text('ratio'), '≈ ' + ratio.toFixed(2) + '×');
    assert.equal(await text('compare-body'), await text('selected'));
    const [body, earth] = await comparison.locator('circle').evaluateAll(cs => cs.map(c => c.getBoundingClientRect().width));
    assert(earth > 0 && Math.abs(body - earth * ratio) < .02, id + ' disc scale');
    assert(await comparison.evaluate(el => el.scrollWidth <= el.clientWidth));
    await press('#solar-compare-title');
  }
  await query.fill(zh ? '木星' : 'Jup');
  assert.deepEqual(await visible(), ['jupiter']);
  await press(chip('jupiter'));
  await query.press('Escape');
  assert.deepEqual(await visible(), initial);
  await press('#solar-europa-title');
  await wait(() => document.querySelector('#solar-europa-path').points.length === 97);
  assert.match(await text('europa-title'), zh ? /木卫二/ : /Europa/);
  await press('#solar-jump');
  await p.locator('#solar-date').fill('2026-01-01');
  await p.locator('#solar-clock').fill('00:00');
  await press('#solar-apply');
  const marker = p.locator('#solar-europa-marker');
  for (const [offset, distance, x, y] of [[0, '674,900', 83487, -606582], [1, '665,200', 629308, 189259]]) {
    if (offset) await press('#solar-day-forward');
    assert.equal(await text('europa-km'), '≈ ' + distance + ' km');
    assert(await marker.isVisible());
    const [u, v] = await marker.evaluate(g => {
      const m = g.transform.baseVal[0].matrix;
      return [m.e, m.f];
    });
    assert(Math.hypot(u * 8000 - x, -v * 8000 - y) < 225);
    assert(await p.locator('#solar-dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
  }
  for (const id of ['ganymede', 'io', 'callisto']) {
    assert.equal(await p.locator('#solar-' + id + '-surface').isVisible(), !fallback);
    assert(!maps.includes(id));
  }
  assert.equal(await p.locator('#solar-europa-direct').isVisible(), !fallback);
  const surface = p.locator('#solar-europa-surface');
  assert.equal(await surface.isVisible(), !fallback);
  assert(!maps.includes('europa'));
  assert(await p.locator('#solar-landmarks').isHidden());
  if (!fallback) {
    await p.route('**/textures/solar/europa.webp', r => r.abort(), { times: 1 });
    await press('#solar-europa-surface');
    await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'fallback');
    assert(await p.locator('#solar-png').isDisabled());
    assert(await p.locator('#solar-landmarks').isHidden());
    await press('#solar-retry');
    await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
    assert.equal(await text('selected'), zh ? '木卫二' : 'Europa');
    assert.match(await text('caption'), zh ? /极区/ : /poles/);
    for (const id of ['copy', 'metrics', 'compare', 'phase-field']) assert(await p.locator('#solar-' + id).isHidden());
    const start = await frame();
    same(start, { d: 3.58 / fit(start), axis: [.340719, -.087156, .936117] });
    const [png] = await Promise.all([p.waitForEvent('download'), press('#solar-png')]);
    assert.equal(png.suggestedFilename(), 'orbit-watch-europa-2026-01-02T00-00-00.000Z.png');
    // Pwyll's bright rays below left of the darker central terrain.
    const [ray, center] = await p.evaluate(async ([data, { w, h, f, d }]) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const ctx = new OffscreenCanvas(w, h).getContext('2d');
      ctx.drawImage(image, 0, 0);
      const r = h * f / (2 * Math.sqrt(d * d - 1));
      return [.43, 0].map(k => [...ctx.getImageData(w / 2 - k*r, h / 2 + k*r, 1, 1).data]);
    }, [(await readFile(await png.path())).toString('base64'), start]);
    assert(ray[0] > center[0] + 50 && ray[0] === ray[2]);
    const guide = p.locator('#solar-landmarks');
    assert.equal(await guide.getAttribute('aria-label'), zh ? '居中查看撞击坑' : 'Center a crater');
    for (const [index, name, lat, west] of [[1, 'Pwyll', -25.2, 271.4], [2, 'Cilix', 2.6, 181.9]]) {
      const selector = '#solar-landmarks button:nth-child(' + index + ')';
      assert((await p.locator(selector).innerText()).includes(name));
      assert((await p.locator(selector).boundingBox()).height >= 44);
      await press(selector);
      // Invert the rendered model-space camera direction to IAU north/west.
      const { axis: [x, y, z], d } = await frame();
      near(d, 1.5);
      near(Math.asin(y) * 180 / Math.PI, lat);
      near((Math.atan2(-z, -x) * 180 / Math.PI + 360) % 360, west);
      const [shot] = await Promise.all([p.waitForEvent('download'), press('#solar-png')]);
      assert.equal(shot.suggestedFilename(), png.suggestedFilename());
      const contrast = await p.evaluate(async ([data, radius]) => {
        const im = new Image();
        im.src = 'data:image/png;base64,' + data;
        await im.decode();
        const ctx = new OffscreenCanvas(im.width, im.height).getContext('2d');
        ctx.drawImage(im, 0, 0);
        const luma = x => ctx.getImageData(im.width / 2 + x, im.height / 2, 1, 1).data[0];
        return luma(0) - luma(radius * im.height);
      }, [(await readFile(await shot.path())).toString('base64'), index === 1 ? .058 : .026]);
      assert(index === 1 ? contrast < -40 : contrast > 40, name + ' center contrast ' + contrast);
    }
    await p.locator('#solar-viewport canvas').press('Home');
    same(await frame(), start);
    await press('#solar-jupiter-back');
    assert(await guide.isHidden());
    assert.equal(await text('selected'), zh ? '木星' : 'Jupiter');
    assert(await surface.evaluate(el => el === document.activeElement));
    assert.equal(await text('europa-km'), '≈ 665,200 km');
    // Reopen with a warm map. Both targets must fit without a manual scroll.
    await frame({ width: 320, height: 568 });
    await press('#solar-europa-surface');
    await guide.waitFor({ state: 'visible' });
    const dialog = await p.locator('#solar-dialog').boundingBox();
    const box = await guide.boundingBox();
    assert(box.y >= dialog.y && box.y + box.height <= dialog.y + dialog.height);
    await press('#solar-jupiter-back');
    await frame({ width: 320, height: 700 });
  }
  const comet = p.locator('#solar-labels [data-body=comet67p]');
  await press(chip('comet67p'));
  assert(await p.locator('#solar-europa').isHidden());
  assert(await comparison.isHidden());
  assert.match(await text('selected'), zh ? /丘留莫夫/ : /Churyumov/);
  assert(await p.locator('#solar-inspect').isDisabled());
  for (const scale of ['distance', 'compact']) {
    await p.locator('#solar-scale').selectOption(scale);
    for (const date of ['2031-01-01', '2028-04-09']) {
      const available = date.startsWith('2028');
      await press('#solar-jump');
      await p.locator('#solar-date').fill(date);
      await p.locator('#solar-clock').fill('15:00');
      await p.evaluate(() => { window.cometDrawn = false; });
      await press('#solar-apply');
      assert.equal(await text('distance'), available ? '1.213 AU' : '—');
      assert.match(await text('epoch'), available ? /0.634, 1.034, 0.031/ : /超出范围|Outside range/);
      assert.equal(await comet.isVisible(), available && !fallback);
      assert.equal(await p.evaluate(() => window.cometDrawn), available && !fallback);
      assert(await p.locator('#solar-dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
    }
  }
  await press(chip('ceres'));
  assert(await comet.isHidden());
  assert.match(await text('epoch'), zh ? /超期外推/ : /Extrapolated/);
  await press('#solar-jump');
  await p.locator('#solar-date').fill('2026-12-14');
  await p.locator('#solar-clock').fill('09:02');
  await press('#solar-apply');
  for (const id of ['ceres', 'vesta']) {
    const first = id === 'ceres';
    await press(chip(id));
    assert.match(await text('description'), first ? /矮行星|Dwarf planet/ : /小行星|Asteroid/);
    assert.equal(await text('distance'), first ? '2.62 AU' : '2.514 AU');
    assert.equal(await p.locator('#solar-inspect').isEnabled(), !fallback);
    assert(!maps.includes(id));
    const guide = p.locator('#solar-landmarks');
    assert(await guide.isHidden());
    if (!fallback) {
      const url = `**/textures/solar/${id}.webp`;
      let fail;
      const gate = new Promise(resolve => { fail = resolve; });
      await p.route(url, async r => { await gate; await r.abort(); }, { times: 1 });
      await press('#solar-inspect');
      assert.equal(await p.locator('#solar-viewport').getAttribute('data-texture'), 'loading');
      assert(await guide.isHidden());
      fail();
      await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'fallback');
      assert(await guide.isHidden());
      assert(await p.locator('#solar-png').isDisabled());
      await press('#solar-retry');
      await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
      assert.match(await text('caption'), first ? (zh ? /深灰/ : /dark gray/) : (zh ? /扁球/ : /oblate/));
      assert(await p.locator(`#solar-${id}-credit`).isVisible());
      assert(await p.locator('#solar-copy').isHidden());
      assert(await p.locator('#solar-phase-field').isHidden());
      assert(await p.locator('#solar-dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
      const before = await frame();
      near(before.d, 3.58 * Math.hypot(.25, .22, 1) / fit(before));
      const sites = first ? [['Occator', 19.82, 239.33], ['Haulani', 5.8, 10.77]]
        : [['Marcia', 8.98, 339.55], ['Rheasilvia', -71.95, 86.3]];
      for (const [i, [name, lat, east]] of sites.entries()) {
        const selector = '#solar-landmarks button:nth-child(' + (i + 1) + ')';
        const button = p.locator(selector);
        assert((await button.innerText()).includes(name));
        assert(await button.evaluate(b => b.offsetHeight >= 44 && b.scrollWidth <= b.clientWidth));
        if (zh) await press(selector);
        else await button.press('Enter');
        // Invert the real draw's model-view axis, including the mesh's reset rotation.
        const { axis: [x, y, z], d } = await frame();
        near(Math.asin(y) * 180 / Math.PI, lat);
        near((Math.atan2(-z, x) * 180 / Math.PI + 360) % 360, east);
        near(d, first ? 1.5 : i ? 3.4 / fit(before) : 1.65);
      }
      await press('#solar-reset-view');
      same(await frame(), before);
      await press('#solar-zoom-in');
      await p.waitForFunction(d => window.frame.d < d, before.d, { polling: 40, timeout: 5000 });
      same(await frame(), before, before.d * .8);
      const [png] = await Promise.all([p.waitForEvent('download'), press('#solar-png')]);
      assert.equal(png.suggestedFilename(), `orbit-watch-${id}-2026-12-14T09-02-00.000Z.png`);
      if (!first) {
        // Check real grayscale detail in the central disk, away from sky and controls.
        const bytes = await readFile(await png.path());
        const shades = await p.evaluate(async data => {
          const im = new Image();
          im.src = 'data:image/png;base64,' + data;
          await im.decode();
          const ctx = new OffscreenCanvas(64, 64).getContext('2d');
          ctx.drawImage(im, 32 - im.width / 2, 32 - im.height / 2);
          const pixels = ctx.getImageData(0, 0, 64, 64).data;
          const gray = pixels.filter((_, i) => i % 4 === 0);
          return { count: new Set(gray).size, mean: gray.reduce((a, b) => a + b) / gray.length,
            neutral: pixels.every((v, i) => i % 4 === 3 || Math.abs(v - gray[i >> 2]) <= 2) };
        }, bytes.toString('base64'));
        assert(shades.neutral && shades.count > 25 && shades.mean > 60 && shades.mean < 115, JSON.stringify(shades));
        for (const body of ['ceres', 'vesta']) {
          await press('#solar-orbit');
          await press(chip(body));
          await press('#solar-inspect');
          await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
          assert(await p.locator(`#solar-${body}-credit`).isVisible());
        }
        same(await frame(), before);
        assert.deepEqual(maps, ['europa', 'europa', 'ceres', 'ceres', 'vesta', 'vesta']);
      }
      await press('#solar-orbit');
      assert(await guide.isHidden());
      assert.equal(await p.locator(chip(id)).getAttribute('aria-pressed'), 'true');
    }
    assert(await p.locator('#solar-dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
    const pos = () => p.locator('#solar-labels [data-body=' + id + ']').evaluate(e => [e.offsetLeft, e.offsetTop]);
    const start = await pos();
    await press('#solar-month-forward');
    assert.notEqual(await text('distance'), first ? '2.62 AU' : '2.514 AU');
    if (!fallback) {
      assert.notDeepEqual(await pos(), start);
      assert(await p.evaluate(() => window.grains > 30 && window.grains <= 1200));
    }
    await press('#solar-month-back');
    await p.locator('#solar-scale').selectOption(first ? 'distance' : 'compact');
  }
  await query.fill('PlUtO');
  assert.deepEqual(await visible(), ['pluto']);
  await press(chip('pluto'));
  assert.equal(await p.locator('#solar-inspect').isEnabled(), !fallback);
  assert.match(await text('charon-title'), zh ? /质心/ : /barycenter/);
  await press('#solar-charon-title');
  await wait(() => !document.querySelector('#solar-charon-panel').hidden);
  assert.equal(await text('charon-km'), '≈ 19,596 km');
  assert.equal(await p.locator('#solar-charon-surface').isVisible(), !fallback);
  assert(!maps.includes('charon'));
  for (const [angle, x, y] of [[139, -65.915, -57.273], [195, -84.196, 23.152]]) {
    if (angle === 195) await press('#solar-day-forward');
    assert((await text('charon-angle')).endsWith(angle + '°'));
    const [a, b] = await p.locator('#solar-charon-pair').evaluate(g =>
      [...g.querySelectorAll('circle')].map(dot => {
        const m = g.transform.baseVal[0].matrix;
        return [m.a * dot.cx.baseVal.value, m.b * dot.cx.baseVal.value];
      }));
    assert(Math.hypot(b[0] - x, b[1] - y) < .01);
    assert(Math.hypot(a[0] + x * .12205, a[1] + y * .12205) < .01);
  }
  await press('#solar-day-back');
  await press('#solar-month-forward');
  assert(await p.locator('#solar-charon-panel').isHidden());
  await press('#solar-month-back');
  assert(await p.locator('#solar-charon-panel').isVisible());
  assert(await p.locator('#solar-dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
  await p.locator('#solar-charon-title').press('Enter');
  assert(await p.locator('#solar-charon-panel').isHidden());
  assert.deepEqual(await visible(), ['pluto']);
  if (fallback) await press('#solar-clear');
  assert(!maps.includes('pluto'));
  if (!fallback) {
    await p.route('**/textures/solar/pluto.webp', r => r.abort(), { times: 1 });
    await press('#solar-inspect');
    assert.equal(await query.inputValue(), '');
    await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'fallback');
    assert(await p.locator('#solar-png').isDisabled());
    assert(await p.locator('#solar-focus').isHidden());
    assert.doesNotMatch(await text('mode-note'), /蓝灰色|Blue-gray/);
    await press('#solar-retry');
    await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
    assert.match(await text('description'), zh ? /斯普特尼克平原/ : /Sputnik Planitia/);
    assert.match(await text('caption'), zh ? /蓝灰色/ : /Blue-gray/);
    assert.match(await text('pluto-credit'), /PIA21861/);
    for (const id of ['phase-field', 'terrain-field', 'copy']) assert(await p.locator('#solar-' + id).isHidden());
    const start = await frame();
    // Model-space direction to 178.69°E, 19.51°N in the actual draw.
    same(start, { d: 3.58 / fit(start), axis: [.942337, .333971, .021549] });
    const canvas = p.locator('#solar-viewport canvas');
    await canvas.press('ArrowRight');
    assert.notDeepEqual((await frame()).axis, start.axis);
    await canvas.press('Home');
    same(await frame(), start);
    const [png] = await Promise.all([p.waitForEvent('download'), press('#solar-png')]);
    assert.equal(png.suggestedFilename(), 'orbit-watch-pluto-2026-12-14T09-02-00.000Z.png');
    const [center, west, east, south] = await p.evaluate(async ([data, { w, h, d, f }]) => {
      const im = new Image();
      im.src = 'data:image/png;base64,' + data;
      await im.decode();
      const ctx = new OffscreenCanvas(w, h).getContext('2d');
      ctx.drawImage(im, 0, 0);
      const r = h * f / (2 * Math.sqrt(d * d - 1));
      return [[0, 0], [-.58, .35], [.5, .35], [0, .97]].map(([x, y]) =>
        Array.from(ctx.getImageData(w / 2 + x * r, h / 2 + y * r, 1, 1).data));
    }, [(await readFile(await png.path())).toString('base64'), start]);
    assert(center[0] > 135 && center[0] === center[2] && west[0] < 65 && east[0] > 90);
    assert(south[2] - south[0] > 20 && south[3] === 255);
    async function checkCoverage(pose) {
      const coverage = zh ? /蓝灰色.*拼图.*无可用影像/ : /Blue-gray.*no usable imagery in this mosaic/;
      await press('#solar-focus');
      await frame();
      assert(await p.locator('#solar-caption').isHidden());
      assert.match(await text('mode-note'), coverage);
      const key = await p.locator('#solar-mode-note').boundingBox();
      assert(key.x + key.width < (await p.locator('#solar-zoom').boundingBox()).x);
      assert.match(await canvas.getAttribute('aria-describedby'), /\bsolar-caption\b/);
      await press('#solar-focus');
      same(await frame(), pose);
      assert.doesNotMatch(await text('mode-note'), coverage);
      assert.match(await text('caption'), zh ? /蓝灰色/ : /Blue-gray/);
    }
    await checkCoverage(start);
    await press('#solar-charon-title');
    await wait(() => !document.querySelector('#solar-charon-panel').hidden);
    assert(!maps.includes('charon'));
    await p.route('**/textures/solar/charon.webp', r => r.abort(), { times: 1 });
    await press('#solar-charon-surface');
    await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'fallback');
    assert(await p.locator('#solar-png').isDisabled());
    await press('#solar-retry');
    await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
    assert.equal(await text('selected'), zh ? '卡戎' : 'Charon');
    assert.match(await text('charon-credit'), /PIA21860/);
    assert(await p.locator('#solar-pluto-credit').isHidden());
    const view = await frame();
    same(view, { d: 3.58 / fit(view), axis: [.857265, .062791, -.511032] }); // Kubrick Mons
    const [file] = await Promise.all([p.waitForEvent('download'), press('#solar-png')]);
    assert.equal(file.suggestedFilename(), 'orbit-watch-charon-2026-12-14T09-02-00.000Z.png');
    // Project Revati (35.4°E, 20.7°N) independently. Its northern wall is in shadow.
    const samples = await p.evaluate(async ([data, { w, h, d, f }]) => {
      const im = new Image();
      im.src = 'data:image/png;base64,' + data;
      await im.decode();
      const ctx = new OffscreenCanvas(w, h).getContext('2d');
      ctx.drawImage(im, 0, 0);
      const rad = Math.PI / 180, a = 3.6 * rad;
      return [[3.6, 0], [21.7, 4.6], [19.7, 4.6], [-44, 0]].map(([lat, delta]) => {
        const y = Math.sin(lat * rad), z = Math.cos(lat * rad) * Math.cos(delta * rad);
        const k = h * f / (2 * (d - z * Math.cos(a) - y * Math.sin(a)));
        const x = w/2 + k * Math.cos(lat * rad) * Math.sin(delta * rad);
        const v = h/2 - k * (y * Math.cos(a) - z * Math.sin(a));
        return Array.from(ctx.getImageData(x, v, 1, 1).data);
      });
    }, [(await readFile(await file.path())).toString('base64'), view]);
    const [peak, north, southWall, gap] = samples;
    console.log('Charon', locale, samples);
    assert(peak[0] < 120 && north[0] + 25 < southWall[0] && gap[2] > gap[0] + 20);
    await checkCoverage(view);
    await press('#solar-jupiter-back');
    await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
    assert.equal(await canvas.getAttribute('aria-describedby'), 'solar-camera-keys solar-caption');
    assert(await p.locator('#solar-charon-surface').evaluate(el => el === document.activeElement));
    same(await frame(), start);
    assert.equal(maps.filter(id => id === 'charon').length, 2);
    await press('#solar-orbit');
    assert.equal(await canvas.getAttribute('aria-describedby'), 'solar-camera-keys');
    assert(await p.locator('#solar-pluto-credit').isHidden());
    assert.equal(await p.locator(chip('pluto')).getAttribute('aria-pressed'), 'true');
    assert.equal(maps.filter(id => id === 'pluto').length, 2);
  }
  await press(chip('saturn'));
  assert(await p.locator('#solar-inspect').isEnabled());
  await press('#solar-inspect');
  assert(await p.locator('#solar-belt').isHidden());
  await p.close();
  console.log('PASS belt', locale, { fallback });
}

async function marsElevation(mobile) {
  const { p, press, frame, wait } = await open(mobile ? { width: 320, height: 568 } : { width: 1280, height: 900 },
    mobile, false, mobile ? 'zh-CN' : 'en-US');
  const go = mobile ? press : selector => p.locator(selector).press('Enter');
  const key = p.locator('#solar-mola-key');
  const png = async () => {
    const [shot] = await Promise.all([p.waitForEvent('download'), go('#solar-png')]);
    assert.equal(shot.suggestedFilename(), 'orbit-watch-mars-2028-02-29T23-59-57.123Z.png');
    return readFile(await shot.path());
  };
  let requests = 0;
  await p.route('**/mars-mola.png', r => ++requests === 1 ? r.abort() : r.continue());
  await go('button[data-body=mars]');
  await go('#solar-inspect');
  await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
  await go('#solar-landmarks button:first-child');
  await go('#solar-zoom-in');
  const photo = await png();
  const before = await frame();
  assert.equal(requests, 0);
  await go('#solar-mola');
  await wait(() => /重试|Retry/.test(document.querySelector('#solar-mola').textContent));
  assert(await key.isHidden());
  assert(photo.equals(await png()));
  await go('#solar-mola');
  await key.waitFor();
  assert.match(await key.innerText(), mobile ? /水准面 km/ : /km from areoid/);
  const box = await key.boundingBox();
  assert(box.x + box.width < (await p.locator('#solar-zoom').boundingBox()).x);
  const summit = await frame();
  near(summit.d, before.d);
  near(Math.atan2(-summit.axis[2], summit.axis[0]) * 180 / Math.PI, -133.8);
  assert(!photo.equals(await png()));
  await go('#solar-mola');
  same(await frame(), before);
  assert(photo.equals(await png()));
  await go('#solar-mola');
  await key.waitFor();
  await go('#solar-landmarks button:last-child');
  const { axis: [x, y, z] } = await frame();
  near(Math.atan2(-z, x) * 180 / Math.PI, -64);
  assert(y < 0);
  await go('#solar-orbit');
  assert(await key.isHidden() && await p.locator('#solar-mola').isHidden());
  assert.equal(requests, 2);
  await p.close();
  console.log('PASS Mars MOLA', mobile ? 'zh touch' : 'en keyboard');
}

async function polarKeys(mobile, locale) {
  const { p, press, frame, wait } = await open(mobile ? { width: 320, height: 568 } : { width: 1280, height: 900 },
    mobile, false, locale);
  const go = mobile ? press : selector => p.locator(selector).press('Enter');
  const cdp = await p.context().newCDPSession(p);
  const note = p.locator('#solar-mode-note'), caption = p.locator('#solar-caption');
  const canvas = p.locator('#solar-viewport canvas');
  await go('button[data-body=jupiter]');
  for (const id of ['ganymede', 'callisto', 'europa', 'io']) {
    const entry = '#solar-' + id + (id === 'europa' ? '-direct' : '-surface');
    await go(entry);
    await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
    const detail = await caption.innerText(), credit = await note.innerText(), start = await frame();
    await go('#solar-focus');
    await frame();
    assert(await caption.isHidden());
    const focused = await note.innerText();
    if (id === 'io') {
      assert.equal(focused, credit);
      assert.equal(await canvas.getAttribute('aria-describedby'), 'solar-camera-keys');
    } else {
      const black = id === 'ganymede';
      assert.match(focused, locale === 'zh-CN' ? (black ? /极区.*黑.*影像缺口/ : /极区.*灰.*影像缺口/)
        : (black ? /Polar image gaps: black/ : /Polar image gaps: flat gray/));
      assert(focused.includes(credit) && credit.includes('USGS'));
      const box = await note.boundingBox();
      assert(box.x >= 0 && box.x + box.width < (await p.locator('#solar-zoom').boundingBox()).x);
      const name = await canvas.getAttribute('aria-label');
      const { nodes } = await cdp.send('Accessibility.getFullAXTree');
      const viewer = nodes.find(n => n.role.value === 'application' && n.name?.value === name);
      assert(detail && viewer?.description?.value.includes(detail), id + ' caption missing from focused viewer');
    }
    if (mobile) await go('#solar-focus');
    else await p.keyboard.press('Escape');
    same(await frame(), start);
    assert.equal(await note.innerText(), credit);
    assert.equal(await caption.innerText(), detail);
    await go('#solar-jupiter-back');
    assert(await p.locator(entry).evaluate(el => el === document.activeElement));
  }
  await p.close();
  console.log('PASS polar keys', locale, { mobile });
}

async function moonPicker(touch) {
  const { p, press, maps, wait } = await open({ width: 320, height: 568 }, touch, false, touch ? 'zh-CN' : 'en-US');
  const at = id => p.locator('#solar-' + id);
  const go = touch ? press : selector => p.locator(selector).press('Enter');
  const ready = () => wait(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
  await go('button[data-body=jupiter]');
  await go('#solar-inspect');
  await ready();
  const names = touch ? ['木卫一', '木卫二', '木卫三', '木卫四'] : ['Io', 'Europa', 'Ganymede', 'Callisto'];
  const buttons = at('moons').locator('button');
  assert.deepEqual(await buttons.allTextContents(), names);
  assert(await buttons.evaluateAll(items => items.every(b => b.offsetWidth >= 44 && b.offsetHeight >= 44
    && b.scrollWidth <= b.clientWidth)));
  assert(await at('dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
  assert.deepEqual(maps, []);
  const cardOpen = () => at('europa').evaluate(el => el.open);
  async function visit(entry, collapse = false) {
    const wasOpen = await cardOpen();
    await go('#solar-' + entry);
    await ready();
    assert.equal(await at('selected').innerText(), names[1]);
    assert(await at('copy').isHidden() && await at('png').isEnabled());
    if (collapse) await go('#solar-europa-title');
    await go('#solar-jupiter-back');
    await ready();
    assert.equal(await cardOpen(), wasOpen && !collapse);
    assert(await at(collapse ? 'europa-title' : entry).evaluate(el => el === document.activeElement));
    assert(await at('copy').isVisible());
  }
  assert(!await cardOpen());
  await visit('europa-direct');
  await go('#solar-europa-title');
  await visit('europa-surface');
  await visit('europa-direct');
  await visit('europa-surface', true);
  assert.deepEqual(maps, ['europa']);

  // A subsequent Tab can land before the dialog's queued close event.
  await p.evaluate(() => {
    document.querySelector('#solar-dialog').addEventListener('close', () => {
      window.focusAtClose = document.activeElement.id;
    }, { once: true, capture: true });
  });
  await Promise.all([p.keyboard.press('Escape'), p.keyboard.press(touch ? 'Shift+Tab' : 'Tab')]);
  await wait(() => window.focusAtClose !== undefined);
  const focus = await p.evaluate(() => [window.focusAtClose, document.activeElement.id]);
  assert.equal(focus[1], touch ? 'surface-open' : 'view-distro', 'Focus at close and after: ' + focus);
  await p.close();
}

async function moonSurface(mobile, id) {
  const io = id === 'io', callisto = id === 'callisto';
  const { p, press, wait, frame, maps } = await open(mobile ? { width: 320, height: 568 } : { width: 1280, height: 900 },
    mobile, false, mobile ? 'zh-CN' : 'en-US');
  const go = mobile ? press : selector => p.locator(selector).press('Enter');
  const ready = () => wait(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
  const entry = '#solar-' + id + '-surface', back = '#solar-jupiter-back';
  const at = id => p.locator('#solar-' + id);
  const save = async id => {
    const [file] = await Promise.all([p.waitForEvent('download'), go('#solar-png')]);
    assert.equal(file.suggestedFilename(), 'orbit-watch-' + id + '-2028-02-29T23-59-57.123Z.png');
    return readFile(await file.path());
  };
  assert(await p.locator(entry).isHidden());
  await go('button[data-body=jupiter]');
  await go('#solar-inspect');
  await ready();
  assert.deepEqual(maps, []);
  const name = { io: ['木卫一', 'Io'], ganymede: ['木卫三', 'Ganymede'], callisto: ['木卫四', 'Callisto'] }[id][mobile ? 0 : 1];
  assert.equal(await p.locator(entry).getAttribute('aria-label'), name + (mobile ? '近景' : ' close-up'));
  const box = await p.locator(entry).boundingBox();
  assert(box.height >= 44 && box.width >= 44 && box.x >= 0 && box.x + box.width <= p.viewportSize().width);
  const jupiter = await save('jupiter');
  const url = '**/textures/solar/' + id + '.webp';
  await p.route(url, r => r.abort(), { times: 1 });
  await go(entry);
  await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'fallback');
  assert(await at('png').isDisabled() && await at('retry').isVisible());
  if (mobile) await go('#solar-retry');
  else {
    // Finish a pending retry over Europa, then reuse the cached map on Jupiter.
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    await p.route(url, async r => { await pending; await r.continue(); }, { times: 1 });
    await Promise.all([p.waitForRequest(url), go('#solar-retry')]);
    await go(back);
    await go('#solar-europa-title');
    await go('#solar-europa-surface');
    await ready();
    const europa = await save('europa');
    const response = p.waitForResponse(url);
    release();
    await (await response).finished();
    assert(europa.equals(await save('europa')));
    await go(back);
    await go(entry);
  }
  await ready();
  assert.equal(await at('selected').innerText(), name);
  for (const moon of ['ganymede', 'io', 'callisto']) assert.equal(await at(moon + '-credit').isVisible(), id === moon);
  assert.match(await at('description').innerText(), mobile ? /非实时/ : /not live/);
  assert(await at('dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
  for (const id of ['copy', 'landmarks', 'europa', 'phase-field', 'metrics']) assert(await at(id).isHidden());
  const note = await at('mode-note').boundingBox();
  assert(note.x + note.width < (await at('zoom').boundingBox()).x);
  const start = await frame();
  const north = 14.70 * Math.PI / 180, west = 56 * Math.PI / 180;
  same(start, { d: 3.58 / fit(start), axis: callisto
    ? [Math.cos(north)*Math.cos(west), Math.sin(north), Math.cos(north)*Math.sin(west)]
    : [Math.SQRT1_2, 0, io ? -Math.SQRT1_2 : Math.SQRT1_2] });
  const png = await save(id);
  // Compare Valhalla to the darker terrain 12° north, Loki to its eastern rim and Tros to its mirror.
  const [center, reference] = await p.evaluate(async ([bytes, { w, h, f, d }, io, callisto]) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + bytes;
    await img.decode();
    if (img.width !== w || img.height !== h) throw Error('Export resized');
    const ctx = new OffscreenCanvas(w, h).getContext('2d');
    ctx.drawImage(img, 0, 0);
    const delta = io ? 360 - 308.80 - 45 : 45 - 27.26;
    const points = callisto ? [[0, 0], [12, 0]] : io ? [[12.97, delta], [12.97, delta+2]] : [[11.14, delta], [11.14, -delta]];
    return points.map(([latitude, degrees]) => {
      const lat = latitude * Math.PI / 180;
      const lon = degrees * Math.PI / 180;
      const k = h * f / (2 * (d - Math.cos(lat) * Math.cos(lon)));
      const x = w/2 + k*Math.cos(lat)*Math.sin(lon), y = h/2 - k*Math.sin(lat);
      const block = ctx.getImageData(x - 1, y - 1, 3, 3).data;
      return [0, 1, 2].map(c => Math.round(block.reduce((sum, v, i) => sum + (i % 4 === c ? v : 0), 0) / 9));
    });
  }, [png.toString('base64'), start, io, callisto]);
  if (callisto) assert(center[0] > 125 && center[0] > reference[0] + 25 && center[0] === center[2], String([center, reference]));
  else if (io) assert(center[0] > center[2] + 30 && center[0] > reference[0] + 35 && reference[0] < 110, String([center, reference]));
  else assert(center[0] > 145 && center[0] > reference[0] + 35 && center[0] === center[2], String([center, reference]));
  const canvas = at('viewport').locator('canvas');
  if (mobile) {
    const box = await canvas.boundingBox();
    const cdp = await p.context().newCDPSession(p);
    for (const type of ['touchStart', 'touchMove', 'touchEnd']) {
      const x = box.x + box.width/2 + (type === 'touchMove' ? 45 : 0);
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: box.y + box.height/2 }] });
    }
    await cdp.detach();
    await go('#solar-zoom-in');
  } else {
    await canvas.press('ArrowRight');
    await p.keyboard.press('+');
  }
  await p.waitForFunction(d => window.frame.d < d, start.d, { polling: 40, timeout: 5000 });
  const changed = await frame();
  near(changed.d, start.d * .8);
  assert(Math.abs(changed.axis[0] - start.axis[0]) > .01);
  if (callisto) {
    // Capture the rotated model during a real draw. A second Save would mask a missing redraw.
    await p.evaluate(() => { window.record = true; });
    await save(id);
    await canvas.evaluate(c => {
      window.loss = c.getContext('webgl2').getExtension('WEBGL_lose_context');
      window.beforeLoss = window.reference;
      window.reference = null;
      c.addEventListener('webglcontextlost', () => { window.lost = true; }, { once: true });
      c.addEventListener('webglcontextrestored', () => { window.restored = true; }, { once: true });
      window.loss.loseContext();
    });
    await wait(() => window.lost);
    const blocked = await at('png').isDisabled() && await at('context').isVisible()
      && (await at('context').innerText()).includes(mobile ? '重新打开' : 'reopen');
    await p.evaluate(() => window.loss.restoreContext());
    await wait(() => window.restored);
    assert(await p.evaluate(() => !!window.reference && window.reference === window.beforeLoss),
      'Restore must redraw the same surface without user input');
    await p.evaluate(() => { window.record = false; });
    same(await frame(), changed);
    assert(blocked && await at('context').isHidden() && await at('png').isEnabled());
  }
  await go(back);
  await ready();
  assert(await p.locator(entry).evaluate(el => document.activeElement === el));
  assert(await at('copy').isVisible() && jupiter.equals(await save('jupiter')));
  await go('#solar-orbit');
  await go(entry);
  await ready();
  assert(png.equals(await save(id)));
  await go(back);
  assert.equal(await at('orbit').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(maps, mobile ? [id, id] : [id, id, 'europa']);
  await p.close();
  console.log('PASS', id, mobile ? 'zh touch' : 'en keyboard', { center, reference, zoom: changed.d });
}

async function outerMoon(mobile, id) {
  const miranda = id === 'miranda';
  const parent = miranda ? 'uranus' : 'neptune';
  const { p, press, wait, frame, maps } = await open(mobile ? { width: 320, height: 568 } : { width: 1280, height: 900 },
    mobile, false, mobile ? 'zh-CN' : 'en-US');
  const go = mobile ? press : selector => p.locator(selector).press('Enter');
  const entry = '#solar-' + id + '-surface';
  const ready = () => wait(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
  await go('button[data-body=' + parent + ']');
  await go('#solar-inspect');
  await ready();
  const initial = await frame();
  const box = await p.locator(entry).boundingBox();
  assert(box.height >= 44 && box.x >= 0 && box.x + box.width <= p.viewportSize().width);
  assert(!maps.includes(id));
  await p.route('**/textures/solar/' + id + '.webp', r => r.abort(), { times: 1 });
  await go(entry);
  await wait(() => document.querySelector('#solar-viewport').dataset.texture === 'fallback');
  assert(await p.locator('#solar-png').isDisabled());
  const note = p.locator('#solar-mode-note');
  assert(await p.locator('#solar-focus').isHidden());
  assert.doesNotMatch(await note.textContent(), /蓝灰色|Blue-gray/);
  await go('#solar-retry');
  await ready();
  assert.equal(await p.locator('#solar-selected').innerText(),
    miranda ? (mobile ? '天卫五（米兰达）' : 'Miranda') : (mobile ? '海卫一' : 'Triton'));
  assert(await p.locator('#solar-copy').isHidden());
  assert(await p.locator('#solar-dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
  const view = await frame();
  same(view, { d: 3.58 / fit(view), axis: miranda ? [.286788, -.819152, .496732] : [.875775, -.430511, -.218355] });
  const [png] = await Promise.all([p.waitForEvent('download'), go('#solar-png')]);
  assert.equal(png.suggestedFilename(), 'orbit-watch-' + id + '-2028-02-29T23-59-57.123Z.png');
  const pixels = await p.evaluate(async ([data, { w, h, f, d }, miranda]) => {
    const im = new Image();
    im.src = 'data:image/png;base64,' + data;
    await im.decode();
    const ctx = new OffscreenCanvas(w, h).getContext('2d');
    ctx.drawImage(im, 0, 0);
    const rad = Math.PI / 180, a = (miranda ? -55 : -25.5) * rad;
    function sample(latitude, offset) {
      const lat = latitude * rad, delta = offset * rad;
      const y = Math.sin(lat), z = Math.cos(lat) * Math.cos(delta);
      const k = h * f / (2 * (d - z * Math.cos(a) - y * Math.sin(a)));
      const u = k * Math.cos(lat) * Math.sin(delta), v = h/2 - k * (y * Math.cos(a) - z * Math.sin(a));
      return ctx.getImageData(w/2 + u, v, 1, 1).data;
    }
    // I-1920 bright and dark walls of Alonso and Stephano, then missing north.
    if (miranda) return [sample(-41.41, 49.50)[1], sample(-42.52, 54.55)[1],
      sample(-38.72, -63.19)[1], sample(-41.05, -64.1)[1], ...sample(7, 0)];
    // Viviane Macula is darker than the same distance west of the view center.
    return [sample(-31, 22.5)[1], sample(-31, -22.5)[1]];
  }, [(await readFile(await png.path())).toString('base64'), view, miranda]);
  if (miranda) {
    assert(pixels[0] > pixels[1] + 30 && pixels[2] > pixels[3] + 30, JSON.stringify(pixels));
    assert.deepEqual(pixels.slice(4), [40, 56, 72, 255]);
  } else assert(pixels[0] + 30 < pixels[1], JSON.stringify(pixels));

  const caption = p.locator('#solar-caption');
  const detail = await caption.innerText();
  assert.match(detail, miranda ? (mobile ? /北半球.*标注/ : /north.*masked map labels/)
    : (mobile ? /北极/ : /north pole/i));
  await go('#solar-focus');
  await frame();
  assert(await caption.isHidden());
  assert.match(await note.innerText(), miranda ? (mobile ? /蓝灰色.*影像缺口.*遮罩/ : /Blue-gray.*image gaps or masked areas/)
    : (mobile ? /蓝灰色.*无影像/ : /Blue-gray.*no image/));
  const key = await note.boundingBox();
  assert(key.x + key.width < (await p.locator('#solar-zoom').boundingBox()).x);
  const canvas = p.locator('#solar-viewport canvas');
  assert.match(await canvas.getAttribute('aria-describedby'), /\bsolar-caption\b/);
  const name = await canvas.getAttribute('aria-label');
  const cdp = await p.context().newCDPSession(p);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  const viewer = nodes.find(n => n.role.value === 'application' && n.name?.value === name);
  assert(viewer?.description?.value.includes(detail), 'Canvas description must retain the hidden caption');
  if (mobile) await go('#solar-focus');
  else await p.keyboard.press('Escape');
  same(await frame(), view);
  assert.doesNotMatch(await note.innerText(), /蓝灰色|Blue-gray/);
  await go('#solar-jupiter-back');
  await ready();
  same(await frame(), initial);
  assert.doesNotMatch(await note.textContent(), /蓝灰色|Blue-gray/);
  assert.equal(await canvas.getAttribute('aria-describedby'), 'solar-camera-keys');
  assert(await p.locator(entry).evaluate(el => document.activeElement === el));
  assert.equal(maps.filter(name => name === id).length, 2);
  await p.close();
  console.log('PASS', id, { mobile, pixels });
}

try {
  await polarKeys(true, 'zh-CN');
  await polarKeys(false, 'en-US');
  for (const id of ['miranda', 'triton']) {
    await outerMoon(true, id);
    await outerMoon(false, id);
  }
  await belt('zh-CN');
  await belt('en-US');
  await belt('zh-CN', true);
  await belt('en-US', true);
  await retryDetails();
  await moonPicker(true);
  await moonPicker(false);
  console.log('PASS 320px moon picker and Europa return focus');
  for (const id of ['ganymede', 'io', 'callisto']) {
    await moonSurface(true, id);
    await moonSurface(false, id);
  }
  await marsElevation(true);
  await marsElevation(false);
  await focusView();
  await keyboard();
  await mobile();
  await desktop();
  const { p, press } = await open(phone, true, true);
  await press('button[data-body=uranus]');
  assert(await p.locator('#solar-miranda-surface').isHidden());
  await press('button[data-body=neptune]');
  assert(await p.locator('#solar-triton-surface').isHidden());
  await press('button[data-body=earth]');
  await p.setViewportSize(wide);
  await press('#solar-inspect');
  await p.setViewportSize(phone);
  assert(await p.locator('#solar-png').isHidden());
  assert(await p.locator('#solar-transparent').isHidden());
  assert(await p.locator('#solar-focus').isHidden());
  assert(await p.locator('#solar-sky').isHidden());
  assert(await p.locator('#solar-stars').isHidden());
  assert.equal(await p.locator('#solar-viewport [tabindex="0"]').count(), 0);
  assert.match(await p.locator('#solar-caption').innerText(), /WebGL is unavailable/);
  await p.close();
  assert.deepEqual(errors, []);
  console.log('Solar framing passed', browser.version());
} finally {
  await browser.close();
}
