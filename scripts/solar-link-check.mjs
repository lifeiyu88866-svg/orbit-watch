/** Run against the production server with BASE_URL and CHROME_PATH as in solar-atlas-check. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const web = new URL('https://atlas.test/index.html');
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
  // Serve the reserved web origin entirely from the same local production build.
  await p.route('**/*', async r => {
    const target = new URL(r.request().url());
    if (target.origin !== new URL(url).origin || target.pathname.startsWith('/api/')) return r.abort();
    if (target.origin === base.origin) return r.continue();
    const response = await r.fetch({ url: base.origin + target.pathname + target.search });
    await r.fulfill({ response });
  });
  await p.addInitScript(deny => {
    window.writes = [];
    Object.defineProperty(navigator, 'clipboard', { value: { async writeText(value) {
      window.writes.push(value);
      if (deny) throw new DOMException('Blocked', 'NotAllowedError');
    } } });
  }, blocked);
  await p.clock.setFixedTime(new Date('2026-12-14T09:02:00Z'));
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  if (new URL(url).hash.startsWith('#solar=')) {
    await p.waitForFunction(() => document.querySelector('#solar-bodies button'));
  } else {
    await p.waitForSelector('#solar-open', { state: 'visible' });
  }
  assert.deepEqual(await p.evaluate(() => window.writes), []);
  return p;
}

async function checkStrip(locale) {
  const p = await open(base.href + '#solar=neptune&utc=2062-01-02T00:00:00.000Z', locale, 320);
  const strip = p.locator('#solar-bodies');
  const bounds = () => strip.evaluate(nav => {
    const chip = nav.querySelector('[aria-pressed=true]');
    const r = chip.getBoundingClientRect(), view = nav.getBoundingClientRect();
    return { id: chip.dataset.body, left: r.left - view.left, right: view.right - r.right,
      x: nav.scrollLeft, y: document.querySelector('#solar-dialog').scrollTop, page: scrollY };
  });
  await p.waitForSelector('#solar-viewport[data-texture=ready]');
  const linked = await bounds();
  assert.equal(linked.id, 'neptune');
  assert(linked.left >= 0 && linked.right >= 0 && linked.right < 1, JSON.stringify(linked));
  await p.locator('#solar-orbit').tap();
  await p.locator('#solar-viewport').evaluate(el => el.scrollIntoView({ block: 'center' }));
  async function pick(id) {
    const label = await p.locator('#solar-labels [data-body=' + id + ']').boundingBox();
    const before = await bounds();
    await p.touchscreen.tap(label.x + label.width / 2, label.y - 9);
    const after = await bounds();
    assert.equal(after.id, id);
    assert.deepEqual([after.y, after.page], [before.y, before.page]);
    assert(!await strip.evaluate(nav => nav.contains(document.activeElement)));
    return after;
  }
  const sun = await pick('sun');
  assert(sun.left >= 0 && sun.left < 1);
  const neptune = await pick('neptune');
  assert(neptune.right >= 0 && neptune.right < 1);
  // Leave the selected chip offscreen deliberately. Repainting must respect that.
  await strip.evaluate(nav => { nav.scrollLeft = 0; });
  assert.equal((await pick('neptune')).x, 0);
  await p.locator('#solar-query').fill('Sun');
  await pick('sun');
  await pick('neptune');
  assert.equal(await p.locator('#solar-query').inputValue(), 'Sun');
  assert(await strip.locator('[data-body=neptune]').isHidden());
  await p.close();
  console.log('PASS 320px body strip', locale, linked, sun, neptune);
}

async function check(root, local) {
  const start = Date.parse('2026-12-13T23:59:57.123Z');
  const legacy = `#sat=25994&t=${start}`;
  const p = await open(root + '?example=omit' + legacy, 'en-US', 320);
  await p.waitForFunction(() => document.querySelector('#sat-name').textContent.includes('TERRA'));
  assert.equal(await p.locator('#solar-dialog').isVisible(), false);
  await p.locator('#share').tap();
  assert.deepEqual(await p.evaluate(() => window.writes), [root + legacy]);
  await p.locator('#solar-open').tap();
  await p.waitForFunction(() => document.querySelector('#solar-bodies button'));
  assert(await p.locator('#solar-copy').isHidden());
  assert(await p.locator('#solar-png').isHidden());
  await p.locator('#solar-bodies [data-body="mars"]').tap();
  await p.locator('#solar-inspect').tap();
  await p.locator('#solar-day-forward').tap();
  assert.deepEqual(await p.evaluate(() => window.writes), [root + legacy]);
  const before = await p.evaluate(() => [location.href, history.length]);
  const name = local ? 'Copy link (this device only)' : 'Copy view link';
  await p.getByRole('button', { name, exact: true }).tap();
  const utc = '2026-12-14T23:59:57.123Z';
  const [, link] = await p.evaluate(() => window.writes);
  assert.equal(link, root + '#solar=mars&utc=' + utc);
  assert.equal(await p.locator('#solar-copy-status').textContent(), local
    ? 'Link copied. It works only on this device while Orbit Watch is running.' : 'View link copied');
  assert(await p.locator('#solar-dialog').evaluate(el => el.scrollWidth <= el.clientWidth + 2));
  assert.deepEqual(await p.evaluate(() => [location.href, history.length]), before);
  await p.close();

  const q = await open(link, 'zh-CN', 390, true);
  await q.waitForFunction(() => document.querySelector('#solar-viewport').dataset.texture === 'ready');
  assert.equal(await q.locator('#solar-selected').textContent(), '火星');
  assert.equal(await q.locator('#solar-viewport').getAttribute('data-view'), 'inspect');
  assert(await q.locator('#solar-viewport canvas').isVisible());
  await q.clock.setFixedTime(new Date('2027-01-01T00:00:00Z'));
  await q.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await q.getByRole('button', { name: local ? '复制链接（仅限本机）' : '复制视图链接', exact: true }).tap();
  assert.deepEqual(await q.evaluate(() => window.writes), [link]);
  assert.equal(await q.locator('#solar-time').getAttribute('datetime'), utc);
  assert.equal(q.url(), link);
  assert.equal(await q.locator('#solar-copy-status').textContent(), local
    ? '请手动复制下方链接，仅限在本机运行 Orbit Watch 时打开。' : '请手动复制下方链接。');
  assert(await q.locator('#solar-link').isVisible());
  assert.equal(await q.locator('#solar-link').inputValue(), link);
  assert(await q.locator('#solar-link').evaluate(el => el.readOnly && el.selectionEnd - el.selectionStart === el.value.length));
  assert(await q.locator('#solar-dialog').evaluate(el => el.scrollWidth <= el.clientWidth + 2));
  await q.locator('#solar-day-back').tap();
  assert(await q.locator('#solar-link').isHidden());
  await q.locator('#solar-bodies [data-body="sun"]').tap();
  await q.locator('#solar-spectrum [data-sun-mode="304"]').tap();
  assert(await q.locator('#solar-copy').isHidden());
  assert(await q.locator('#solar-png').isHidden());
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
  console.log('PASS', browser.version(), root, 'legacy satellite, independent paused close-up, clipboard denial and invalid link');
}

try {
  for (const locale of ['en-US', 'zh-CN']) await checkStrip(locale);
  await check(base.origin + base.pathname, true);
  await check(web.href, false);
} finally { await browser.close(); }
