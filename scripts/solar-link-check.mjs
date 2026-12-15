/** Run against the production server with BASE_URL and CHROME_PATH as in solar-atlas-check. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const root = base.origin + base.pathname;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors = [];
async function open(url, locale, width, blocked = false) {
  const p = await browser.newPage({
    viewport: { width, height: 740 }, locale, isMobile: true, hasTouch: true, serviceWorkers: 'block',
  });
  p.on('pageerror', e => errors.push(String(e)));
  await p.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  await p.addInitScript(deny => {
    window.writes = [];
    Object.defineProperty(navigator, 'clipboard', { value: { async writeText(value) {
      window.writes.push(value);
      if (deny) throw new DOMException('Blocked', 'NotAllowedError');
    } } });
  }, blocked);
  await p.clock.setFixedTime(new Date('2026-12-14T09:02:00Z'));
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => document.querySelector('#solar-bodies button'));
  assert.deepEqual(await p.evaluate(() => window.writes), []);
  return p;
}

try {
  const start = Date.parse('2026-12-13T23:59:57.123Z');
  const legacy = `#sat=25994&t=${start}`;
  const p = await open(root + '?example=omit' + legacy, 'en-US', 320);
  await p.waitForFunction(() => document.querySelector('#sat-name').textContent.includes('TERRA'));
  assert.equal(await p.locator('#solar-dialog').isVisible(), false);
  await p.locator('#share').tap();
  assert.deepEqual(await p.evaluate(() => window.writes), [root + legacy]);
  await p.locator('#solar-open').tap();
  assert(await p.locator('#solar-copy').isHidden());
  await p.locator('#solar-bodies [data-body="mars"]').tap();
  await p.locator('#solar-inspect').tap();
  await p.locator('#solar-day-forward').tap();
  assert.deepEqual(await p.evaluate(() => window.writes), [root + legacy]);
  const before = await p.evaluate(() => [location.href, history.length]);
  await p.getByRole('button', { name: 'Copy view link' }).tap();
  const utc = '2026-12-14T23:59:57.123Z';
  const [, link] = await p.evaluate(() => window.writes);
  assert.equal(link, root + '#solar=mars&utc=' + utc);
  assert.equal(await p.locator('#solar-copy-status').textContent(), 'View link copied');
  assert.deepEqual(await p.evaluate(() => [location.href, history.length]), before);
  await p.close();

  const q = await open(link, 'zh-CN', 390, true);
  await q.waitForFunction(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
  assert.equal(await q.locator('#solar-selected').textContent(), '火星');
  assert.equal(await q.locator('#solar-viewport').getAttribute('data-view'), 'inspect');
  assert(await q.locator('#solar-viewport canvas').isVisible());
  await q.clock.setFixedTime(new Date('2027-01-01T00:00:00Z'));
  await q.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await q.getByRole('button', { name: '复制视图链接' }).tap();
  assert.deepEqual(await q.evaluate(() => window.writes), [link]);
  assert.equal(await q.locator('#solar-time').getAttribute('datetime'), utc);
  assert.equal(q.url(), link);
  assert.match(await q.locator('#solar-copy-status').textContent(), /手动复制/);
  assert(await q.locator('#solar-link').isVisible());
  assert.equal(await q.locator('#solar-link').inputValue(), link);
  assert(await q.locator('#solar-link').evaluate(el => el.readOnly && el.selectionEnd - el.selectionStart === el.value.length));
  assert(await q.locator('#solar-dialog').evaluate(el => el.scrollWidth <= el.clientWidth + 2));
  await q.locator('#solar-day-back').tap();
  assert(await q.locator('#solar-link').isHidden());
  await q.locator('#solar-bodies [data-body="sun"]').tap();
  await q.locator('#solar-spectrum [data-sun-mode="304"]').tap();
  assert(await q.locator('#solar-copy').isHidden());
  await q.goto(link.replace('mars', 'sun'));
  await q.waitForSelector('#solar-viewport[data-sun-view="model"] canvas');
  assert.equal(await q.locator('#solar-selected').textContent(), '太阳');
  assert.equal(await q.locator('#solar-time').getAttribute('datetime'), utc);
  await q.goto(root + legacy);
  await q.waitForSelector('#solar-dialog', { state: 'hidden' });
  await q.waitForFunction(() => document.querySelector('#sat-name').textContent.includes('TERRA'));
  assert.deepEqual(await q.evaluate(() => window.writes), [link]);
  await q.close();

  for (const invalid of [link.replace('mars', 'unknown') + '&t=123', link.replace('12-14', '02-30')]) {
    const bad = await open(invalid, 'en-US', 360);
    await bad.waitForSelector('#clock-mode.live', { state: 'attached' });
    assert(await bad.locator('#solar-dialog').isHidden());
    await bad.close();
  }
  assert.deepEqual(errors, []);
  console.log('PASS', browser.version(), 'legacy satellite, independent paused close-up, clipboard denial and invalid link');
} finally { await browser.close(); }
