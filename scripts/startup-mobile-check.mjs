/** Run against a local production server, e.g. npm start, with CHROME_PATH for Chromium. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const origin = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/').origin;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-CN', serviceWorkers: 'block' });
  const assets = new Map();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.origin === origin && /^\/(models|textures)\//.test(url.pathname)) {
      assets.set(url.pathname, Number(response.headers()['content-length'] ?? 0));
    }
  });
  await page.route('**/*', (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.route('**/noaa-planetary-k-index.json', r => r.fulfill({ json: [{ Kp: 6 }] }));
  await page.clock.setFixedTime(new Date('2026-12-23T10:45:00Z'));
  // Keep software GL rendering responsive in headless CI while exercising actual UI events and the first frame.
  await page.addInitScript(() => {
    const pending = new Map();
    let id = 0;
    window.requestAnimationFrame = (fn) => { pending.set(++id, fn); return id; };
    window.cancelAnimationFrame = (key) => pending.delete(key);
    window.drawTestFrame = () => {
      const frame = [...pending.values()];
      pending.clear();
      frame.forEach((fn) => fn(performance.now()));
    };
  });
  await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 35_000 });
  await page.waitForFunction(() => document.querySelector('#models-select option') && document.querySelector('#list-rows .row'), null, { polling: 120, timeout: 30_000 });
  const preview = page.waitForResponse((response) => response.url().includes('/models/iss-preview.glb') && response.ok());
  await page.evaluate(() => window.drawTestFrame());
  await preview;
  const startup = [...assets].reduce((sum, [, bytes]) => sum + bytes, 0);
  assert(assets.has('/textures/earth-day-preview.webp'));
  assert(assets.has('/textures/earth-night-preview.webp'));
  assert(startup > 0 && startup < 1_750_000, `Unexpected initial model/texture payload: ${startup}`);
  for (const path of ['/textures/moon-nasa.jpg', '/models/moon.glb', '/models/iss.glb', '/models/earth.glb']) assert(!assets.has(path), path);
  console.log('Cold-start models and textures:', startup, 'bytes');

  // Delay the three independent feeds until after the user has turned them off.
  await page.evaluate(() => {
    const original = window.fetch;
    window.pendingLayers = [];
    window.fetch = (url, ...rest) => {
      if (!/earthquake\.usgs|opensky-network|ovation_aurora/.test(String(url))) return original(url, ...rest);
      return new Promise(resolve => window.pendingLayers.push(n => resolve(Response.json({
        features: Array(n).fill({ geometry: { coordinates: [80, 20] }, properties: { mag: 5 } }),
        states: Array(n).fill([0, 0, 0, 0, 0, 80, 20, 10000, false]),
        coordinates: Array(n).fill([80, 60, 54]),
      }))));
    };
    const gl = WebGL2RenderingContext.prototype, draw = gl.drawArrays;
    gl.drawArrays = function (mode, start, count) {
      if (this.canvas.id === 'globe' && mode === this.POINTS) window.pointCounts.push(count);
      return draw.apply(this, arguments);
    };
  });
  const toggle = async () => {
    for (const key of ['e', 'j', 'u']) await page.keyboard.press(key);
  };
  const counts = () => page.evaluate(async () => {
    window.pointCounts = [];
    const pending = window.pendingLayers.splice(0);
    pending.forEach((finish, i) => finish(101 + i * 2));
    if (document.querySelector('[data-layer=flights]').getAttribute('aria-pressed') === 'true') {
      // The loader now consumes a bounded ReadableStream from an actual Response.
      const deadline = performance.now() + 3000;
      while (document.querySelector('#feed-notes').textContent.includes('加载')) {
        if (performance.now() > deadline) throw Error('Feeds still loading');
        await new Promise(resolve => setTimeout(resolve, 10));
      }
    }
    window.drawTestFrame();
    if (!window.pointCounts.length) throw Error('No globe draw');
    return [pending.length, ...[101, 103, 105].map(n => window.pointCounts.filter(v => v === n).length)];
  });
  await toggle();
  await toggle();
  assert.deepEqual(await counts(), [3, 0, 0, 0]);
  await toggle();
  assert.deepEqual(await counts(), [3, 1, 1, 1]);
  await toggle();
  assert.deepEqual(await counts(), [0, 0, 0, 0]);
  assert.equal(await page.locator('[data-layer=flights]').getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('#scrub').getAttribute('aria-label'), '模拟时间');
  await page.locator('#top-more summary').press('Enter');
  assert(await page.locator('#kp-info').isVisible());
  assert.match(await page.locator('#kp-info').innerText(), /G2/);
  await page.keyboard.press('Escape');

  const box = await page.evaluate(() => {
    document.getElementById('lunar-open').click();
    window.drawTestFrame();
    const stage = document.getElementById('stage').getBoundingClientRect();
    const panel = document.getElementById('lunar-panel').getBoundingClientRect();
    return {
      mode: document.getElementById('stage').dataset.lunarView,
      parent: document.getElementById('lunar-panel').parentElement.id,
      stageBottom: stage.bottom, panelTop: panel.top, stageWidth: stage.width,
    };
  });
  assert.equal(box.mode, 'pair');
  assert.equal(box.parent, 'app');
  assert(box.panelTop >= box.stageBottom && box.stageWidth <= 390, JSON.stringify(box));
  assert(!assets.has('/models/moon.glb'));
  console.log('Phone controls do not cover the canvas:', box);

  const moonModel = page.waitForResponse((response) => response.url().includes('/models/moon.glb') && response.ok());
  const moonMap = page.waitForResponse((response) => response.url().includes('/textures/moon-nasa.jpg') && response.ok());
  await page.evaluate(() => { document.getElementById('lunar-moon').click(); window.drawTestFrame(); });
  await Promise.all([moonModel, moonMap]);
  await page.evaluate(() => document.getElementById('lunar-exit').click());
  assert(await page.locator('#lunar-panel').isHidden());

  const issFull = page.waitForResponse((response) => /\/models\/iss\.glb\?/.test(response.url()) && response.ok());
  await page.evaluate(() => document.getElementById('models-open').click());
  await issFull;
  await page.waitForFunction(() => document.getElementById('models-dimensions').textContent.includes('108'), null, { polling: 150, timeout: 30_000 });
  assert.deepEqual(errors, []);
  console.log('Moon close-up and full ISS gallery still load original detailed assets.');
} finally {
  await browser.close();
}
