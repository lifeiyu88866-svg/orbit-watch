/** Local production server with service worker, BASE_URL and CHROME_PATH as in solar-atlas-check. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const base = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const vesta = process.argv.includes('--octavia');
const body = vesta ? 'vesta' : 'ceres';
const detail = vesta ? 'octavia' : 'occator';

async function check(locale, mobile) {
  const zh = locale === 'zh-CN';
  const p = await browser.newPage({ locale, isMobile: mobile, hasTouch: mobile,
    viewport: mobile ? { width: 320, height: 568 } : { width: 1280, height: 900 } });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  const path = `/textures/solar/${detail}.webp`;
  let requests = 0, release;
  const gate = new Promise(resolve => { release = resolve; });
  await p.context().route('**/*', async r => {
    const url = new URL(r.request().url());
    if (url.origin !== base.origin) return r.abort();
    if (url.pathname === path && ++requests === 1) { await gate; return r.abort(); }
    return r.continue();
  });
  await p.clock.setFixedTime(new Date('2026-12-14T09:02:00Z'));
  await p.addInitScript(() => { window.requestAnimationFrame = () => 0; });
  const at = id => p.locator('#solar-' + id);
  const go = el => mobile ? el.tap() : el.press('Enter');
  const chip = name => p.locator('.solar-chip[data-body=' + name + ']');
  const stage = at('observation'), toggle = at(detail);
  const ready = () => stage.locator('img').evaluate(im => im.decode());
  const scale = () => at('observation-image').evaluate(e => new DOMMatrix(e.style.transform).a);
  async function enter() {
    await at('bodies').locator('button').first().waitFor({ state: 'attached' });
    await go(at('open'));
    await go(chip(body));
    assert(await toggle.isHidden());
    await go(at('inspect'));
    await at('landmarks').locator('button').first().waitFor();
    assert(await toggle.isVisible() && (await toggle.boundingBox()).height >= 44);
  }
  async function png() {
    const [file] = await Promise.all([p.waitForEvent('download'), go(at('png'))]);
    assert.equal(file.suggestedFilename(), `orbit-watch-${body}-2026-12-14T09-02-00.000Z.png`);
    return readFile(await file.path());
  }
  await p.goto(base.href);
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, { polling: 50 });
  await enter();
  await go(at('landmarks').locator('button').first());
  const before = await png();
  assert.equal(requests, 0);
  await go(toggle);
  assert(await at('png').isHidden() && await at('observation-status').isVisible());
  assert.equal(await stage.getAttribute('data-state'), 'loading');
  release();
  await p.locator('#solar-observation[data-state=error]').waitFor();
  assert.match(await stage.innerText(), /三维|3D/);
  await go(toggle);
  await go(toggle);
  await ready();
  assert.equal(requests, 2);
  assert.equal(await toggle.innerText(), zh ? '返回三维模型' : 'Back to 3D');
  assert(await at('export').isHidden() && await at('landmarks').isHidden() && await at('spectrum').isHidden());
  assert.match(await at('caption').innerText(), vesta ? /63.*19/ : /34.*385/);
  assert.match(await at('observation-details').innerText(), vesta
    ? /PIA15866.*2011-12-29.*19.*920×920.*NASA\/JPL-Caltech\/UCLA\/MPS\/DLR\/IDA$/s
    : /PIA21924.*2048×2048.*NASA\/JPL/s);
  if (vesta) assert.equal(await at('observation-credit').getAttribute('href'),
    'https://science.nasa.gov/photojournal/hamo-and-lamo-images-of-octavia-crater/');
  assert(await at('dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
  // Asymmetric samples in each published orientation.
  const sample = await stage.locator('img').evaluate(im => {
    const c = new OffscreenCanvas(im.naturalWidth, im.naturalHeight).getContext('2d');
    c.drawImage(im, 0, 0);
    const mean = (x, y) => c.getImageData(x, y, 12, 12).data.filter((_, i) => i % 4 === 0)
      .reduce((a, b) => a + b) / 144;
    if (im.naturalWidth === 920) return [im.naturalWidth, im.naturalHeight, mean(50, 320), mean(790, 210)];
    return [im.naturalWidth, im.naturalHeight, mean(814, 934), mean(814, 1094)];
  });
  assert.deepEqual(sample.slice(0, 2), vesta ? [920, 920] : [2048, 2048]);
  assert(sample[2] > (vesta ? 185 : 240) && sample[3] < 40);
  const start = await scale();
  if (vesta) assert.equal(start, 1);
  if (mobile) await go(at('zoom-in'));
  else {
    assert(await stage.evaluate(e => e === document.activeElement));
    await p.keyboard.press('+');
    if (vesta) await p.keyboard.press('+'); // Wider than the landscape viewport.
    await p.keyboard.press('ArrowLeft');
    assert(await at('observation-image').evaluate(e => new DOMMatrix(e.style.transform).e < 0));
  }
  assert(await scale() > start);
  await go(at('reset-view'));
  assert.equal(await scale(), 1);
  if (mobile) {
    await go(at('zoom-in'));
    await stage.evaluate(e => e.scrollIntoView({ block: 'center' }));
    const b = await stage.boundingBox(), cdp = await p.context().newCDPSession(p);
    for (const [type, dx] of [['touchStart', 0], ['touchMove', 20], ['touchMove', 60], ['touchEnd', 60]]) {
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? []
        : [{ x: b.x + 90 + dx, y: b.y + 120 }] });
    }
    assert(await at('observation-image').evaluate(e => new DOMMatrix(e.style.transform).e > 0));
  }
  await go(toggle);
  assert(await stage.isHidden(), 'Back to 3D activates even immediately after a pan');
  assert(before.equals(await png()));
  if (vesta) {
    await go(toggle);
    await ready();
    await go(at('orbit'));
    assert(await stage.isHidden() && await toggle.isHidden() && await chip('ceres').isVisible());
    await go(chip('ceres'));
    await go(at('inspect'));
    await at('occator').waitFor();
    assert(await toggle.isHidden() && await stage.isHidden());
    await go(at('occator'));
    await ready();
    assert.match(await at('observation-details').innerText(), /PIA21924.*IDA\/PSI/s);
  }
  await go(chip('mars'));
  assert(await toggle.isHidden() && await stage.isHidden());
  await p.waitForFunction(async url => !!await caches.match(url), path, { polling: 50 });
  await p.context().setOffline(true);
  assert((await p.reload()).fromServiceWorker());
  await enter();
  assert(await stage.isHidden());
  await go(toggle);
  await ready();
  await go(at('close'));
  await go(at('open'));
  await toggle.waitFor();
  assert(await stage.isHidden() && await at('png').isVisible());
  assert.deepEqual(errors, []);
  console.log('PASS', detail, browser.version(), locale, mobile ? 'touch' : 'keyboard', sample);
  await p.close();
}

try {
  for (const locale of ['en-US', 'zh-CN']) {
    await check(locale, false);
    await check(locale, true);
  }
} finally { await browser.close(); }
