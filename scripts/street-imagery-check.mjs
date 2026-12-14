/** Run against the local app with CHROME_PATH. The test uses deterministic tile responses. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const url = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-CN', serviceWorkers: 'block' });
  const hits = [];
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  // Existing tile image providers are tested with an SVG fixture, without needing Internet during CI.
  await p.route('**/*', async (route) => {
    const r = new URL(route.request().url());
    if (r.origin === url.origin) return route.continue();
    if (r.hostname === 'server.arcgisonline.com' || r.hostname === 'service.pdok.nl') {
      hits.push(r.pathname);
      if (r.pathname.endsWith('/World_Imagery/MapServer/tile/19/260269/413393')) return route.fulfill({status:404,body:''});
      return route.fulfill({
        status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' },
        body: '<svg width="256" height="256" xmlns="http://www.w3.org/2000/svg"><rect width="256" height="256" fill="#347f67"/></svg>',
      });
    }
    return route.abort();
  });
  await p.addInitScript(() => {
    const tasks = new Map();
    let id = 0;
    window.requestAnimationFrame = (fn) => { tasks.set(++id, fn); return id; };
    window.cancelAnimationFrame = (key) => tasks.delete(key);
  });
  await p.goto(url.href, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => document.querySelector('#models-select option'), null, { timeout: 25_000, polling: 120 });
  await p.evaluate(() => document.getElementById('surface-open').click());
  await p.waitForFunction(() => document.querySelector('#surface-viewport img'), null, { polling: 100 });
  assert.match(await p.locator('#surface-scale').textContent(), /103\.8545°.*z16/);
  assert(hits.some((path) => /World_Imagery\/MapServer\/tile\/16\//.test(path)));
  const layout = await p.locator('#surface-dialog').evaluate((el) => el.scrollWidth <= el.clientWidth + 2);
  assert(layout, 'The imagery dialog should not overflow a phone viewport');
  await p.evaluate(() => { for (let i = 0; i < 3; i += 1) document.getElementById('surface-closer').click(); });
  const expected = await p.locator('#surface-scale').textContent();
  assert.match(expected, /z19.*0\.3/);
  await p.waitForFunction(() => document.querySelector('#surface-viewport img[src*="/tile/19/"]'), null, { polling: 100 });
  await p.waitForFunction(() => document.querySelector('#surface-viewport .surface-fallback-tile img[src*="/tile/18/"]'), null, { polling: 100 });
  await p.waitForFunction(() => document.getElementById('surface-status').textContent.includes('较低清晰度'), null, { polling: 100 });
  await p.evaluate(() => {
    const input = document.getElementById('surface-labels');
    input.checked = true;
    input.dispatchEvent(new Event('change'));
  });
  await p.waitForFunction(() => document.querySelector('#surface-viewport .surface-reference'), null, { polling: 100 });
  assert(hits.some((path) => /World_Transportation/.test(path)));
  await p.evaluate(() => document.getElementById('surface-viewport').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
  await p.waitForFunction((previous) => document.getElementById('surface-scale').textContent !== previous, expected, { polling: 100 });
  await p.evaluate(() => {
    const examples = document.getElementById('surface-examples');
    examples.value = 'amsterdam';
    examples.dispatchEvent(new Event('change'));
  });
  await p.waitForFunction(() => document.querySelector('#surface-viewport img[data-imagery-source="nl"]'), null, { polling: 100 });
  assert.match(await p.locator('#surface-credit').textContent(), /PDOK.*CC BY/);
  await p.evaluate(() => document.getElementById('surface-closer').click());
  await p.waitForFunction(() => document.querySelector('#surface-viewport img[data-imagery-source="nl"][src*="3857%3A21"]'), null, { polling: 100 });
  assert.match(await p.locator('#surface-scale').textContent(), /z21.*[1-9]\d?\.\d 厘米\/像素/);
  await p.evaluate(() => {
    const examples = document.getElementById('surface-examples');
    examples.value = 'singapore';
    examples.dispatchEvent(new Event('change'));
  });
  await p.waitForFunction(() => document.querySelector('#surface-viewport img[data-imagery-source="esri"]') && !document.getElementById('surface-credit').textContent.includes('PDOK'), null, { polling: 100 });
  await p.keyboard.press('Escape');
  assert(await p.locator('#surface-dialog').isHidden());
  assert.deepEqual(errors, []);
  console.log('Street imagery opens on mobile, reaches z19, fills missing tiles with a marked fallback, loads reference overlays, pans, selects regional open aerial at z21, and returns to the global source.');
} finally { await b.close(); }
