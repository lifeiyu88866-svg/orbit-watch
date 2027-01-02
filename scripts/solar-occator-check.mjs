/** Local production server with service worker, BASE_URL and CHROME_PATH as in solar-atlas-check. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const base = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const vesta = process.argv.includes('--octavia');
const mars = process.argv.includes('--hirise');
const mercury = process.argv.includes('--hollows');
const venus = process.argv.includes('--ushas');
const body = venus ? 'venus' : mercury ? 'mercury' : mars ? 'mars' : vesta ? 'vesta' : 'ceres';
const detail = venus ? 'ushas' : mercury ? 'hollows' : mars ? 'hirise' : vesta ? 'octavia' : 'occator';

async function check(locale, mobile) {
  const zh = locale === 'zh-CN';
  const p = await browser.newPage({ locale, isMobile: mobile, hasTouch: mobile,
    viewport: mobile ? { width: 320, height: 568 } : { width: 1280, height: 900 } });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  const path = `/textures/solar/${detail}.webp`;
  const widePath = '/textures/solar/hirise-wide.webp';
  let requests = 0, overviews = 0, release;
  const gate = new Promise(resolve => { release = resolve; });
  await p.context().route('**/*', async r => {
    const url = new URL(r.request().url());
    if (url.origin !== base.origin) return r.abort();
    if (url.pathname === widePath) overviews++;
    if (url.pathname === path && ++requests === 1) { await gate; return r.abort(); }
    return r.continue();
  });
  await p.clock.setFixedTime(new Date('2026-12-14T09:02:00Z'));
  if (!venus) await p.addInitScript(() => { window.requestAnimationFrame = () => 0; });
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
    if (venus) await p.locator('#solar-viewport[data-texture=ready]').waitFor();
    else await at('landmarks').locator('button').first().waitFor();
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
  if (venus) {
    await go(at('reset-view'));
    await go(at('zoom-in'));
  } else await go(at('landmarks').locator('button').first());
  const before = await png();
  assert.equal(requests, 0);
  const wide = at('hirise-wide');
  assert(await wide.isHidden() && overviews === 0);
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
  assert.match(await at('caption').innerText(), venus ? /(?:雷达.*可见光.*高度|radar.*visible light.*elevation).*120/
    : mercury ? /8.*7\.9/ : mars ? /24\.8.*25.*49\.6/ : vesta ? /63.*19/ : /34.*385/);
  assert.match(await at('observation-details').innerText(), venus
    ? /Magellan.*SAR.*PIA00213.*1996-02-01.*40 × 112.*(?:北朝上|North up).*NASA\/JPL$/s
    : mercury
    ? /MESSENGER.*MDIS NAC.*PIA18117.*2014-03-07.*2014-03-12.*1020×1024.*NASA\/Johns Hopkins University Applied Physics Laboratory\/Carnegie Institution of Washington$/s
    : mars
    ? /PIA21758.*2017-06-13.*1200×1200.*NASA\/JPL-Caltech\/Univ\. of Arizona$/s : vesta
    ? /PIA15866.*2011-12-29.*19.*920×920.*NASA\/JPL-Caltech\/UCLA\/MPS\/DLR\/IDA$/s
    : /PIA21924.*2048×2048.*NASA\/JPL/s);
  if (vesta) assert.equal(await at('observation-credit').getAttribute('href'),
    'https://science.nasa.gov/photojournal/hamo-and-lamo-images-of-octavia-crater/');
  assert(await at('dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
  // Asymmetric samples in each published orientation.
  const pixels = () => stage.locator('img').evaluate(im => {
    const c = new OffscreenCanvas(im.naturalWidth, im.naturalHeight).getContext('2d');
    c.drawImage(im, 0, 0);
    const mean = (x, y) => c.getImageData(x, y, 12, 12).data.filter((_, i) => i % 4 === 0)
      .reduce((a, b) => a + b) / 144;
    if (im.naturalWidth === 1500) return [1500, im.naturalHeight, mean(695, 720), mean(758, 722),
      mean(350, 25), mean(350, 1400), mean(900, 50), mean(900, 1440)];
    if (im.naturalWidth === 1020) return [1020, im.naturalHeight, mean(212, 95), mean(615, 210)];
    if (im.naturalWidth === 1200) return [1200, im.naturalHeight, mean(850, 145), mean(80, 210)];
    if (im.naturalWidth === 704) return [704, im.naturalHeight, mean(600, 120), mean(496, 312)];
    if (im.naturalWidth === 920) return [im.naturalWidth, im.naturalHeight, mean(50, 320), mean(790, 210)];
    return [im.naturalWidth, im.naturalHeight, mean(814, 934), mean(814, 1094)];
  });
  const sample = await pixels();
  if (venus) {
    assert.deepEqual(sample.map(Math.round), [1500, 1500, 181, 69, 111, 0, 0, 78]);
    assert.match(await stage.getAttribute('aria-label'), zh ? /雷达/ : /radar/);
    assert.match(await at('description').innerText(), /Ushas Mons.*(?:可能|may be)/);
    assert.equal(await at('observation-credit').getAttribute('href'),
      'https://science.nasa.gov/photojournal/venus-ushas-mons/');
  } else {
    assert.deepEqual(sample.slice(0, 2), mercury ? [1020, 1024] : mars ? [1200, 1200] : vesta ? [920, 920] : [2048, 2048]);
    assert(sample[2] > (mars ? 110 : vesta ? 185 : 240) && sample[3] < 40);
  }
  if (mercury) {
    assert.match(await stage.getAttribute('aria-label'), zh ? /浅洼地/ : /hollows/);
    assert.match(await at('description').innerText(), /Sholem Aleichem/);
    assert.equal(await at('observation-credit').getAttribute('href'),
      'https://science.nasa.gov/photojournal/high-resolution-hollows/');
    assert(await at('terrain-field').isHidden() && await at('hirise').isHidden());
  }
  if (mars) {
    assert.equal(overviews, 0);
    assert.equal(await at('observation-credit').getAttribute('href'),
      'https://science.nasa.gov/photojournal/a-crater-on-a-crater-wall/');
    assert(await at('terrain-field').isHidden() && await at('mola').isHidden());
    assert.match(await stage.getAttribute('aria-label'), zh ? /坑缘/ : /rim/);
    assert((await wide.boundingBox()).height >= 44);
    await go(wide);
    await ready();
    assert.equal(overviews, 1);
    assert.match(await at('description').innerText(), zh ? /喷出物.*西/ : /ejecta.*west/);
    const area = await pixels();
    assert.deepEqual(area.slice(0, 2), [704, 704]);
    assert(area[2] > 150 && area[3] < 25);
    await go(wide);
    await ready();
    assert.deepEqual(await pixels(), sample);
  }
  const start = await scale();
  if (vesta || mars || mercury || venus) assert.equal(start, 1);
  if (venus) {
    // Measure the issued plate and actual strip, independently of the transform string.
    const bounds = () => stage.evaluate(e => {
      const b = e.getBoundingClientRect(), i = e.querySelector('img').getBoundingClientRect();
      return { left: i.left + i.width * 321 / 1500 - b.left, right: b.right - i.left - i.width * 927 / 1500,
        y: (i.top + i.height / 2 - b.top - b.height / 2) / i.height,
        size: i.height / b.height, skew: Math.abs(i.width - i.height) };
    });
    const fit = await bounds();
    assert(fit.left > 0 && Math.abs(fit.left - fit.right) < 1 && Math.abs(fit.y) < .001);
    assert(Math.abs(fit.size - 1) < .005 && fit.skew < .001);
    if (!mobile) assert(await stage.evaluate(e => e === document.activeElement));
    for (let i = 0; i < 7; i++) await (mobile ? go(at('zoom-in')) : p.keyboard.press('+'));
    assert.equal(await scale(), 4);
    if (mobile) {
      await stage.evaluate(e => e.scrollIntoView({ block: 'center' }));
      const b = await stage.boundingBox(), cdp = await p.context().newCDPSession(p);
      for (const [type, d] of [['touchStart', 0], ['touchMove', 25], ['touchMove', 120], ['touchEnd', 120]]) {
        await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? []
          : [{ x: b.x + 60 + d, y: b.y + 80 + d / 2 }] });
      }
    } else {
      await p.keyboard.press('ArrowRight');
      await p.keyboard.press('ArrowDown');
    }
    const edge = await bounds(), initial = p.viewportSize();
    console.log('PIA00213 fit / pan', fit, edge);
    assert(Math.abs(edge.left) < 1 && edge.right < -10 && edge.y > .01);
    for (const size of [mobile ? { width: 568, height: 320 } : { width: 1280, height: 620 }, initial]) {
      await p.setViewportSize(size);
      await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const b = await bounds();
      assert(Math.abs(b.size - 4) < .01 && b.skew < .001 && Math.abs(b.y - edge.y) < .001);
      if (size === initial) assert(Math.abs(b.left - edge.left) < 1);
      else assert(b.left > 0 && Math.abs(b.left - b.right) < 1);
    }
  } else if (mobile) await go(at('zoom-in'));
  else {
    assert(await stage.evaluate(e => e === document.activeElement));
    await p.keyboard.press('+');
    if (vesta || mars || mercury) await p.keyboard.press('+'); // Wider than the landscape viewport.
    await p.keyboard.press('ArrowLeft');
    assert(await at('observation-image').evaluate(e => new DOMMatrix(e.style.transform).e < 0));
    if (mercury) {
      // At this zoom one step reaches the left pan limit of the non-square photo.
      const error = await stage.evaluate(e => {
        const { a, e: dx } = new DOMMatrix(e.querySelector('#solar-observation-image').style.transform);
        return Math.abs(dx + (e.clientHeight * a * 1020 / 1024 - e.clientWidth) / 2);
      });
      assert(error < .01);
    }
  }
  assert(await scale() > start);
  if (venus && !mobile) await p.keyboard.press('Home');
  else await go(at('reset-view'));
  assert.equal(await scale(), 1);
  if (mobile && !venus) {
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
  if (mars) {
    await go(at('mola'));
    await at('mola-key').waitFor();
    const map = await png();
    assert(!before.equals(map));
    await go(toggle);
    await ready();
    assert(await at('mola-key').isHidden() && await at('mode-note').isVisible());
    await go(toggle);
    assert(await at('mola-key').isVisible() && map.equals(await png()));
    await go(toggle);
    await ready();
    await p.waitForFunction(async url => !!await caches.match(url), widePath, { polling: 50 });
  }
  if (mercury || venus) {
    await go(toggle);
    await ready();
  }
  await go(chip(mars ? 'venus' : 'mars'));
  if (mercury || venus) await at('hirise').waitFor();
  assert(await wide.isHidden());
  assert(await toggle.isHidden() && await stage.isHidden());
  await p.waitForFunction(async url => !!await caches.match(url), path, { polling: 50 });
  await p.context().setOffline(true);
  assert((await p.reload()).fromServiceWorker());
  await enter();
  assert(await stage.isHidden());
  await go(toggle);
  await ready();
  if (mars) {
    await go(wide);
    await ready();
    assert.equal((await pixels())[0], 704);
  }
  await go(at('close'));
  await go(at('open'));
  await toggle.waitFor();
  assert(await stage.isHidden() && await wide.isHidden() && await at('png').isVisible());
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
