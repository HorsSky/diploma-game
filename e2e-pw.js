/* Полный набор сквозных проверок (35) на движке WebKit с профилем iPhone/iPad.
 * Запуск: E2E_DEVICE="iPad (gen 11)" E2E_OUT=out node e2e-pw.js */
const fs = require('fs');
const path = require('path');
const { webkit, serve, newContext, PwPage } = require('./pw-common.js');
const suite = require('./e2e-suite.js');

const DEVICE = process.env.E2E_DEVICE || 'iPhone 16 Pro';
const OUT = process.env.E2E_OUT || 'e2e-out-ios';
const slug = DEVICE.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const { srv, base } = await serve();
  const browser = await webkit.launch();
  const ctx = await newContext(browser, base, DEVICE);
  const page = await ctx.newPage();
  const p = new PwPage(page);
  const info = await (async () => { await page.goto(base + '/index.html?lang=ru'); return page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, touch: 'ontouchstart' in window, ua: navigator.userAgent })); })();
  console.log('устройство:', DEVICE, JSON.stringify(info));
  const t0 = Date.now();
  let results;
  try { results = await suite(p, base + '/index.html?lang=ru'); }
  catch (e) { console.error('СБОЙ ТЕСТА', e); results = [['FAIL', 'тест не дошёл до конца', String(e && e.message || e)]]; }
  const secs = Math.round((Date.now() - t0) / 1000);
  for (const r of results) console.log(r[0], r[1], r[2] ? '— ' + r[2] : '');
  const fails = results.filter((r) => r[0] === 'FAIL').length;
  console.log(fails + ' провалов из ' + results.length + ' (' + secs + ' с)');
  fs.writeFileSync(path.join(OUT, 'func-' + slug + '.json'), JSON.stringify({ device: DEVICE, info, secs, results }, null, 1));
  await browser.close(); srv.close();
  process.exit(fails ? 2 : 0);
})().catch((e) => { console.error('СБОЙ ЗАПУСКА', e); process.exit(1); });
