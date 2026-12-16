/* Сквозной тест внутри приложения на Android (эмулятор): подключается к WebView по DevTools. Запуск: см. android-tests.sh */
const { CdpPage, getJson, wait } = require('./e2e-cdp.js');
const suite = require('./e2e-suite.js');
let __done = false;
process.on('beforeExit', () => { if (!__done) { console.error('ТЕСТ ПРЕРВАН: ожидание зависло (связь с WebView оборвалась?)'); process.exitCode = 3; } });
const URL = process.env.E2E_URL || 'https://localhost/index.html?lang=ru';
(async () => {
  const list = await getJson('http://127.0.0.1:9222/json');
  console.log('devtools /json:', list.replace(/\s+/g, ' ').slice(0, 800));
  let pg = null;
  for (let i = 0; i < 30 && !pg; i++) {
    try { pg = JSON.parse(await getJson('http://127.0.0.1:9222/json')).find((x) => x.type === 'page' && /localhost|127.0.0.1/.test(x.url)) || null; } catch (e) { pg = null; }
    if (!pg) await wait(1000);
  }
  if (!pg) throw new Error('страница приложения не найдена в WebView');
  const p = new CdpPage(pg.webSocketDebuggerUrl, pg.url);
  await p.open();
  console.log('страница:', p.url(), 'окно:', await p.evaluate(() => innerWidth + 'x' + innerHeight + ' dpr ' + devicePixelRatio + ' native ' + !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform())));
  const results = await suite(p, URL);
  for (const r of results) console.log(r[0], r[1], r[2] ? '— ' + r[2] : '');
  console.log(results.filter((r) => r[0] === 'FAIL').length + ' провалов из ' + results.length);
  __done = true;
  p.close();
  if (results.some((r) => r[0] === 'FAIL')) process.exit(2);
})().catch((e) => { console.error('СБОЙ ТЕСТА', e); process.exit(1); });
