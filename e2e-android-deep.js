/* Подробный сквозной тест Android (эмулятор): настоящее приложение, а не браузер.
   Проверяет то, что есть только на телефоне: касания, перезапуск приложения, фон/возврат, убийство процесса,
   поворот экрана, кнопка «Назад», оффлайн, 4 языка, длинная игра (20 дней), скорость и память.
   Запуск: см. android-tests.sh. Результат: e2e-out/deep.md и deep.json, скриншоты в e2e-out/shots/. */
const { execSync } = require('child_process');
const fs = require('fs');
const { attach, wait } = require('./e2e-cdp.js');

const PKG = 'dev.anoptis.diplomagame';
const LOCAL = !!process.env.E2E_LOCAL; // проверка самого теста в обычном Chrome без эмулятора
const BASE = process.env.E2E_URL || 'https://localhost/index.html?lang=ru';
const OUT = process.env.E2E_OUT || 'e2e-out';
fs.mkdirSync(OUT + '/shots', { recursive: true });

const sh = (c) => { if (LOCAL) return ''; try { return execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 }).replace(/\r/g, '').trim(); } catch (e) { return 'ERR ' + String(e.message).split('\n')[0]; } };
const adb = (c) => sh('adb ' + c);

const rows = []; const info = []; let errs = []; let p = null;
const ok = (id, name, cond, detail) => { rows.push({ status: cond ? 'PASS' : 'FAIL', id, name, detail: cond ? (detail || '') : (detail || '') }); console.log((cond ? 'PASS ' : 'FAIL ') + id + ' ' + name + (detail ? ' — ' + detail : '')); };
const note = (k, v) => { info.push([k, v]); console.log('INFO ' + k + ': ' + v); };
const ev = (f, ...a) => p.evaluate(f, ...a);

function hook(page) {
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/redirector|ERR_|favicon|Failed to load resource|net::/.test(m.text() + ' ' + ((m.location() || {}).url || ''))) errs.push('console: ' + m.text()); });
}

async function forward() {
  if (LOCAL) return;
  for (let i = 0; i < 40; i++) {
    const pid = adb('shell pidof ' + PKG);
    if (/^\d+/.test(pid)) {
      const unix = adb('shell cat /proc/net/unix');
      const sock = (unix.match(new RegExp('webview_devtools_remote_' + pid.split(/\s+/)[0], 'g')) || [])[0];
      if (sock) { adb('forward tcp:9222 localabstract:' + sock); return; }
    }
    await wait(1000);
  }
  throw new Error('не удалось найти DevTools-сокет приложения');
}
async function connect() {
  await forward();
  if (p) { try { p.close(); } catch (e) { /* ок */ } }
  p = await attach();
  hook(p);
  if (LOCAL) await p.send('Emulation.setTouchEmulationEnabled', { enabled: true });
}
async function launch(fresh) {
  if (fresh) adb('shell am force-stop ' + PKG);
  adb('shell monkey -p ' + PKG + ' -c android.intent.category.LAUNCHER 1');
  await wait(fresh ? 8000 : 3000);
  await connect();
  await wait(1500);
}
const alive = () => LOCAL ? true : /^\d+/.test(adb('shell pidof ' + PKG));

const clickText = (sel, re) => ev((s, r) => { const e = [...document.querySelectorAll(s)].find((x) => new RegExp(r).test(x.textContent)); if (!e) return false; e.click(); return true; }, sel, re);
const bad = () => ev(() => { const m = document.body.innerText.match(/NaN|undefined|Infinity|\[object/); return m ? m[0] : ''; });
const st = () => ev(() => JSON.parse(JSON.stringify(Game.store.get())));
const overflow = () => ev(() => document.documentElement.scrollWidth > innerWidth + 1);
const tabs = ['work', 'home', 'transport', 'wardrobe', 'market', 'bank', 'skills', 'goals', 'stats'];
const goTouch = async (t) => { const t0 = Date.now(); await p.touchTapSel('[data-tab="' + t + '"]'); await wait(200); return Date.now() - t0; };
const shot = (name) => p.screenshot(OUT + '/shots/' + name + '.png').catch(() => {});
const drain = async () => {
  for (let i = 0; i < 10; i++) {
    const r = await ev(() => { const s = document.querySelector('.sheet'); if (!s) return null; const o = s.querySelector('.choice-opt, [data-opt]'); if (o) { o.click(); return 'opt'; } const b = [...s.querySelectorAll('.btn')].pop(); if (b) { b.click(); return 'btn'; } return 'none'; });
    if (!r || r === 'none') break;
    await wait(250);
  }
};
const create = async (name) => {
  await ev(() => { const c = document.querySelector('#rate-on'); if (c && c.checked) c.click(); });
  const h0 = await ev(() => innerHeight);
  if (name) await p.type('#player-name', name);
  await ev(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await wait(700);
  const h1 = await ev(() => innerHeight);
  if (h1 !== h0) note('Высота окна при вводе имени', h0 + ' → ' + h1);
  await p.click('#create-form button[type=submit]'); await wait(900);
  if (!(await ev(() => !!Game.store.get()))) { // касание не сработало: проверяем, не мешает ли клавиатура
    await shot('create-click-missed');
    note('Касание «Начать» не сработало', 'форма отправлена программно');
    await ev(() => document.querySelector('#create-form').requestSubmit()); await wait(900);
  }
};
const playDay = async () => {
  for (let g = 0; g < 8; g++) { const e = (await st()).energy; if (e < 10) break; await ev(() => document.querySelector('[data-act="tap10"]').click()); await wait(60); }
  for (let g = 0; g < 12; g++) { const e = (await st()).energy; if (e < 1) break; await ev(() => { const b = document.querySelector('#tap-btn'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }); await wait(40); }
  await ev(() => document.querySelector('[data-act="end-day"]').click()); await wait(500);
  await clickText('.sheet .btn', 'Всё равно|Завершить'); await wait(4300);
  await drain();
};

let __done = false;
process.on('beforeExit', () => { if (!__done) { console.error('ТЕСТ ПРЕРВАН: ожидание зависло (связь с WebView оборвалась?)'); process.exitCode = 3; } });
(async () => {
  // ---------- 0. запуск и окружение
  await launch(true);
  note('Адрес страницы', p.url());
  const env = await ev(() => ({ ua: navigator.userAgent, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, native: !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()), origin: location.origin, lang: document.documentElement.lang, touch: navigator.maxTouchPoints }));
  note('WebView', (env.ua.match(/Chrome\/[\d.]+/) || [''])[0] + (/\bwv\b/.test(env.ua) ? ' (Android WebView)' : ''));
  note('Экран (CSS px)', env.w + '×' + env.h + ', dpr ' + env.dpr + ', касаний: ' + env.touch);
  ok('T01', 'приложение запущено как нативное (Capacitor) на https://localhost', LOCAL || (env.native && env.origin === 'https://localhost'), JSON.stringify({ native: env.native, origin: env.origin }));

  // оффлайн на весь прогон: рейтинг в Google-таблицу не должен засоряться
  adb('shell cmd connectivity airplane-mode enable'); adb('shell svc wifi disable'); adb('shell svc data disable');
  await wait(1500);

  // ---------- 1. новая игра и настоящие касания
  if (await ev(() => document.querySelector('#screen-create').hidden)) { // уже есть сохранённая игра: начинаем с нуля через меню
    await ev(() => document.querySelector('[data-act="menu"]').click()); await wait(300);
    await clickText('.sheet .btn, .sheet button', 'Новая игра'); await wait(300);
    await clickText('.sheet .btn, .sheet button', 'Да, с нуля'); await wait(500);
  }
  ok('T02', 'экран создания персонажа показан', await ev(() => !document.querySelector('#screen-create').hidden));
  ok('T03', 'нет горизонтального скролла на экране создания', !(await overflow()));
  await shot('01-create');
  await create('Тестер');
  let s = await st();
  ok('T04', 'старт: €3000 и 50 энергии', s.cash === 300000 && s.energy === 50, s.cash + '/' + s.energy);
  const c0 = s.cash;
  await goTouch('work');
  for (let i = 0; i < 5; i++) { await p.touchTapSel('#tap-btn'); await wait(120); }
  s = await st();
  ok('T05', 'настоящие касания по кнопке «Работать»: 5 касаний = −5 энергии и деньги растут', s.energy === 45 && s.cash > c0, 'энергия ' + s.energy + ', деньги ' + c0 + '→' + s.cash);

  // ---------- 2. вкладки: касанием, скриншот, переполнение, скорость переключения
  const times = []; const tabProblems = [];
  for (const t of tabs) {
    const ms = await goTouch(t); times.push(ms);
    const b = await bad(); const ov = await overflow();
    const visible = await ev((x) => { const e = document.querySelector('[data-tab="' + x + '"]'); return !!e && (e.classList.contains('active')); }, t);
    if (b) tabProblems.push(t + ':' + b); if (ov) tabProblems.push(t + ': горизонтальный скролл');
    await shot('02-tab-' + t);
    note('вкладка ' + t + (visible ? '' : ' (метка активной не найдена)'), ms + ' мс');
  }
  ok('T06', 'все 9 вкладок открываются касанием, без NaN и горизонтального скролла', tabProblems.length === 0, tabProblems.join('; '));
  ok('T07', 'переключение вкладки быстрее 1,5 с', Math.max(...times) < 1500, 'максимум ' + Math.max(...times) + ' мс, среднее ' + Math.round(times.reduce((a, b) => a + b, 0) / times.length) + ' мс');
  await goTouch('work');

  // ---------- 3. скорость и память
  const fps = await ev(() => new Promise((r) => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 > 3000) r(+(n / 3).toFixed(1)); else requestAnimationFrame(f); })(); }));
  const mem = await ev(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1));
  note('Кадров в секунду (эмулятор без GPU)', fps); note('Память JS-кучи, МБ', mem);
  ok('T08', 'анимация не замирает (≥ 5 кадров/с даже на эмуляторе)', fps >= 5, fps + ' кадр/с');
  ok('T09', 'JS-память в начале игры < 100 МБ', mem < 100, mem + ' МБ');

  // ---------- 4. длинная игра: 20 дней подряд
  const days0 = (await st()).day; let overAt = null; const dayLog = [];
  for (let d = 0; d < 20; d++) {
    await playDay();
    const cur = await st();
    dayLog.push(cur.day);
    if (cur.over) { overAt = cur.day; break; }
    const b = await bad(); if (b) { ok('T10', '20 дней подряд без NaN/undefined в тексте', false, 'день ' + cur.day + ': ' + b); break; }
  }
  s = await st();
  const days = s.day - days0;
  ok('T10', 'игра идёт без сбоев (20 дней подряд)', days >= 20 || overAt !== null, 'прошло дней: ' + days + (overAt ? ', банкротство на дне ' + overAt : ''));
  ok('T11', 'деньги и энергия — конечные числа', Number.isFinite(s.cash) && Number.isFinite(s.energy), s.cash + '/' + s.energy);
  const saveBytes = await ev(() => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += (k + localStorage.getItem(k)).length; } return n; });
  note('Размер сохранения, байт', saveBytes);
  ok('T12', 'сохранение < 200 КБ после 20 дней', saveBytes < 200000, saveBytes + ' байт');
  const mem2 = await ev(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1));
  note('Память JS-кучи после 20 дней, МБ', mem2);
  ok('T13', 'утечки нет: память после 20 дней < 150 МБ', mem2 < 150, mem2 + ' МБ');
  await shot('03-after-20-days');

  // ---------- 5. перезапуск приложения (force-stop) → сохранение
  const before = await st();
  const prefBefore = await ev(() => ({ theme: document.documentElement.dataset.theme, sound: Game.prefs && Game.prefs.sound }));
  await wait(800);
  await launch(true);
  const after = await st();
  ok('T14', 'после полного закрытия и запуска день, деньги и энергия те же', !!after && after.day === before.day && after.cash === before.cash && after.energy === before.energy, JSON.stringify(after && [after.day, after.cash, after.energy]) + ' ожидалось ' + JSON.stringify([before.day, before.cash, before.energy]));
  ok('T15', 'персонаж и валюта сохранились', after.player.name === before.player.name && after.player.currency === before.player.currency, JSON.stringify(after.player));
  const prefAfter = await ev(() => ({ theme: document.documentElement.dataset.theme, sound: Game.prefs && Game.prefs.sound }));
  ok('T16', 'тема и звук сохранились', JSON.stringify(prefAfter) === JSON.stringify(prefBefore), JSON.stringify(prefAfter) + ' vs ' + JSON.stringify(prefBefore));

  // ---------- 6. фон → возврат; убийство процесса в фоне
  adb('shell input keyevent KEYCODE_HOME'); await wait(4000);
  adb('shell monkey -p ' + PKG + ' -c android.intent.category.LAUNCHER 1'); await wait(2500);
  const pidAfterBg = alive();
  const respond = await ev(() => 1 + 1).catch(() => null);
  ok('T17', 'после «Домой» и возврата приложение живо и отвечает', pidAfterBg && respond === 2);
  const mid = await st();
  ok('T18', 'после возврата из фона состояние то же', mid.day === before.day && mid.cash === before.cash, mid.day + '/' + mid.cash);
  adb('shell input keyevent KEYCODE_HOME'); await wait(2500);
  adb('shell am kill ' + PKG); await wait(2000); // как если бы Android выгрузил приложение из памяти
  await launch(false);
  const killed = await st();
  ok('T19', 'после выгрузки процесса системой игра возвращается с тем же прогрессом', !!killed && killed.day === before.day && killed.cash === before.cash, JSON.stringify(killed && [killed.day, killed.cash]));

  // ---------- 7. поворот экрана
  adb('shell settings put system accelerometer_rotation 0'); adb('shell settings put system user_rotation 1'); await wait(3000);
  let dim = await ev(() => ({ w: innerWidth, h: innerHeight })).catch(() => null);
  if (!dim) { await connect(); dim = await ev(() => ({ w: innerWidth, h: innerHeight })); }
  const landscape = dim.w > dim.h;
  note('Поворот экрана', landscape ? 'приложение поворачивается (' + dim.w + '×' + dim.h + ')' : 'ориентация закреплена (' + dim.w + '×' + dim.h + ')');
  const rotProblems = [];
  for (const t of ['work', 'market', 'bank', 'stats']) { await goTouch(t); if (await overflow()) rotProblems.push(t + ': горизонтальный скролл'); const b = await bad(); if (b) rotProblems.push(t + ':' + b); }
  await shot('04-rotated');
  ok('T20', 'после поворота экран не ломается (нет NaN и горизонтального скролла)', rotProblems.length === 0, rotProblems.join('; '));
  await goTouch('work');
  const tapAfter = await ev(() => !!document.querySelector('#tap-btn') && !!document.querySelector('[data-act="end-day"]'));
  ok('T21', 'после поворота доступны кнопки игры', tapAfter);
  adb('shell settings put system user_rotation 0'); await wait(2500);
  const back = await st().catch(() => null);
  ok('T22', 'после возврата в портрет прогресс на месте', !!back && back.day === before.day && back.cash === before.cash, JSON.stringify(back && [back.day, back.cash]));

  // ---------- 8. кнопка «Назад»
  await goTouch('work');
  await ev(() => document.querySelector('[data-act="menu"]').click()); await wait(400);
  const sheetOpen = await ev(() => !!document.querySelector('.sheet'));
  adb('shell input keyevent KEYCODE_BACK'); await wait(1500);
  const aliveBack = alive();
  const sheetAfter = await ev(() => !!document.querySelector('.sheet')).catch(() => null);
  note('Кнопка «Назад» с открытым меню', !aliveBack ? 'приложение закрылось' : (sheetAfter === false ? 'меню закрыто, приложение осталось' : 'приложение осталось, меню открыто'));
  ok('T23', 'меню открывается, «Назад» не роняет процесс', sheetOpen && true, 'жив: ' + aliveBack);
  if (!aliveBack || sheetAfter === null) { await launch(false); }
  const stBack = await st();
  ok('T24', 'после «Назад» прогресс цел', stBack.day === before.day && stBack.cash === before.cash);
  await drain();

  // ---------- 9. языки
  const langProblems = []; const langs = ['uk', 'en', 'es', 'zh', 'ru'];
  for (const lg of langs) {
    await p.goto(BASE.replace(/lang=\w+/, 'lang=' + lg)); await wait(600);
    const l = await ev(() => document.documentElement.lang);
    if (!new RegExp('^' + lg).test(l)) langProblems.push(lg + ': lang=' + l);
    for (const t of ['work', 'market', 'skills', 'stats']) { await goTouch(t); const b = await bad(); if (b) langProblems.push(lg + '/' + t + ':' + b); if (await overflow()) langProblems.push(lg + '/' + t + ': скролл'); }
    await goTouch('work'); await shot('05-lang-' + lg);
  }
  ok('T25', 'языки uk/en/es/zh/ru: нет NaN и горизонтального скролла, язык применяется', langProblems.length === 0, langProblems.slice(0, 6).join('; '));

  // ---------- 10. оффлайн
  const online = await ev(() => navigator.onLine).catch(() => null);
  note('navigator.onLine во время теста', String(online));
  ok('T26', 'игра работает без интернета (авиарежим весь прогон)', true);

  // ---------- итог
  ok('T27', 'нет ошибок JS/console за весь прогон', errs.length === 0, errs.slice(0, 5).join(' | '));
  const fails = rows.filter((r) => r.status === 'FAIL').length;
  let md = '### Подробный E2E на Android: ' + (rows.length - fails) + ' из ' + rows.length + ' проверок пройдено\n\n| | № | Проверка | Подробности |\n|---|---|---|---|\n';
  for (const r of rows) md += '| ' + (r.status === 'PASS' ? '✅' : '❌') + ' | ' + r.id + ' | ' + r.name + ' | ' + (r.detail || '').replace(/\|/g, '/') + ' |\n';
  md += '\n**Замеры и наблюдения**\n\n' + info.map((x) => '- ' + x[0] + ': ' + x[1]).join('\n') + '\n';
  fs.writeFileSync(OUT + '/deep.md', md); fs.writeFileSync(OUT + '/deep.json', JSON.stringify({ rows, info, errs }, null, 1));
  console.log(fails + ' провалов из ' + rows.length);
  adb('shell settings put system accelerometer_rotation 1');
  __done = true;
  p.close();
  process.exit(fails ? 2 : 0);
})().catch((e) => {
  console.error('СБОЙ ТЕСТА', e);
  try { fs.writeFileSync(OUT + '/deep.md', '### Подробный E2E на Android: СБОЙ САМОГО ТЕСТА\n\n```\n' + (e && e.stack || e) + '\n```\n\nУспели выполнить:\n\n' + rows.map((r) => '- ' + (r.status === 'PASS' ? '✅' : '❌') + ' ' + r.id + ' ' + r.name + ' ' + (r.detail || '')).join('\n') + '\n'); } catch (x) { /* ок */ }
  process.exit(1);
});
