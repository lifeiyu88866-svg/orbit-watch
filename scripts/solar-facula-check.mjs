/** Run on a local production server with BASE_URL and CHROME_PATH. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const path = '/textures/solar/facula.webp';

async function check(browser, mode, locale, mobile) {
  const noGL = mode === 'noGL', zh = locale === 'zh-CN';
  const size = mobile ? { width: 320, height: 568 } : { width: 1280, height: 900 };
  const p = await browser.newPage({ viewport: size, locale, isMobile: mobile, hasTouch: mobile });
  p.setDefaultTimeout(120_000);
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  let attempts = 0, release;
  const gate = new Promise(resolve => { release = resolve; });
  await p.context().route('**/*', async r => {
    const url = new URL(r.request().url());
    if (url.origin !== base.origin) return r.abort();
    if (mode === 'failed' && url.pathname === '/textures/solar/ceres.webp') return r.abort();
    if (url.pathname === path && ++attempts === 1) { await gate; return r.abort(); }
    return r.continue();
  });
  await p.clock.setFixedTime(new Date('2026-12-14T09:02:00Z'));
  const at = id => p.locator('#solar-' + id);
  const go = el => mobile ? el.tap() : el.press('Enter');
  const chip = id => p.locator('.solar-chip[data-body=' + id + ']');
  const stage = at('observation'), toggle = at('facula'), back = at('occator');
  const image = stage.locator('img');
  async function decoded(width) {
    assert.deepEqual(await image.evaluate(async im => {
      await im.decode();
      return [im.naturalWidth, im.naturalHeight];
    }), [width, width]);
  }
  await p.goto(base.href);
  await p.waitForFunction(() => navigator.serviceWorker.controller);
  await chip('ceres').waitFor({ state: 'attached' });
  await go(at('open'));
  await go(chip('ceres'));
  if (noGL) assert.match(await at('caption').innerText(), /WebGL/);
  else {
    await go(at('inspect'));
    if (mode === 'failed') await at('retry').waitFor();
    else await at('landmarks').locator('button').first().waitFor();
  }
  assert(await toggle.isHidden());
  await go(back);
  await decoded(2048);
  const pose = () => at('observation-image').evaluate(e => {
    const { a, f } = new DOMMatrix(e.style.transform);
    return [a, f];
  });
  const overview = await pose();
  assert.equal(attempts, 0);
  assert.match(await toggle.innerText(), zh ? /亮斑/ : /deposit/);
  assert((await toggle.boundingBox()).height >= 44);
  await go(toggle);
  assert.equal(await stage.getAttribute('data-state'), 'loading');
  release();
  await p.locator('#solar-observation[data-state=error]').waitFor();
  assert.match(await stage.innerText(), zh ? /概览/ : /overview/);
  await go(toggle);
  await decoded(2048);
  await go(toggle);
  await decoded(900);
  assert.equal(attempts, 2);
  // SHA-256 of the unscaled PIA21924 TIFF window converted to RGBA, row-major.
  assert.equal(await image.evaluate(async im => {
    const ctx = new OffscreenCanvas(900, 900).getContext('2d');
    ctx.drawImage(im, 0, 0);
    const hash = await crypto.subtle.digest('SHA-256', ctx.getImageData(0, 0, 900, 900).data);
    return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
  }), 'eab03ebce1af390c8c0a067b3f1f98695447ec6f081a692cd799edc96f6d663b');
  assert.match(await at('observation-details').innerText(), /PIA21924.*900×900.*IDA\/PSI/s);
  assert.match(await at('caption').innerText(), /34.*385/);
  assert(await at('dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
  assert.deepEqual(await pose(), [1, 0]);
  if (mobile) {
    await go(at('zoom-in'));
    await stage.evaluate(e => e.scrollIntoView({ block: 'center' }));
    const b = await stage.boundingBox(), cdp = await p.context().newCDPSession(p);
    for (const [type, d] of [['touchStart', 0], ['touchMove', 20], ['touchMove', 40], ['touchEnd', 40]]) {
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? []
        : [{ x: b.x + 100, y: b.y + 100 + d }] });
    }
  } else {
    assert(await stage.evaluate(e => e === document.activeElement));
    await p.keyboard.press('+');
    await p.keyboard.press('ArrowDown');
  }
  assert((await pose())[1] > 0);
  for (const viewport of [mobile ? { width: 568, height: 320 } : { width: 940, height: 640 }, size]) {
    await p.setViewportSize(viewport);
    await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    assert.equal((await pose())[0], 1.25);
    await decoded(900);
  }
  await go(toggle);
  await decoded(2048);
  assert.deepEqual(await pose(), overview);
  await p.waitForFunction(async url => !!await caches.match(url), path);
  await p.context().setOffline(true);
  await go(toggle);
  await decoded(900);
  await go(back);
  assert(await stage.isHidden() && await toggle.isHidden());
  if (mode === 'failed') assert(await at('retry').isVisible());
  if (mode === 'model') assert(await at('png').isEnabled());
  await go(chip('venus'));
  assert(await back.isHidden() && await toggle.isHidden());
  assert.deepEqual(errors, []);
  console.log('PASS', browser.version(), locale, mobile ? 'touch' : 'keyboard', mode);
  await p.close();
}

for (const noGL of [true, false]) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage', ...(noGL ? ['--disable-webgl']
      : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])] });
  try {
    for (const locale of ['en-US', 'zh-CN']) for (const mobile of [false, true]) {
      await check(browser, noGL ? 'noGL' : 'model', locale, mobile);
    }
    if (!noGL) await check(browser, 'failed', 'zh-CN', true);
  } finally { await browser.close(); }
}
