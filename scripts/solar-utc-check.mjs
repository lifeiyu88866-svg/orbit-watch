/** Run against a production build with BASE_URL and CHROME_PATH as in solar-atlas-check. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const initial = '2026-12-14T09:02:03.000Z';
const leap = '2028-02-29T23:59:57.000Z';
const errors = [];

async function run(locale, timezoneId, width) {
  const zh = locale === 'zh-CN';
  async function fresh(url) {
    const page = await browser.newPage({
      viewport: { width, height: 740 }, locale, timezoneId, isMobile: true, hasTouch: true, serviceWorkers: 'block',
    });
    page.on('pageerror', error => errors.push(String(error)));
    await page.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    await page.clock.setFixedTime(new Date(initial));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#solar-open', { state: 'visible' });
    assert.notEqual(await page.evaluate(() => new Date().getTimezoneOffset()), 0);
    return page;
  }

  const p = await fresh(base.href);
  const solar = id => p.locator('#solar-' + id);
  const instant = () => solar('time').getAttribute('datetime');
  const jump = p.getByRole('button', { name: zh ? '跳转到 UTC' : 'Jump to UTC' });
  const date = p.getByLabel(zh ? 'UTC 日期' : 'UTC date');
  const time = p.getByLabel(zh ? 'UTC 时间' : 'UTC time');
  await solar('open').tap();
  await p.waitForSelector('#solar-bodies button', { state: 'attached' });
  await jump.tap();
  assert(await date.evaluate(el => el === document.activeElement));
  assert.equal(await date.inputValue(), '2026-12-14');
  assert.equal(await time.inputValue(), '09:02:03');
  assert(await solar('dialog').evaluate(el => el.scrollWidth <= el.clientWidth));
  for (const id of ['jump', 'date', 'clock', 'apply', 'cancel']) {
    const box = await solar(id).boundingBox();
    assert(box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width, id);
  }
  await date.fill('2030-01-01');
  await solar('cancel').tap();
  assert.equal(await instant(), initial);
  await jump.press('Enter');
  assert.equal(await date.inputValue(), '2026-12-14');
  await p.keyboard.press('Escape');
  assert(await jump.evaluate(el => el === document.activeElement && el.getAttribute('aria-expanded') === 'false'));

  await jump.tap();
  for (const value of ['', '2027-02-29', '1956-12-31', '2101-01-01']) {
    // Native date controls sanitize impossible dates to an empty value.
    await date.evaluate((el, value) => { el.value = value; }, value);
    await solar('apply').tap();
    assert.match(await solar('jump-error').textContent(), /1957.*2100/);
    assert.equal(await instant(), initial);
  }
  await date.fill('2028-02-29');
  await time.fill('');
  await solar('apply').tap();
  assert(await time.evaluate(el => el === document.activeElement));
  assert.equal(await instant(), initial);
  await time.fill('23:59:57');
  if (zh) await time.press('Enter');
  else await solar('apply').tap();
  assert(await jump.evaluate(el => el === document.activeElement));
  assert.equal(await instant(), leap);
  assert.equal(await solar('time').textContent(), '2028-02-29 23:59:57 UTC');
  await p.clock.setFixedTime(new Date('2029-01-01T00:00:00Z'));
  await solar('inspect').tap();
  await solar('copy').tap();
  const link = await solar('link').inputValue();
  assert.equal(link, base.origin + base.pathname + '#solar=earth&utc=' + leap);
  await solar('earth-moon').tap();
  await p.waitForSelector('#lunar-panel');
  await p.waitForFunction(() => document.querySelector('#clock').textContent === '2028-02-29 23:59:57 UTC');
  await p.locator('#lunar-later').tap();
  await solar('open').tap();
  assert.equal(await instant(), '2028-03-01T23:59:57.000Z');
  await p.close();

  const q = await fresh(link);
  await q.waitForSelector('#solar-viewport[data-view="inspect"] canvas');
  assert.equal(await q.locator('#solar-time').getAttribute('datetime'), leap);
  assert.equal(await q.locator('#solar-selected').textContent(), zh ? '地球' : 'Earth');
  await q.locator('#solar-bodies [data-body="sun"]').tap();
  await q.locator('#solar-spectrum [data-sun-mode="304"]').tap();
  const archive = await q.locator('#solar-observation-date').textContent();
  assert.match(archive, /2024-05-10/);
  await q.locator('#solar-jump').tap();
  await q.locator('#solar-date').fill('1970-01-01');
  await q.locator('#solar-clock').fill('00:00');
  await q.locator('#solar-apply').tap();
  assert.equal(await q.locator('#solar-time').getAttribute('datetime'), '1970-01-01T00:00:00.000Z');
  assert.equal(await q.locator('#solar-observation-date').textContent(), archive);
  await q.locator('#solar-now').tap();
  assert.equal(await q.locator('#solar-time').getAttribute('datetime'), initial);
  await q.clock.setFixedTime(new Date('2026-12-14T09:02:07Z'));
  await q.waitForSelector('#solar-time[datetime="2026-12-14T09:02:07.000Z"]');
  await q.close();
  assert.deepEqual(errors, []);
  console.log('PASS', browser.version(), locale, timezoneId, width, 'UTC jump, Earth–Moon, link, archive and Now');
}

try {
  await run('en-US', 'America/Los_Angeles', 320);
  await run('zh-CN', 'Asia/Shanghai', 390);
} finally { await browser.close(); }
