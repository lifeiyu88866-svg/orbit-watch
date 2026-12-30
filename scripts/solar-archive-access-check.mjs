/** Production build, local server. Use native frames with WebGL disabled or a failing 3D map. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const base = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const images = [
  ['venus', 'ushas', 'PIA00213'], ['ceres', 'occator', 'PIA21924'], ['vesta', 'octavia', 'PIA15866'],
  ['mercury', 'hollows', 'PIA18117'], ['mars', 'hirise', 'PIA21758'],
];

async function live(page, at, go, mobile) {
  const button = at('occator'), stage = at('observation'), viewport = at('viewport');
  const canvas = viewport.locator('canvas');
  const details = mobile ? '返回详情' : 'Back to details';
  const model = mobile ? '返回三维模型' : 'Back to 3D';
  const change = async lost => {
    await canvas.evaluate((c, lose) => {
      const gl = c.getContext('webgl2');
      if (lose) window.loss = gl.getExtension('WEBGL_lose_context');
      window.lossState = null;
      c.addEventListener(lose ? 'webglcontextlost' : 'webglcontextrestored',
        () => { window.lossState = gl.isContextLost(); }, { once: true });
      if (lose) window.loss.loseContext();
      else window.loss.restoreContext();
    }, lost);
    await page.waitForFunction(state => window.lossState === state, lost);
  };
  const png = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), go(at('png'))]);
    assert.equal(file.suggestedFilename(), 'orbit-watch-ceres-2026-12-14T09-02-00.000Z.png');
    return readFile(await file.path());
  };
  const open = async () => {
    await go(button);
    await stage.locator('img').evaluate(img => img.decode());
    assert.match(await at('observation-details').innerText(), /PIA21924/);
    assert(await at('dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
    assert(await at('export').isHidden() && !await at('context').textContent());
  };
  const pose = () => at('observation-image').evaluate(e => e.style.transform);
  const recover = async () => {
    assert.equal(await button.innerText(), details);
    const photo = await stage.locator('img').elementHandle();
    const start = await pose();
    if (mobile) await go(at('zoom-in'));
    else await page.keyboard.press('+');
    const zoomed = await pose();
    assert.notEqual(zoomed, start);
    await change(false);
    assert(await stage.isVisible() && await photo.evaluate(e => e.isConnected));
    assert.equal(await pose(), zoomed);
    assert.equal(await button.innerText(), model);
    await go(button);
    assert(await stage.isHidden() && !await at('context').textContent());
  };
  await go(page.locator('.solar-chip[data-body=ceres]'));
  assert(await button.isHidden());
  await change(true);
  assert(await at('context').textContent());
  assert(await button.isVisible(), 'Occator must be accessible during live loss in orbit');
  await open();
  await recover();
  assert.equal(await at('orbit').getAttribute('aria-pressed'), 'true');
  assert(await button.isHidden() && await canvas.isVisible());
  if (!mobile) assert(await at('orbit').evaluate(e => document.activeElement === e));

  await go(at('inspect'));
  await go(at('landmarks').locator('button').first());
  await go(at('zoom-in'));
  const before = await png();
  await open();
  assert.equal(await button.innerText(), model);
  await change(true);
  assert.equal(await button.innerText(), details);
  await go(button);
  assert(await at('context').textContent() && await at('png').isDisabled());
  await open();
  await recover();
  assert(await at('png').isEnabled() && before.equals(await png()));
}

async function check(browser, noGL, locale, mobile, interrupt = false) {
  const zh = locale === 'zh-CN';
  const page = await browser.newPage({ locale, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
    viewport: mobile ? { width: 320, height: 568 } : { width: 1280, height: 900 } });
  page.setDefaultTimeout(120_000);
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  let release, maps = 0;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base.origin) return route.abort();
    if (url.pathname.startsWith('/textures/solar/')) requests.push(url.pathname.split('/').pop());
    if (noGL && url.pathname === '/textures/solar/ushas.webp' && requests.length === 1) return route.abort();
    if (!interrupt && url.pathname === '/textures/solar/venus.webp' && ++maps === 1) {
      await pending;
      return route.abort();
    }
    return route.continue();
  });
  const at = id => page.locator('#solar-' + id);
  const go = el => mobile ? el.tap() : el.press('Enter');
  const chip = id => page.locator('.solar-chip[data-body=' + id + ']');
  const stage = at('observation'), viewport = at('viewport');
  const state = s => page.locator('#solar-viewport[data-texture=' + s + ']').waitFor();
  await page.clock.setFixedTime(new Date('2026-12-14T09:02:00Z'));
  await page.goto(base.href, { waitUntil: 'domcontentloaded' });
  await chip('venus').waitFor({ state: 'attached' });
  await go(at('open'));
  if (interrupt) {
    await live(page, at, go, mobile);
    assert.deepEqual(errors, []);
    assert.match(await at('time').innerText(), /2026-12-14 09:02:00 UTC/);
    await page.close();
    console.log('PASS', browser.version(), locale, 'live WebGL loss and recovery');
    return;
  }
  if (noGL) assert.match(await at('caption').innerText(), /WebGL/);
  for (const [body, id, pia] of noGL ? images : images.slice(0, 1)) {
    await go(chip(body));
    if (!noGL) {
      await go(at('inspect'));
      await state('loading');
    }
    const button = at(id);
    assert(await button.isVisible(), body + ' 2D entry independent of WebGL and texture readiness');
    assert.match(await button.innerText(), zh ? /二维/ : /2D/);
    assert((await button.boundingBox()).height >= 44 && !requests.includes(id + '.webp'));
    if (noGL) assert(await viewport.isHidden());
    await go(button);
    if (noGL && id === 'ushas') {
      await page.locator('#solar-observation[data-state=error]').waitFor();
      assert.match(await stage.innerText(), zh ? /返回详情/ : /Return to details/);
      await go(button);
      await go(button);
    }
    await stage.locator('img').evaluate(img => img.decode());
    if (!noGL) {
      release();
      await state('fallback');
      assert(await stage.isVisible() && await at('retry').isHidden());
    }
    assert.match(await at('observation-details').innerText(), new RegExp(pia));
    assert(await at('observation-credit').isVisible() && await at('export').isHidden());
    assert.equal(await button.innerText(), noGL ? (zh ? '返回详情' : 'Back to details')
      : (zh ? '返回三维模型' : 'Back to 3D'));
    assert(await at('dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
    const scale = () => at('observation-image').evaluate(e => new DOMMatrix(e.style.transform).a);
    const start = await scale();
    if (mobile) await go(at('zoom-in'));
    else {
      assert(await stage.evaluate(e => e === document.activeElement));
      await page.keyboard.press('+');
    }
    assert(await scale() > start);
    await go(button);
    assert(await stage.isHidden());
    if (!mobile) assert(await button.evaluate(e => e === document.activeElement));
    if (!noGL) {
      assert(await at('retry').isVisible());
      await go(button);
      await stage.locator('img').evaluate(img => img.decode());
      await go(button);
      await go(at('retry'));
      await state('ready');
      assert(await at('png').isEnabled() && maps === 2);
    }
  }
  if (noGL) assert.deepEqual(requests, ['ushas.webp', ...images.map(([, id]) => id + '.webp')]);
  const last = at(noGL ? 'hirise' : 'ushas');
  await go(last);
  await stage.locator('img').evaluate(img => img.decode());
  await go(at('close'));
  await go(at('open'));
  assert(await last.isVisible() && await stage.isHidden());
  assert.equal(await at('png').isVisible(), !noGL);
  if (noGL) {
    await go(chip('earth'));
    assert(await stage.isHidden() && await at('hirise').isHidden());
  }
  assert.match(await at('time').innerText(), /2026-12-14 09:02:00 UTC/);
  if (mobile) await go(at('close'));
  else await page.keyboard.press('Escape');
  await at('dialog').waitFor({ state: 'hidden' });
  assert.deepEqual(errors, []);
  console.log('PASS', browser.version(), locale, mobile ? 'touch' : 'keyboard', noGL ? 'no WebGL' : '3D failure');
  await page.close();
}

for (const noGL of [true, false]) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage', ...(noGL ? ['--disable-webgl']
      : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])] });
  try {
    for (const locale of ['en-US', 'zh-CN']) for (const mobile of [false, true]) await check(browser, noGL, locale, mobile);
    if (!noGL) for (const mobile of [false, true]) await check(browser, false, mobile ? 'zh-CN' : 'en-US', mobile, true);
  } finally { await browser.close(); }
}
