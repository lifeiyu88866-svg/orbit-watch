/** Local production build, BASE_URL and CHROME_PATH as in solar-atlas-check. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function check(locale, mobile, fallback = false) {
  const zh = locale === 'zh-CN';
  const p = await browser.newPage({ locale, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
    viewport: mobile ? { width: 320, height: 568 } : { width: 1280, height: 900 } });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  await p.clock.setFixedTime(new Date('2026-12-20T04:00:00Z'));
  await p.addInitScript(disable => {
    window.requestAnimationFrame = () => 0; // Pause the background globe as in solar-atlas-check.
    if (!disable) return;
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith('webgl') ? null : get.call(this, type, ...args);
    };
  }, fallback);
  await p.goto(base.href, { waitUntil: 'domcontentloaded' });
  const el = id => p.locator('#solar-' + id);
  const press = id => mobile ? el(id).tap() : el(id).press('Enter');
  const query = el('query');
  const focused = id => el(id).evaluate(e => e === document.activeElement);
  const visible = () => p.locator('#solar-dialog button[data-body]:visible').evaluateAll(bs => bs.map(b => b.dataset.body));
  async function search(term, ...ids) {
    await query.fill(term);
    assert.deepEqual(await visible(), ids, locale + ' ' + term);
    assert.equal(await el('empty').textContent(), ids.length ? ''
      : zh ? '当前视图中没有匹配的天体。' : 'No matching bodies in this view.');
  }
  await el('bodies').locator('button').first().waitFor({ state: 'attached' });
  await press('open');
  assert.equal(await el('viewport').locator('canvas').isVisible(), !fallback);
  if (fallback) assert.match(await el('caption').innerText(), /WebGL/);
  const initial = await visible();
  assert.equal(initial.length, 13);
  if (mobile) await query.tap();
  else for (let i = 0; i < 12 && !await focused('query'); i++) await p.keyboard.press('Tab');
  assert(await focused('query'));
  await search('  土星  ', 'saturn');
  await search('  sAtUrN  ', 'saturn');
  await search('丘留莫夫', 'comet67p');
  await search('GeRaSiMeNkO', 'comet67p');
  await search(zh ? '矮行星' : 'Dwarf planet', 'pluto');
  await search('谷神星', 'ceres');
  assert.equal(await el('dust').isVisible(), !fallback);
  if (!fallback) {
    const toggle = () => mobile ? el('belt-label').tap() : el('dust').press('Space');
    await toggle();
    assert.deepEqual(await visible(), []);
    await toggle();
    assert.deepEqual(await visible(), ['ceres']);
  }
  await search('no-such-body');
  assert.equal(await el('selected').innerText(), zh ? '地球' : 'Earth');
  assert(await el('dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
  if (mobile) await press('clear');
  else {
    await p.keyboard.press('Tab');
    assert(await focused('clear'));
    await p.keyboard.press('Enter');
  }
  assert(await focused('query'));
  assert.deepEqual(await visible(), initial);
  await search('火星', 'mars');
  const mars = p.locator('#solar-bodies [data-body=mars]');
  if (mobile) await mars.tap();
  else await mars.press('Enter');
  await query.press('Escape');
  assert(await focused('query'));
  assert.deepEqual(await visible(), initial);
  await press('inspect');
  await search('冥王星');
  await search('Ceres');
  await search('67P');
  await search('火星', 'mars');
  await press('orbit');
  assert.equal(await query.inputValue(), '');
  await search('冥王星', 'pluto');
  await press('close');
  assert(await focused('open'));
  await press('open');
  assert.equal(await query.inputValue(), '');
  assert.equal(await el('selected').innerText(), zh ? '火星' : 'Mars');
  assert.deepEqual(await visible(), initial);
  const results = p.locator('.solar-bar button[aria-controls]:visible');
  const maps = [];
  p.on('request', r => {
    const match = /\/(io|europa|ganymede|callisto|miranda|triton|charon)\.webp$/.exec(r.url());
    if (match) maps.push(match[1]);
  });
  const names = [['木卫二', 'europa'], ['  cHaRoN ', 'charon'], ['冥卫一', 'charon'], ['卡戎', 'charon'],
    ['米兰达', 'miranda'], ['天卫五', 'miranda'], ['Triton', 'triton'], ['Io', 'io'],
    ['木卫三', 'ganymede'], ['Callisto', 'callisto']];
  for (const [term, id] of names) {
    await query.fill(term);
    assert.equal(await results.count(), fallback ? 0 : 1, term);
    assert.equal(await el('empty').innerText() !== '', fallback);
    if (!fallback) assert.equal(await results.getAttribute('aria-controls'),
      'solar-' + id + (id === 'europa' ? '-direct' : '-surface'));
  }
  await query.fill('木卫');
  assert.equal(await results.count(), fallback ? 0 : 4);
  await query.press('Escape');
  assert.equal(await results.count(), 0);
  assert.deepEqual(await visible(), initial);
  assert.equal(await el('selected').innerText(), zh ? '火星' : 'Mars');
  assert.deepEqual(maps, []);
  if (!fallback) {
    const [term, id, parent] = zh ? ['冥卫一', 'charon', '冥王星'] : ['木卫二', 'europa', 'Jupiter'];
    await query.fill(term);
    const opener = (await results.getAttribute('aria-controls')).slice(6);
    assert((await results.innerText()).includes(parent));
    assert((await results.boundingBox()).height >= 44);
    assert(await el('dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
    if (mobile) await results.tap();
    else {
      await p.keyboard.press('Tab');
      await p.keyboard.press('Tab');
      assert(await results.evaluate(e => e === document.activeElement));
      await p.keyboard.press('Enter');
    }
    assert(await focused(opener));
    assert.deepEqual(maps, []);
    if (mobile) await press(opener);
    else await p.keyboard.press('Enter');
    await p.locator('#solar-viewport[data-texture=ready]').waitFor({ state: 'attached' });
    assert.deepEqual(maps, [id]);
    await press('jupiter-back');
    assert(await focused(opener));
    const box = await el(opener).boundingBox();
    assert(box.y >= 0 && box.y + box.height <= p.viewportSize().height);
    assert.equal(await query.inputValue(), '');
  }
  assert.deepEqual(errors, []);
  console.log('PASS', browser.version(), locale, mobile ? '320px touch' : 'desktop keyboard', fallback ? 'fallback' : 'WebGL');
  await p.close();
}
try {
  for (const locale of ['en-US', 'zh-CN']) {
    await check(locale, false);
    await check(locale, true);
    await check(locale, true, true);
  }
} finally { await browser.close(); }
