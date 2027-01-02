/** Production build. BEFORE=1 measures the baseline, SHOTS=prefix saves matching 1101px views. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:4173/');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const p = await browser.newPage({ viewport: { width: 1101, height: 900 }, locale: 'en-US',
    timezoneId: 'Asia/Singapore', serviceWorkers: 'block' });
  await p.route('**/*', r => {
    const u = new URL(r.request().url());
    return u.origin === base.origin && !u.pathname.startsWith('/api/') ? r.continue() : r.abort();
  });
  await p.clock.setFixedTime(new Date('2026-12-20T04:00:00Z'));
  // Render the same real WebGL frames for both captures, even with software GL.
  await p.addInitScript(() => {
    const queue = [];
    window.requestAnimationFrame = fn => queue.push(fn);
    let stamp = 0;
    window.step = () => {
      // Advance past the throttled localized panels while UTC stays fixed.
      stamp = Math.max(stamp, performance.now()) + 1100;
      queue.splice(0).forEach(fn => fn(stamp));
    };
  });
  await p.goto(base.href + '?cam=18,110,3.7#sat=25544', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => document.querySelector('#list-rows .row') &&
    /^BUNDLED.*UTC$/.test(document.querySelector('#status-pill').innerText), null, { polling: 75 });
  const model = p.waitForResponse(r => new URL(r.url()).pathname === '/models/iss-preview.glb' && r.ok());
  await p.evaluate(() => window.step());
  await (await model).finished();
  await p.evaluate(() => document.fonts.ready);
  const lang = p.locator('#lang-select');
  // Capture before any viewport resize can clear the WebGL drawing buffer.
  if (process.env.SHOTS) {
    for (const locale of ['ru', 'fr']) {
      await lang.selectOption(locale);
      await p.evaluate(() => window.step());
      assert.equal(await p.locator('#clock').innerText(), '2026-12-20 04:00:00 UTC');
      await p.screenshot({ path: process.env.SHOTS + '-' + locale + '.png' });
    }
  }
  const locales = await lang.locator('option').evaluateAll(list => list.map(o => o.value));
  for (const locale of locales) {
    await lang.selectOption(locale);
    await p.evaluate(() => window.step());
    for (const width of [1101, 1120, 1150, 1280, 1440, 1100, 390, 320]) {
      await p.setViewportSize({ width, height: 900 });
      const result = await p.locator('#timebar').evaluate(bar => {
        const b = bar.getBoundingClientRect();
        const bad = [...bar.children].filter(e => {
          const r = e.getBoundingClientRect();
          return !r.width || !r.height || r.left < b.left || r.right > b.right ||
            r.top < b.top || r.bottom > b.bottom || e.scrollWidth > e.clientWidth;
        }).map(e => e.id || e.className);
        return { bad, overflow: document.documentElement.scrollWidth - innerWidth };
      });
      if (result.overflow || result.bad.length || ['fr', 'ru'].includes(locale)) console.log(width, locale, result);
      if (!process.env.BEFORE) assert.deepEqual(result, { bad: [], overflow: 0 });
    }
  }
  if (!process.env.BEFORE) {
    await p.setViewportSize({ width: 1101, height: 900 });
    await lang.selectOption('ru');
    for (const visible of [false, true]) {
      await p.locator('#console-btn').press('Enter');
      await p.locator('#console-options label:has-text("Timeline") input').press('Space');
      await p.locator('#console-close').press('Enter');
      assert.equal(await p.locator('#timebar').isVisible(), visible);
      assert(await p.evaluate(() => document.documentElement.scrollHeight === innerHeight));
    }
    await p.locator('#play').focus();
    for (const id of ['speed', '-21600000', '-3600000', 'scrub', '3600000', '21600000',
      'now', 'share', 'snapshot', 'help-btn', 'auto-rotate']) {
      await p.keyboard.press('Tab');
      assert.equal(await p.evaluate(() => document.activeElement.id || document.activeElement.dataset.ms), id);
      if (id === '3600000' || id === 'now') {
        await p.keyboard.press('Enter');
        await p.evaluate(() => window.step());
        assert.equal(await p.locator('#clock').innerText(), '2026-12-20 ' + (id === 'now' ? '04' : '05') + ':00:00 UTC');
      }
    }
    console.log('PASS timebar', browser.version(), locales);
  }
} finally { await browser.close(); }
