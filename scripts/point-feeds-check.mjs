/** BASE_URL points at the production server. All third-party traffic is intercepted. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:4173/');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const keys = ['quakes', 'flights', 'aurora'];
const paths = ['/4.5_week.geojson', '/states/all', '/ovation_aurora_latest.json'];
const state = [0, '', '', 1797728355, 0, 24, -13, 6000, false];
const data = [
  { metadata: { generated: 1797728301123 }, features: [
    { geometry: { coordinates: [-25, 24] }, properties: { mag: 6, time: 1797710000000 } }] },
  { time: 1797728360, states: [state, [...state.slice(0, 8), true], [...state.slice(0, 5), null, null, null, false]] },
  { 'Observation Time': '2026-12-20T00:50:00Z', 'Forecast Time': '2026-12-20T01:30:00Z',
    coordinates: [[348, -41, 55], [20, 50, 11]] },
];

async function check(phone) {
  const p = await browser.newPage({ serviceWorkers: 'block', locale: phone ? 'zh-CN' : 'en-US',
    viewport: phone ? { width: 320, height: 740 } : { width: 1440, height: 900 }, hasTouch: phone, isMobile: phone });
  const calls = [0, 0, 0], errors = [];
  let mode = 'good', release, flightCase;
  const arrivals = [];
  const held = keys.map((_, i) => new Promise(resolve => { arrivals[i] = resolve; }));
  const hold = new Promise(resolve => { release = resolve; });
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', async r => {
    const u = new URL(r.request().url());
    if (u.origin === base.origin) return r.continue();
    const i = paths.findIndex(path => u.pathname.endsWith(path));
    if (i < 0) return r.abort();
    calls[i]++;
    const headers = { 'Access-Control-Allow-Origin': '*' };
    if (i === 1 && flightCase) return r.fulfill({ json: flightCase, headers });
    if (mode === 'bad') {
      if (!i) return r.fulfill({ json: { features: [{}] }, headers });
      return i === 1 ? r.fulfill({ status: 429, headers }) : r.abort();
    }
    const json = mode === 'empty' ? [{ features: [] }, { states: data[1].states.slice(1) },
      { coordinates: [[12, 22, 11]], 'Observation Time': data[2]['Observation Time'] }][i] : data[i];
    if (mode === 'hold') { arrivals[i](); await hold; }
    await r.fulfill({ json, headers });
  });
  await p.clock.setFixedTime(new Date('2026-12-20T01:00:00Z'));
  await p.addInitScript(() => {
    const pending = [];
    window.requestAnimationFrame = fn => pending.push(fn);
    window.step = () => pending.splice(0).forEach(fn => fn(performance.now()));
    window.trusted = [];
    for (const type of ['click', 'keydown']) addEventListener(type, e => {
      if (e.isTrusted) window.trusted.push(e.key ?? e.target.dataset.layer);
    }, true);
  });
  const ready = () => p.waitForFunction(() => document.querySelector('#list-rows .row'), null, { polling: 80 });
  const notes = p.locator('#feed-notes');
  const wait = pattern => p.waitForFunction(re => [...document.querySelectorAll('#feed-notes > div')]
    .every(n => !n.hidden && new RegExp(re).test(n.textContent)), pattern, { polling: 50 });
  async function press(selector, key = 'Enter') {
    const el = p.locator(selector);
    if (!phone) return el.press(key);
    await el.evaluate(e => e.scrollIntoView({ block: 'center', inline: 'center' }));
    const b = await el.boundingBox();
    await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  }
  async function toggle() {
    for (const [i, k] of keys.entries()) {
      if (phone) await press('[data-layer=' + k + ']');
      else await p.keyboard.press('eju'[i]);
    }
  }
  // Project into the actual WebGL draw at the equator, prime meridian, 42° vertical FOV.
  const sample = () => p.evaluate(() => {
    window.step();
    const g = document.querySelector('#globe').getContext('webgl2');
    const w = g.drawingBufferWidth, h = g.drawingBufferHeight, rad = Math.PI / 180;
    return [[-25, 24, 1.008], [24, -13, 1.022], [-12, -41, 1.03]].map(([lon, lat, r]) => {
      const y = lat * rad, x = lon * rad;
      const scale = h / (2 * Math.tan(21 * rad) * (2.7 / r - Math.cos(y) * Math.cos(x)));
      const buf = new Uint8Array(6 * 6 * 4);
      g.readPixels(Math.round(w / 2 + scale * Math.cos(y) * Math.sin(x)) - 3,
        Math.round(h / 2 + scale * Math.sin(y)) - 3, 6, 6, g.RGBA, g.UNSIGNED_BYTE, buf);
      return Array.from(buf.filter((_, i) => i % 4 !== 3));
    });
  });
  await p.goto(base.href + '?cam=0,0,2.7', { waitUntil: 'domcontentloaded' });
  await ready();
  await p.evaluate(() => window.step());
  await p.keyboard.press('Control+e');
  assert.deepEqual(calls, [0, 0, 0]);
  await toggle();
  await wait(phone ? '已绘制 1 点' : '1 plotted');
  assert.deepEqual(await p.evaluate(() => window.trusted.slice(-3)), phone ? keys : [...'eju']);
  const text = await notes.innerText();
  console.log(text);
  for (const word of ['USGS', 'OpenSky', 'NOAA SWPC', '00:58:21 UTC', '00:59:20 UTC', '00:50:00 UTC', '01:30:00 UTC'])
    assert(text.includes(word), word);
  assert.doesNotMatch(text, /过时|Stale/);
  assert.match(text, phone ? /预报有效/ : /Forecast valid/);
  assert(await notes.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth));
  const on = await sample();
  await toggle();
  assert.equal(await notes.innerText(), '');
  mode = 'empty';
  await toggle();
  await wait(phone ? '无可绘制点' : 'No matching points');
  await wait(phone ? '时间未知' : 'time unknown');
  const empty = await sample();
  const gains = on.map((px, i) => Math.max(...px.map((v, k) => v - empty[i][k])));
  console.log('Peak RGB gains', gains);
  assert(gains.every(v => v > 25));
  await toggle();
  mode = 'bad';
  await toggle();
  await wait(phone ? '不可用' : 'Unavailable');
  assert.match(await p.locator('#flights-note').innerText(), /HTTP 429/);
  await toggle();
  mode = 'good';
  await p.clock.setFixedTime(new Date('2026-12-20T04:00:00Z'));
  await toggle();
  await wait(phone ? '已过时' : 'Stale');
  await toggle();
  mode = 'hold';
  await toggle();
  await wait(phone ? '加载中' : 'Loading');
  await Promise.all(held);
  assert.deepEqual(calls, [5, 5, 5]);
  await press('#view-distro');
  await wait(phone ? '三维地球' : 'Switch to Globe');
  mode = 'empty';
  await press('#view-globe');
  await wait(phone ? '无可绘制点' : 'No matching points');
  release();
  await sample();
  await wait(phone ? '无可绘制点' : 'No matching points');
  await toggle();
  assert.deepEqual(calls, [6, 6, 6]);
  await p.clock.setFixedTime(new Date('2026-12-20T01:00:00Z'));
  const flights = '[data-layer=flights]';
  for (const states of [null, [], undefined, 'invalid']) {
    flightCase = { time: 1797728360, states };
    await press(flights);
    await p.waitForFunction(() => /UTC|不可用|Unavailable/.test(document.querySelector('#flights-note').textContent),
      null, { polling: 50 });
    const note = await p.locator('#flights-note').innerText();
    if (states === null || Array.isArray(states)) {
      assert.match(note, /无可绘制点|No matching points/);
      assert(note.includes('2026-12-20 00:59:20 UTC'));
    } else assert.match(note, /不可用|Unavailable/);
    await press(flights);
  }

  // Exercise Console itself. Hiding the timeline must not collapse the phone globe.
  for (const visible of [false, true]) {
    await press('#console-btn');
    await press('#console-options label:has-text("' + (phone ? '时间轴' : 'Timeline') + '") input', 'Space');
    await press('#console-close');
    assert(await p.locator('#console-panel').isHidden());
    for (const [i, layer] of ['quakes', 'radar', 'quakes', 'radar'].entries()) {
      await press('[data-layer=' + layer + ']');
      await p.waitForFunction(() => !/Loading|加载/.test(document.querySelector('#layer-bar').innerText),
        null, { polling: 50 });
      assert.equal(await p.locator('#quakes-note').isVisible(), i < 2);
      assert.equal(await p.locator('#radar-note').isVisible(), i === 1 || i === 2);
      const rows = await p.locator('#app').evaluate(el => getComputedStyle(el).gridTemplateRows.split(' ').map(parseFloat));
      assert.equal(await p.locator('#timebar').isVisible(), visible);
      assert.equal(rows[3] > 0, visible);
      if (phone) assert(Math.abs(rows[2] - 740 * .68) < 1);
      else assert.equal(rows[3], visible ? 108 : 0);
      assert(await p.evaluate(() => document.querySelector('#layer-bar').getBoundingClientRect().bottom
        <= document.querySelector('#stage').getBoundingClientRect().top));
      console.log('Timeline', visible, i, rows.slice(0, 4));
    }
  }
  // Two E activations (one per timeline state) and four OpenSky responses.
  assert.deepEqual(calls, [8, 10, 6]);
  await p.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return this.id === 'globe' && type.startsWith('webgl') ? null : get.call(this, type, ...args);
    };
  });
  await p.reload({ waitUntil: 'domcontentloaded' });
  await ready();
  await toggle();
  await wait('WebGL');
  assert.deepEqual(calls, [8, 10, 6]);
  assert.deepEqual(errors, []);
  await p.close();
}
try {
  await check(true);
  await check(false);
  console.log('PASS point feeds', browser.version());
} finally { await browser.close(); }
