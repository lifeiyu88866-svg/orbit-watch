/** Against the local production build. No third-party traffic. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:4173/');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const now = Date.parse('2026-12-20T10:32:00Z');
const host = 'https://tilecache.rainviewer.com';
const toggle = '[data-layer=radar]';
// Red, green, masked magenta, dry. The high-latitude target catches equirectangular sampling.
const sites = [[51, -37], [-12, 17], [22, -30], [9, 7], [49, 169], [49, -169]];

async function run(phone) {
  const p = await browser.newPage({ serviceWorkers: 'block', locale: phone ? 'zh-CN' : 'en-US',
    viewport: phone ? { width: 320, height: 740 } : { width: 1440, height: 900 }, hasTouch: phone, isMobile: phone });
  const errors = [], calls = [];
  p.on('pageerror', e => errors.push(e.message));
  const tiles = await p.evaluate(sites => {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    return Array.from({ length: 8 }, (_, i) => {
      g.clearRect(0, 0, 512, 512);
      sites.forEach(([lat, lon], k) => {
        if (k === 3 || (i >= 4 && k !== 2)) return;
        const x = (180 + lon) / 360 * 1024 - (i % 2) * 512;
        const y = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) * 512 - (i % 4 >> 1) * 512;
        g.fillStyle = i >= 4 ? 'black' : ['red', 'lime', 'magenta', '', 'red', 'lime'][k];
        g.fillRect(x - 22, y - 22, 44, 44);
      });
      return c.toDataURL().split(',')[1];
    });
  }, sites);
  let mode = 'offline', release, held;
  const delayed = new Promise(resolve => { held = resolve; });
  const headers = { 'Access-Control-Allow-Origin': '*' };
  await p.route('**/*', async r => {
    const u = new URL(r.request().url());
    if (u.origin === base.origin) return r.continue();
    if (!u.hostname.endsWith('.rainviewer.com')) return r.abort();
    calls.push(u.pathname);
    if (mode === 'offline') return r.abort();
    if (u.pathname === '/public/weather-maps.json') {
      const time = now / 1000 - (mode === 'old' ? 3600 : 120);
      return r.fulfill({ headers, json: { host, radar: { past: [
        { time, path: '/v2/radar/abc' }, { time: time - 600, path: '/v2/radar/older' }],
        nowcast: [{ time: time + 600, path: '/v2/radar/future' }] } } });
    }
    const mask = u.pathname.startsWith('/v2/coverage/0/');
    const match = /\/512\/1\/([01])\/([01])\//.exec(u.pathname);
    if (u.origin !== host || !match || !(mask ? u.pathname.endsWith('/0/0_0.png')
      : u.pathname.startsWith('/v2/radar/abc/') && u.pathname.endsWith('/2/1_1.png'))) return r.abort();
    if (mask && mode === 'missing') return r.fulfill({ status: 503, headers });
    if (mask && mode === 'delay') await new Promise(resolve => { release = resolve; held(); });
    const i = (mask ? 4 : 0) + Number(match[1]) + Number(match[2]) * 2;
    await r.fulfill({ headers, contentType: 'image/png', body: Buffer.from(tiles[i], 'base64') });
  });
  await p.clock.setFixedTime(new Date(now));
  await p.addInitScript(() => {
    const pending = [];
    window.requestAnimationFrame = fn => pending.push(fn);
    window.step = () => pending.splice(0).forEach(fn => fn(performance.now()));
    const fetch = window.fetch;
    window.aborts = 0;
    window.fetch = (url, opts) => {
      if (String(url).includes('/v2/coverage/')) opts?.signal?.addEventListener('abort', () => window.aborts++);
      return fetch(url, opts);
    };
  });
  const wait = fn => p.waitForFunction(fn, null, { polling: 40 });
  async function press(sel = toggle) {
    if (!phone) return sel === toggle ? p.keyboard.press('v') : p.locator(sel).press('Enter');
    const el = p.locator(sel);
    await el.evaluate(e => e.scrollIntoView({ block: 'center', inline: 'center' }));
    const b = await el.boundingBox();
    await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  }
  const pixels = (pole = 0) => p.evaluate(({ sites, pole }) => {
    window.step();
    const gl = document.querySelector('#globe').getContext('webgl2');
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    // Independent perspective projection at the URL camera, with east right and north up.
    const deg = Math.PI / 180, a = (pole || 12) * deg;
    if (pole) sites = [...sites.slice(4), [88, 180], [64, 180]];
    else sites = sites.slice(0, 4);
    return sites.map(([lat, lon]) => {
      const b = lat * deg, l = (lon + (pole ? -180 : 12)) * deg;
      const x = Math.cos(b) * Math.sin(l);
      const y = Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(l);
      const z = Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(l);
      const scale = h / (2 * Math.tan(21 * deg) * (4 / 1.003 - z));
      const d = new Uint8Array(8 * 8 * 4);
      const lft = Math.round(w / 2 + x * scale) - 4, bot = Math.round(h / 2 + y * scale) - 4;
      gl.readPixels(lft, bot, 8, 8, gl.RGBA, gl.UNSIGNED_BYTE, d);
      const rgb = [0, 1, 2].map(k => Math.round(d.filter((_, i) => i % 4 === k).reduce((a, b) => a + b, 0) / 64));
      // Compare the luminance of the diagonal stripe to its gaps.
      const stripe = [[], []];
      for (let i = 0; i < 64; i++) {
        const m = (lft + bot + 1 + i % 8 + (i >> 3)) % 9;
        stripe[Number(m >= 7)].push(d[4 * i + 1]);
      }
      const avg = a => a.reduce((a, b) => a + b) / a.length;
      return [...rgb, Math.round(avg(stripe[1]) - avg(stripe[0]))];
    });
  }, { sites, pole });
  await p.goto(base.href + '?cam=12,-12,4', { waitUntil: 'domcontentloaded' });
  await wait(() => document.querySelector('#list-rows .row'));
  await p.evaluate(() => window.step());
  await p.keyboard.press('Control+v');
  assert.equal(calls.length, 0);
  const status = p.locator('#radar-status');
  const failed = async () => {
    await wait(() => !document.querySelector('#radar-retry').hidden);
    assert.match(await status.innerText(), phone ? /不可用/ : /unavailable/);
  };
  await press();
  await failed();
  mode = 'delay';
  await press('#radar-retry');
  await wait(() => /加载|Loading/.test(document.querySelector('#radar-status').textContent));
  await delayed;
  await press();
  assert.equal(await p.locator(toggle).getAttribute('aria-pressed'), 'false');
  assert(await p.evaluate(() => window.aborts > 0));
  mode = 'missing';
  await press();
  await failed();
  mode = 'ok';
  const start = calls.length;
  await press('#radar-retry');
  await wait(() => document.querySelector('#radar-status').textContent.includes('10:30:00 UTC'));
  release();
  assert.equal(calls.length - start, 9);
  assert.equal(new Set(calls.slice(start)).size, 9);
  assert(await p.locator('#radar-credit').isVisible());
  assert.equal(await p.locator('#radar-credit').getAttribute('href'), 'https://www.rainviewer.com/');
  assert(await p.evaluate(() => {
    const note = document.querySelector('#radar-note');
    return document.documentElement.scrollWidth <= innerWidth && note.scrollWidth <= note.clientWidth
      && note.getBoundingClientRect().bottom <= document.querySelector('#stage').getBoundingClientRect().top;
  }));
  const on = await pixels();
  if (process.env.RADAR_SHOT) {
    await p.locator('#layers').evaluate(el => el.scrollIntoView({ block: 'start' }));
    await p.screenshot({ path: process.env.RADAR_SHOT + (phone ? '-zh.png' : '-en.png') });
  }
  await press();
  const off = await pixels();
  console.log(phone, { on, off });
  assert(on[0][0] > 180 && on[0][1] < 75 && on[1][1] > 180 && on[1][0] < 75);
  assert(off[0][0] - off[0][1] < 75 && off[1][1] - off[1][0] < 75);
  assert(on[2][3] > 20 && Math.abs(on[3][3]) < 15);
  assert(on[3].slice(0, 3).every((c, i) => Math.abs(c - off[3][i]) < 20));
  assert(on[2][0] < 180 && on[2][2] < 180);
  await press();
  await wait(() => document.querySelector('#radar-status').textContent.includes('10:30:00 UTC'));
  assert.equal(calls.length - start, 9);
  await press();
  await p.clock.setFixedTime(new Date(now + 600000));
  mode = 'old';
  await press();
  await wait(() => /过时|Stale/.test(document.querySelector('#radar-status').textContent));
  await press();
  if (!phone) {
    mode = 'ok';
    await p.goto(base.href + '?cam=65,180,4', { waitUntil: 'domcontentloaded' });
    await wait(() => document.querySelector('#list-rows .row'));
    await press();
    await wait(() => document.querySelector('#radar-status').textContent.includes('10:30:00 UTC'));
    const edge = await pixels(65);
    console.log('dateline and pole', edge);
    assert(edge[0][0] > 180 && edge[0][1] < 75 && edge[1][1] > 180 && edge[1][0] < 75);
    assert(edge[2][3] > 20 && Math.abs(edge[3][3]) < 15);

    const count = calls.length;
    await p.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return this.id === 'globe' && type.startsWith('webgl') ? null : get.call(this, type, ...args);
      };
    });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await wait(() => document.querySelector('#list-rows .row'));
    await press();
    assert.match(await status.innerText(), /requires WebGL/);
    assert.equal(calls.length, count);
  }
  assert.deepEqual(errors, []);
  await p.close();
}
try {
  await run(true);
  await run(false);
  console.log('PASS radar', browser.version());
} finally { await browser.close(); }
