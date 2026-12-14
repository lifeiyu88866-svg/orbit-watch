/** Offline smoke test. Start npm run dev and set CHROME_PATH to Chromium. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const url = process.env.BASE_URL ?? 'http://127.0.0.1:5173/';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const assets = ['iss','tiangong','hubble','earth','moon','starlink','navsat','comsat','weather','eo','rocket','cubesat','relay'];
const errors = [];
const key = '2026-12-20T10:45:00Z';
async function prepare(viewport, locale) {
  const page = await browser.newPage({ viewport, locale, serviceWorkers: 'block' });
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.route('**/*', (route) => new URL(route.request().url()).origin === new URL(url).origin ? route.continue() : route.abort());
  await page.clock.setFixedTime(new Date(key));
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await page.waitForFunction(() => document.querySelector('#models-select option'), null, { timeout: 90_000 });
  return page;
}
async function dimensions(page) {
  await page.waitForFunction(() => document.querySelector('#models-dimensions').textContent.includes('×'), null, { timeout: 90_000 });
  return page.locator('#models-dimensions').textContent();
}
try {
  const desktop = await prepare({ width: 1300, height: 900 }, 'en-US');
  await desktop.locator('#models-open').click();
  for (const id of assets) {
    await desktop.locator('#models-select').selectOption(id);
    const bounds = await dimensions(desktop);
    assert.match(bounds, /[0-9].*×.*[0-9]/);
    if (id === 'iss') {
      assert.match(bounds, /108\.5/);
      if (process.env.MODEL_SHOT) await desktop.locator('#models-dialog').screenshot({ path: process.env.MODEL_SHOT });
    }
    console.log('PASS', id, bounds);
  }
  await desktop.locator('#models-top').click();
  await desktop.keyboard.press('Escape');
  await desktop.locator('#models-dialog').waitFor({ state: 'hidden' });
  assert.equal(await desktop.locator('#models-open').evaluate((el) => document.activeElement === el), true);
  await desktop.locator('#lunar-open').click();
  const readout = desktop.locator('#lunar-readout');
  await readout.waitFor();
  const initial = await readout.textContent();
  assert.match(initial, /\b[34]\d\d,\d{3} km centre to centre\b/);
  assert.equal(await desktop.locator('#stage').getAttribute('data-lunar-view'), 'pair');
  await desktop.locator('#lunar-later').click();
  await desktop.waitForFunction((before) => document.querySelector('#lunar-readout').textContent !== before, initial);
  await desktop.locator('#lunar-orbit').click();
  assert.equal(await desktop.locator('#stage').getAttribute('data-lunar-view'), 'orbit');
  await desktop.locator('#lunar-moon').click();
  assert.equal(await desktop.locator('#stage').getAttribute('data-lunar-view'), 'moon');
  if (process.env.MOON_SHOT) await desktop.locator('#stage').screenshot({ path: process.env.MOON_SHOT });
  await desktop.locator('#lunar-exit').click();
  await desktop.locator('#lunar-panel').waitFor({ state: 'hidden' });
  console.log('PASS desktop lunar controls', initial);
  await desktop.close();

  const mobile = await prepare({ width: 390, height: 844 }, 'zh-CN');
  await mobile.locator('#models-open').click();
  await dimensions(mobile);
  assert.equal(await mobile.locator('#models-dialog').evaluate((el) => el.scrollWidth <= el.clientWidth + 2), true);
  await mobile.locator('#models-select').selectOption('moon');
  assert.match(await dimensions(mobile), /km/);
  await mobile.locator('#models-close').click();
  await mobile.locator('#lunar-open').click();
  assert.match(await mobile.locator('#lunar-readout').textContent(), /地月中心距离/);
  assert.equal(await mobile.locator('#lunar-panel').evaluate((el) => el.getBoundingClientRect().width < 390), true);
  console.log('PASS mobile gallery and Earth–Moon layout');
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
