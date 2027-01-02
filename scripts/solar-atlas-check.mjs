/** Production smoke tests using the shipped textures in fresh browser contexts. */
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import { chromium } from 'playwright-core';

const startUrl = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/').href;
const origin = new URL(startUrl).origin;
const viewer = '#solar-viewport';
const profile = '/textures/solar/saturn-pps.png';
const legacyRing = '/textures/solar/saturn-rings.webp';
const bodies = ['sun','mercury','venus','earth','mars','jupiter','saturn','uranus','neptune'];
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});

async function fresh(viewport, mobile = false, setup) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: (process.env.SOLAR_DETAIL_DIR || process.env.SOLAR_TERRAIN_DIR || process.env.SOLAR_SUN_DIR) ? 1.65 : 1, locale: 'zh-CN', serviceWorkers: 'block', hasTouch: mobile, isMobile: mobile });
  const page = await context.newPage();
  const requests = new Set();
  const errors = [];
  page.on('response', (response) => { if (response.ok()) requests.add(new URL(response.url()).pathname); });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (/THREE\.WebGLProgram|VALIDATE_STATUS|GL_INVALID|WebGL: INVALID/.test(message.text())) errors.push(message.text());
  });
  await page.route('**/*', (r) => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
  await setup?.(page);
  // Pause the main globe's animation in headless software rendering; the
  // atlas still draws natively in response to input and texture loading.
  await page.addInitScript(() => { let n=0; window.requestAnimationFrame=()=>++n; window.cancelAnimationFrame=()=>{}; });
  await page.clock.setFixedTime(new Date('2026-12-14T09:02:00Z'));
  await page.goto(startUrl, { waitUntil:'domcontentloaded', timeout: 30_000 });
  if (startUrl.includes('#solar=')) {
    await page.waitForFunction(() => document.querySelectorAll('#solar-bodies button').length === 9, null, { polling:120, timeout: 25_000 });
  } else {
    await page.waitForSelector('#solar-open', { state: 'visible', timeout: 25_000 });
  }
  return { context, page, requests, errors };
}

async function activate(page, selector) {
  await page.locator(selector).evaluate((element) => element.click());
  if (selector === '#solar-open') {
    await page.waitForFunction(() => document.querySelectorAll('#solar-bodies button').length === 9, null, { polling:120, timeout: 25_000 });
  }
}
async function tap(page, selector) {
  const target=page.locator(selector);
  await target.evaluate((element) => element.scrollIntoView({block:'center',inline:'center'}));
  const box=await target.boundingBox();
  await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
  if (selector === '#solar-open') {
    await page.waitForFunction(() => document.querySelectorAll('#solar-bodies button').length === 9, null, { polling:120, timeout: 25_000 });
  }
}

async function ready(page) {
  await page.waitForFunction(() => document.querySelector('#solar-viewport').dataset.texture === 'ready', null, { polling:120, timeout: 25_000 });
}
async function observationReady(page) {
  await page.waitForFunction(() => document.querySelector('#solar-observation').dataset.state === 'ready', null, { polling:120, timeout: 20_000 });
}
async function seeked(page, at) {
  await page.waitForFunction((time) => {
    const v = document.querySelector('#solar-observation video');
    return v && !v.seeking && Math.abs(v.currentTime - time) < .02;
  }, at, {polling:125, timeout:20_000});
}
async function imageOf(page, locator, scale = 1) {
  const clip = await page.locator(locator).boundingBox();
  if (!clip) throw Error(`No clip for ${locator}`);
  const cdp = await page.context().newCDPSession(page);
  const {data} = await cdp.send('Page.captureScreenshot',{format:'png',clip:{...clip,scale},captureBeyondViewport:true});
  await cdp.detach();
  return Buffer.from(data, 'base64');
}

async function earthCloseup(sharpFirst) {
  const preview = '/textures/earth-day-preview.webp';
  const sharp = '/textures/solar/earth.webp';
  const hits = [];
  const count = path => hits.filter(hit => hit === path).length;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const m = await fresh({width:390,height:844}, true, async page => {
    page.on('request', req => hits.push(new URL(req.url()).pathname));
    await page.route('**' + (sharpFirst ? preview : sharp), async route => {
      await gate;
      if (!sharpFirst && count(sharp) === 1) return route.fulfill({status:503, body:''});
      return route.continue();
    });
    // Track actual image loads, including Three's detached images, not just HTTP responses.
    await page.addInitScript(() => {
      window.loadedMaps = [];
      const create = document.createElementNS.bind(document);
      document.createElementNS = (...args) => {
        const el = create(...args);
        if (el instanceof HTMLImageElement) el.addEventListener('load', () => window.loadedMaps.push(new URL(el.src).pathname));
        return el;
      };
    });
  });
  const p = m.page;
  const state = value => p.waitForFunction(v => document.querySelector('#solar-viewport').dataset.texture === v,
    value, {polling:100, timeout:25000});
  const pixels = async () => {
    const box = await p.locator(viewer).boundingBox();
    // Exclude the changing status badge and zoom controls.
    return p.screenshot({clip:{x:box.x+box.width/2-90, y:box.y+box.height/2-90, width:180, height:180}});
  };
  await tap(p, '#solar-open');
  assert.equal(count(sharp), 0);
  await tap(p, '#solar-inspect');
  if (sharpFirst) {
    await ready(p);
    const full = await pixels();
    release();
    await p.waitForFunction(path => window.loadedMaps.includes(path), preview, {polling:100});
    await tap(p, '#solar-reset-view');
    assert.equal(await p.locator(viewer).getAttribute('data-texture'), 'ready');
    assert(full.equals(await pixels()), 'A late preview must not downgrade the sharp map');
  } else {
    await state('preview');
    await tap(p, '#solar-close');
    await tap(p, '#solar-open');
    await state('preview');
    assert.equal(count(sharp), 1, 'Reopening shares the pending full map');
    release();
    await state('preview-only');
    assert.match(await p.locator('#solar-caption').textContent(), /较低分辨率/);
    await p.waitForFunction(() => ['/textures/earth-normal.jpg', '/textures/earth-roughness.jpg',
      '/textures/earth-night-preview.webp', '/textures/solar/earth-clouds.webp'].every(path => window.loadedMaps.includes(path)),
      null, {polling:100});
    const coarse = await pixels();
    // The initial view faces the Americas. Blue geometry with clouds has no green land.
    const land = await p.evaluate(async png => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + png;
      await image.decode();
      const ctx = new OffscreenCanvas(90, 90).getContext('2d');
      ctx.drawImage(image, 0, 0, 90, 90);
      const data = ctx.getImageData(0, 0, 90, 90).data;
      let green = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i+1] > data[i] && data[i+1] > data[i+2] + 20) green++;
      }
      return green;
    }, coarse.toString('base64'));
    assert(land > 300, 'The failed full map must leave recognizable land in the preview');
    await tap(p, '#solar-retry');
    await ready(p);
    assert(!coarse.equals(await pixels()), 'Retry in place replaces the Earth preview');
    assert(await p.locator('#solar-retry').isHidden());
    await tap(p, '#solar-bodies [data-body="venus"]');
    await ready(p);
    assert.doesNotMatch(await p.locator('#solar-mode-note').textContent(), /预览/);
    await tap(p, '#solar-bodies [data-body="earth"]');
    await ready(p);
    assert(!coarse.equals(await pixels()), 'Retry replaces the preview with the full day map');
    assert(m.requests.has(sharp));
  }
  assert.equal(count(preview), 1, 'Reuse the globe preview even with HTTP caching disabled');
  assert.equal(count(sharp), sharpFirst ? 1 : 2);
  assert.equal(count('/textures/earth-day.jpg'), 0);
  assert.deepEqual(m.errors, []);
  await m.context.close();
}

async function narrowZoom(lang) {
  const {page, context, errors} = await fresh({width:320,height:640}, true);
  await page.locator('#lang-select').selectOption(lang);
  await tap(page, '#solar-open');
  await tap(page, '#solar-inspect');
  for (const body of ['earth', 'sun']) {
    if (body === 'sun') await tap(page, '#solar-bodies [data-body="sun"]');
    await ready(page);
    const note = page.locator('#solar-mode-note');
    await page.locator(viewer).evaluate(el => el.scrollIntoView({block:'center'}));
    const badge = await note.boundingBox();
    assert(badge && await note.innerText(), 'Show the close-up status');
    assert(await note.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight));
    const names = lang === 'en' ? ['Zoom in', 'Zoom out'] : ['放大近景', '缩小近景'];
    for (const name of names) {
      const button = page.locator('#solar-zoom').getByRole('button', {name, exact:true});
      const box = await button.boundingBox();
      assert(box && box.width >= 44 && box.height >= 44, name);
      // The badge ignores pointer events, so a tap can succeed through an obscured button.
      const gap = Math.max(box.x - badge.x - badge.width, box.y - badge.y - badge.height);
      assert(gap >= 5, `${lang} ${body} ${name}: badge gap ${gap}px`);
      assert(await button.evaluate(el => {
        const r = el.getBoundingClientRect();
        return document.elementFromPoint(r.x+r.width/2, r.y+r.height/2) === el;
      }));
      await page.touchscreen.tap(box.x+box.width/2, box.y+box.height/2);
    }
  }
  assert.deepEqual(errors, []);
  await context.close();
}

try {
  await narrowZoom('en');
  await narrowZoom('zh');
  console.log('PASS 320px mobile Earth and Sun: readable badges and accessible zoom targets');

  await earthCloseup(false);
  await earthCloseup(true);
  console.log('PASS mobile Earth: preview, reopen, failed map, retry and sharp-first loading');

  const d = await fresh({width:1400,height:900});
  const p=d.page;
  await activate(p, '#solar-open');
  assert.equal(await p.locator('#solar-dialog').isVisible(), true);
  assert.equal(await p.locator('#solar-bodies button').count(), 9);
  assert.match(await p.locator('#solar-caption').textContent(), /径向距离压缩/);
  assert(![...d.requests].some((path) => path.startsWith('/textures/solar/')), 'No planet texture should load for the orbit view');
  if(process.env.SOLAR_OVERVIEW_SHOT) await writeFile(process.env.SOLAR_OVERVIEW_SHOT,await imageOf(p,'#solar-dialog'));

  await p.locator('#solar-scale').selectOption('distance');
  assert.match(await p.locator('#solar-caption').textContent(), /以 AU 线性显示/);

  const before=await p.locator('#solar-time').textContent();
  await activate(p, '#solar-month-forward');
  assert.notEqual(await p.locator('#solar-time').textContent(),before);
  assert.match(await p.locator('#solar-time').textContent(), /2027-01-13/);
  await activate(p, '#solar-now');
  assert.equal(await p.locator('#solar-time').textContent(),before);

  await activate(p, '#solar-inspect');
  for (const id of bodies) {
    if (id === 'saturn') assert(!d.requests.has(profile), 'Only Saturn needs the ring profile');
    await activate(p, `#solar-bodies [data-body="${id}"]`);
    await ready(p);
    assert.equal(await p.locator('#solar-ring-credit').isVisible(), id === 'saturn');
    const path = `/textures/solar/${id}.webp`;
    assert(d.requests.has(path), path);
    if (process.env.SOLAR_DETAIL_DIR) {
      await mkdir(process.env.SOLAR_DETAIL_DIR, {recursive:true});
      await writeFile(process.env.SOLAR_DETAIL_DIR + '/' + id + '.png', await imageOf(p, viewer, 1.65));
    }
    assert.match(await p.locator('#solar-diameter').textContent(), /[0-9].*km/);
    const loadedTitle = await p.locator('#solar-selected').textContent();
    assert.equal(await p.locator(`#solar-bodies [data-body="${id}"]`).textContent(), loadedTitle);
    if (id === 'sun') {
      assert(await p.locator('#solar-spectrum').isVisible());
      assert(![...d.requests].some(x => x.startsWith('/textures/solar/sdo-')), 'No archive image is loaded by merely opening the 3D model');
      if (process.env.SOLAR_SUN_DIR) {
        await mkdir(process.env.SOLAR_SUN_DIR, {recursive:true});
        await writeFile(process.env.SOLAR_SUN_DIR + '/sun-model.png', await imageOf(p, viewer, 1.6));
      }
      for (const [mode,file] of [['hmi','sdo-hmi-1600'],['304','sdo-aia-304'],['171','sdo-aia-171']]) {
        await activate(p, '#solar-spectrum [data-sun-mode="' + mode + '"]');
        await observationReady(p);
        assert(d.requests.has('/textures/solar/' + file + '.webp'), file);
        assert.equal(await p.locator(viewer).getAttribute('data-sun-view'), 'archive');
        assert.match(await p.locator('#solar-observation-date').textContent(), /2024-05-10/);
        assert.match(await p.locator('#solar-caption').textContent(), /模拟日期不会改变/);
        if (process.env.SOLAR_SUN_DIR) await writeFile(process.env.SOLAR_SUN_DIR + '/sun-' + mode + '.png', await imageOf(p, viewer, 1.6));
      }
      const photoImage = await imageOf(p, viewer);
      await activate(p, '#solar-zoom-in');
      assert(!photoImage.equals(await imageOf(p, viewer)), 'Archive zoom must change the rendered image');
      await activate(p, '#solar-reset-view');
      assert.equal(await p.locator('#solar-observation-image').evaluate(node => getComputedStyle(node).transform), 'matrix(1, 0, 0, 1, 0, 0)');
      assert(![...d.requests].some(x => x.endsWith('.mp4')), 'Still modes must not transfer video');
      await activate(p, '#solar-replay-toggle');
      await observationReady(p);
      assert(d.requests.has('/textures/solar/sdo-flare-171.mp4'));
      await p.locator('#solar-seek').evaluate(node => {
        node.value = '90'; node.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await seeked(p, 6);
      assert.equal(await p.locator('#solar-replay-time').textContent(), '06:59:33 TAI');
      await activate(p, '#solar-spectrum [data-sun-mode="304"]');
      await observationReady(p);
      assert(d.requests.has('/textures/solar/sdo-flare-304.mp4'));
      await seeked(p, 6);
      assert.equal(await p.locator('#solar-replay-time').textContent(), '06:59:29 TAI');
      const beforeReplay = await imageOf(p, viewer);
      await activate(p, '#solar-play');
      await p.waitForFunction(() => document.querySelector('#solar-observation video').currentTime > 6.35, null, {polling:125, timeout:10_000});
      await activate(p, '#solar-play');
      assert(await p.locator('#solar-observation video').evaluate(node => node.paused));
      assert(!beforeReplay.equals(await imageOf(p, viewer)), 'Decoded replay frames must change during playback');
      await activate(p, '#solar-replay-focus');
      await seeked(p, 6);
      assert.match(await p.locator('#solar-observation-image').evaluate(node => getComputedStyle(node).transform), /2\.25/);
      if (process.env.SOLAR_SUN_DIR) await writeFile(process.env.SOLAR_SUN_DIR + '/sun-replay.png', await imageOf(p, '#solar-dialog', 1.35));
      await activate(p, '#solar-replay-toggle');
      await observationReady(p);
      assert.equal(await p.locator('#solar-observation video').count(), 0);
      await activate(p, '#solar-spectrum [data-sun-mode="model"]');
      assert.equal(await p.locator(viewer).getAttribute('data-sun-view'), 'model');
      assert(await p.locator(viewer + ' canvas').isVisible());
    }
    if (id === 'mercury' || id === 'mars') {
      assert(d.requests.has('/textures/solar/' + id + '-elevation.webp'));
      assert(d.requests.has('/textures/solar/' + id + '-slopes.webp'));
      assert.equal(await p.locator(viewer).getAttribute('data-terrain'), 'ready');
      const beforeFocus = await imageOf(p, viewer);
      await activate(p, '#solar-landmarks > button:first-child');
      const focused = await imageOf(p, viewer);
      assert(!beforeFocus.equals(focused), 'Landmark must move the real globe camera');
      assert.equal(await p.locator('#solar-terrain').inputValue(), '4');
      await p.locator('#solar-terrain').selectOption('0');
      assert(!focused.equals(await imageOf(p, viewer)), 'Relief must affect the rendered pixels');
      if (process.env.SOLAR_TERRAIN_DIR) {
        await mkdir(process.env.SOLAR_TERRAIN_DIR, {recursive:true});
        await writeFile(process.env.SOLAR_TERRAIN_DIR + '/' + id + '-flat.png', await imageOf(p, viewer, 1.5));
      }
      await p.locator('#solar-terrain').selectOption('1');
      assert.equal(await p.locator('#solar-terrain').inputValue(), '1');
      await p.locator('#solar-terrain').selectOption('4');
      if (process.env.SOLAR_TERRAIN_DIR) await writeFile(process.env.SOLAR_TERRAIN_DIR + '/' + id + '-terrain.png', await imageOf(p, viewer, 1.5));
    }
  }
  assert(d.requests.has(profile));
  assert(!d.requests.has(legacyRing), 'Do not also download the fallback');
  await activate(p, '#solar-bodies [data-body="saturn"]');
  await ready(p);
  const initialImage = await imageOf(p, viewer);
  if (process.env.SOLAR_SATURN_SHOT) await writeFile(process.env.SOLAR_SATURN_SHOT,await imageOf(p,'#solar-dialog'));
  const rect = await p.locator(viewer).boundingBox();
  const x=rect.x+rect.width*.47, y=rect.y+rect.height*.54;
  await p.mouse.move(x,y); await p.mouse.down(); await p.mouse.move(x+125,y+60,{steps:10}); await p.mouse.up();
  const afterImage = await imageOf(p, viewer);
  assert(!initialImage.equals(afterImage), 'Dragging the Saturn model must change the rendered view');
  await activate(p, '#solar-bodies [data-body="earth"]');
  await ready(p);
  for (const asset of ['/textures/solar/earth-clouds.webp', '/textures/earth-night-preview.webp',
    '/textures/earth-normal.jpg', '/textures/earth-roughness.jpg']) assert(d.requests.has(asset), asset);
  const earthBefore = await imageOf(p, viewer);
  await p.locator('#solar-phase').evaluate((input) => {
    input.value = '112'; input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert.equal(await p.locator('#solar-phase-value').textContent(), '112°');
  const earthPhase = await imageOf(p, viewer);
  assert(!earthBefore.equals(earthPhase), 'Changing phase must change actual WebGL pixels');
  if (process.env.SOLAR_DETAIL_DIR) await writeFile(process.env.SOLAR_DETAIL_DIR + '/earth-terminator.png', await imageOf(p, viewer, 1.65));
  await activate(p, '#solar-zoom-in');
  assert(!earthPhase.equals(await imageOf(p, viewer)), 'Zoom button must change actual WebGL pixels');
  await activate(p, '#solar-earth-moon');
  assert(await p.locator('#solar-dialog').isHidden());
  assert.equal(await p.locator('#stage').getAttribute('data-lunar-view'), 'pair');
  assert.deepEqual(d.errors, []);
  await d.context.close();
  console.log('PASS desktop: solar archives and real replay, scrubbing, preserved band timing, play/pause, same-scene zoom; nine bodies, Earth and terrain');

  const m = await fresh({width:390,height:844},true);
  const q=m.page;
  await tap(q, '#solar-open');
  assert.equal(await q.locator('#solar-viewport').getAttribute('data-view'),'orbit');
  assert.equal(await q.locator('#solar-dialog').evaluate((node) => node.scrollWidth <= node.clientWidth + 2),true);
  await tap(q, '#solar-bodies [data-body="mars"]');
  await tap(q, '#solar-inspect');
  await ready(q);
  assert.match(await q.locator('#solar-selected').textContent(), /火星/);
  assert.match(await q.locator('#solar-mode-note').textContent(), /单独缩放/);
  const nearRect=await q.locator(viewer).boundingBox();
  assert(nearRect.width < 390);
  assert(await q.locator('#solar-phase').isVisible());
  await q.locator('#solar-terrain').selectOption('1');
  assert.equal(await q.locator('#solar-terrain').inputValue(), '1');
  await tap(q, '#solar-landmarks > button:first-child');
  await tap(q, '#solar-zoom-in');
  await tap(q, '#solar-day-forward');
  assert.match(await q.locator('#solar-time').textContent(), /2026-12-15/);
  await tap(q, '#solar-close');
  assert(await q.locator('#solar-dialog').isHidden());
  await tap(q, '#solar-open');
  await ready(q);
  assert.match(await q.locator('#solar-selected').textContent(), /火星/);
  await tap(q, '#solar-bodies [data-body="sun"]');
  await ready(q);
  await tap(q, '#solar-spectrum [data-sun-mode="304"]');
  await observationReady(q);
  assert.equal(await q.locator('#solar-dialog').evaluate((node) => node.scrollWidth <= node.clientWidth + 2), true);
  await tap(q, '#solar-zoom-in');
  assert.match(await q.locator('#solar-observation-image').evaluate(node => getComputedStyle(node).transform), /1\.25/);
  await tap(q, '#solar-replay-toggle');
  await observationReady(q);
  assert(await q.locator('#solar-observation video').evaluate(node => node.playsInline));
  await tap(q, '#solar-replay-focus');
  await seeked(q, 6);
  assert.equal(await q.locator('#solar-replay-time').textContent(), '06:59:29 TAI');
  assert.equal(await q.locator('#solar-dialog').evaluate((node) => node.scrollWidth <= node.clientWidth + 2), true);
  await tap(q, '#solar-spectrum [data-sun-mode="model"]');
  assert(await q.locator(viewer + ' canvas').isVisible());
  let attempts = 0, release;
  const gate = new Promise(resolve => { release = resolve; });
  await q.route('**' + profile, async route => {
    if (++attempts === 1) return route.abort();
    await gate;
    await route.continue();
  });
  await tap(q, '#solar-bodies [data-body="saturn"]');
  await q.waitForFunction(() => document.querySelector('#solar-viewport').dataset.texture === 'partial', null, {polling:100});
  assert.match(await q.locator('#solar-issue').innerText(), /旧版环图/);
  assert(m.requests.has(legacyRing));
  assert(await q.locator('#solar-ring-credit').isHidden());
  const fallback = await imageOf(q, viewer);
  const started = q.waitForRequest('**' + profile);
  await tap(q, '#solar-retry');
  await started;
  await tap(q, '#solar-bodies [data-body="mars"]');
  await ready(q);
  assert(await q.locator('#solar-retry').isHidden());
  const mars = await imageOf(q, viewer);
  const response = q.waitForResponse('**' + profile);
  release();
  await (await response).finished();
  assert(mars.equals(await imageOf(q, viewer)), 'A late profile cannot change Mars');
  assert(await q.locator('#solar-ring-credit').isHidden());
  await tap(q, '#solar-bodies [data-body="saturn"]');
  await ready(q);
  assert.equal(attempts, 2);
  await tap(q, '#solar-close');
  await tap(q, '#solar-open');
  await ready(q);
  assert(m.requests.has(profile));
  assert(await q.locator('#solar-ring-credit').isVisible());
  assert(!fallback.equals(await imageOf(q, viewer)), 'Profile retry must change the rendered rings');
  assert.deepEqual(m.errors, []);
  await m.context.close();
  console.log('PASS mobile fresh context: inline Sun replay, touch landmark and flare seek, no horizontal overflow, date step and close/reopen');
} finally { await browser.close(); }
