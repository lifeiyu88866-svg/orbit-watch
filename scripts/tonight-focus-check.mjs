/** Production build, bundled catalog. Use BASE_URL and CHROME_PATH as in tonight-check. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function check(width) {
  const mobile = width < 600;
  const p = await browser.newPage({ viewport: { width, height: mobile ? (width === 320 ? 740 : 844) : 900 },
    locale: mobile ? 'zh-CN' : 'en-US', hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block' });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const url = new URL(r.request().url());
    return url.origin === base.origin && !url.pathname.startsWith('/api/') ? r.continue() : r.abort();
  });
  await p.clock.setFixedTime(new Date('2026-12-13T09:00:00Z'));
  // Pause expensive globe frames only. Leave native dialog events and input alone.
  await p.addInitScript(() => { let id = 0; window.requestAnimationFrame = () => ++id; });
  await p.goto(base.href, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => document.querySelector('#list-rows .row'), null, { polling: 80 });
  const key = k => p.keyboard.press(k);
  const active = () => p.evaluate(() => document.activeElement.id);
  const arm = async () => {
    assert.equal(await active(), 'tonight-close');
    await p.evaluate(() => {
      window.path = [];
      window.atClose = null;
      document.querySelector('#tonight-dialog').addEventListener('close', () => {
        window.atClose = document.activeElement.id;
      }, { once: true, capture: true });
    });
  };
  await p.evaluate(() => document.addEventListener('focusin', e => window.path?.push(e.target.id)));
  const settled = async id => {
    await p.waitForFunction(() => window.atClose !== null, null, { polling: 20 });
    const trace = await p.evaluate(() => ({ path: window.path, atClose: window.atClose, end: document.activeElement.id }));
    assert.equal(trace.end, id, JSON.stringify(trace));
    return trace;
  };
  let late = 0;
  for (const [id, prev, next] of [
    ['tonight-open', 'add-group', 'observe-shortcut'],
    ['tonight-current', 'history-play', 'city-input'],
  ]) {
    const enter = async () => {
      await p.locator('#' + next).press('Shift+Tab');
      assert.equal(await active(), id);
      await key('Enter');
      await arm();
    };
    for (const close of ['Escape', 'Enter']) {
      for (const [move, target] of [['', id], ['Tab', next], ['Shift+Tab', prev]]) {
        await enter();
        await key(close);
        if (move) await key(move); // Deliberately no wait for close before navigation.
        const trace = await settled(target);
        assert.deepEqual(trace.path, move ? [id, target] : [id]);
        if (move && trace.atClose === target) late++;
      }
    }
    if (mobile) {
      await p.locator('#' + id).tap();
      await arm();
      await p.locator('#tonight-close').tap();
      await settled(id);
    }
  }
  await p.locator('#tonight-current').press('Enter');
  await arm();
  await p.locator('#module-passes').evaluate(e => e.hidden = true);
  await key('Escape');
  await settled('tonight-open');
  await p.locator('#module-passes').evaluate(e => e.hidden = false);

  const rotate = p.locator('#auto-rotate');
  const saved = await rotate.isChecked();
  await p.locator('#tonight-current').press('Enter');
  await arm();
  await key('o');
  assert.equal(await rotate.isChecked(), saved);
  await p.locator('#tonight-current').evaluate(e => e.remove());
  await key('Escape');
  await settled('tonight-open');
  await key('o');
  assert.notEqual(await rotate.isChecked(), saved);
  await key('o');
  await key('Enter');
  await arm();
  await p.locator('#tonight-open').evaluate(e => e.disabled = true);
  await key('Enter');
  await settled('observe-shortcut');
  assert.deepEqual(errors, []);
  console.log(width, 'close delivered after Tab:', late, '/ 8');
  await p.close();
  return late;
}

try {
  let late = 0;
  for (const width of [1280, 320, 390]) late += await check(width);
  assert(late > 0, 'No close event arrived after Tab. Race not exercised.');
  console.log('PASS Tonight focus', browser.version());
} finally { await browser.close(); }
