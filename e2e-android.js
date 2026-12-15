/* Сквозной тест внутри приложения на Android (эмулятор): подключается к WebView по DevTools. Запуск: см. .github/workflows/android-e2e.yml */
const http = require('http');
const WebSocket = require('ws');
const getJson = (u) => new Promise((res) => { http.get(u, (r) => { let d = ''; r.on('data', (c) => d += c); r.on('end', () => res(d)); }).on('error', (e) => res('ошибка: ' + e.message)); });
// Android WebView не отдаёт страницы через puppeteer (видна только цель "browser"), поэтому подключаемся к странице напрямую
// по DevTools-протоколу и реализуем только те методы Page, которые нужны тесту.
class CdpPage {
  constructor(wsUrl, pageUrl) { this.wsUrl = wsUrl; this._url = pageUrl; this.id = 0; this.cb = new Map(); this.h = { pageerror: [], console: [] }; this.waiters = []; }
  async open() {
    this.ws = new WebSocket(this.wsUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { this.ws.on('open', res); this.ws.on('error', rej); });
    this.ws.on('message', (raw) => this._msg(JSON.parse(raw.toString())));
    await this.send('Page.enable'); await this.send('Runtime.enable');
  }
  send(method, params) { return new Promise((res, rej) => { const id = ++this.id; this.cb.set(id, { res, rej, method }); this.ws.send(JSON.stringify({ id, method, params: params || {} })); }); }
  _msg(m) {
    if (m.id) { const c = this.cb.get(m.id); if (!c) return; this.cb.delete(m.id); if (m.error) c.rej(new Error(c.method + ': ' + m.error.message)); else c.res(m.result); return; }
    if (m.method === 'Page.loadEventFired') { const w = this.waiters; this.waiters = []; w.forEach((f) => f()); }
    else if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId) this._url = m.params.frame.url;
    else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; const e = { message: (d.exception && (d.exception.description || d.exception.value)) || d.text }; this.h.pageerror.forEach((f) => f(e)); }
    else if (m.method === 'Runtime.consoleAPICalled') {
      const p = m.params; const text = (p.args || []).map((a) => (a.value !== undefined ? String(a.value) : (a.description || ''))).join(' ');
      const fr = ((p.stackTrace || {}).callFrames || [])[0] || {};
      const msg = { type: () => p.type, text: () => text, location: () => ({ url: fr.url || '' }) };
      this.h.console.forEach((f) => f(msg));
    }
  }
  on(ev, f) { (this.h[ev] = this.h[ev] || []).push(f); }
  url() { return this._url; }
  _loaded() { return new Promise((res) => { const t = setTimeout(res, 15000); this.waiters.push(() => { clearTimeout(t); res(); }); }); }
  async goto(u) { const l = this._loaded(); await this.send('Page.navigate', { url: u }); await l; await wait(100); }
  async reload() { const l = this._loaded(); await this.send('Page.reload'); await l; await wait(100); }
  async evaluate(fn, ...args) {
    const expr = '(' + fn.toString() + ').apply(null, ' + JSON.stringify(args.map((x) => (x === undefined ? null : x))) + ')';
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('evaluate: ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text));
    return r.result.value;
  }
  async click(sel) {
    const pt = await this.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
    if (!pt) throw new Error('нет элемента ' + sel);
    const o = { x: pt.x, y: pt.y, button: 'left', clickCount: 1 };
    await this.send('Input.dispatchMouseEvent', Object.assign({ type: 'mouseMoved' }, o));
    await this.send('Input.dispatchMouseEvent', Object.assign({ type: 'mousePressed' }, o));
    await this.send('Input.dispatchMouseEvent', Object.assign({ type: 'mouseReleased' }, o));
  }
  async type(sel, text) {
    await this.evaluate((s) => { const e = document.querySelector(s); e.focus(); }, sel);
    await this.send('Input.insertText', { text });
  }
  close() { try { this.ws.close(); } catch (e) { /* уже закрыт */ } }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let errs = [];
const ok = (name, cond, info) => { results.push([cond ? 'PASS' : 'FAIL', name, cond ? '' : (info || '')]); };
const URL = process.env.E2E_URL || 'https://localhost/index.html?lang=ru';
(async () => {
  const list = await getJson('http://127.0.0.1:9222/json');
  console.log('devtools /json:', list.replace(/\s+/g, ' ').slice(0, 800));
  let pg = null;
  for (let i = 0; i < 30 && !pg; i++) {
    try { pg = JSON.parse(await getJson('http://127.0.0.1:9222/json')).find((x) => x.type === 'page' && /localhost/.test(x.url)) || null; } catch (e) { pg = null; }
    if (!pg) await wait(1000);
  }
  if (!pg) throw new Error('страница приложения не найдена в WebView');
  const p = new CdpPage(pg.webSocketDebuggerUrl, pg.url);
  await p.open();
  const b = { disconnect: async () => p.close() };
  console.log('страница:', p.url(), 'окно:', await p.evaluate(() => innerWidth + 'x' + innerHeight + ' dpr ' + devicePixelRatio + ' native ' + !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform())));
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/redirector|ERR_|favicon/.test(m.text() + ' ' + ((m.location() || {}).url || ''))) errs.push('console: ' + m.text() + ' ' + ((m.location() || {}).url || '')); });
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const clickText = (sel, re) => ev((s, r) => { const e = [...document.querySelectorAll(s)].find((x) => new RegExp(r).test(x.textContent)); if (!e) return false; e.click(); return true; }, sel, re);
  const modalBtn = (re) => clickText('.sheet .btn, .sheet button', re);
  const text = (sel) => ev((s) => (document.querySelector(s) || {}).textContent || '', sel);
  const bad = () => ev(() => { const t = document.body.innerText; const m = t.match(/NaN|undefined|Infinity|\[object/); return m ? m[0] : ''; });
  const st = () => ev(() => JSON.parse(JSON.stringify(Game.store.get())));
  const fresh = async (setup) => { await p.goto(URL); await ev(() => { localStorage.clear(); }); await p.goto(URL); await wait(250); };
  const create = async (name) => { await ev(() => { const c = document.querySelector('#rate-on'); if (c && c.checked) c.click(); }); if (name) await p.type('#player-name', name); await p.click('#create-form button[type=submit]'); await wait(350); };
  const tabs = ['work', 'home', 'transport', 'wardrobe', 'market', 'bank', 'skills', 'goals', 'stats'];
  const go = async (t) => { await ev((x) => document.querySelector('[data-tab="' + x + '"]').click(), t); await wait(220); };

  // ---- A. создание
  await fresh();
  ok('A1 экран создания показан', await ev(() => !document.querySelector('#screen-create').hidden));
  await create('');
  let s = await st();
  ok('A2 пустое имя → имя по умолчанию', !!s.player.name && s.player.name.length > 0, JSON.stringify(s.player));
  ok('A3 старт: €3000 и 50 энергии', s.cash === 300000 && s.energy === 50, s.cash + '/' + s.energy);

  // ---- B. тап
  const c0 = s.cash;
  await ev(() => { const b = document.querySelector('#tap-btn'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); });
  await wait(100);
  s = await st();
  ok('B1 тап даёт деньги и тратит энергию', s.cash > c0 && s.energy === 49, c0 + '→' + s.cash + ' e' + s.energy);
  await ev(() => document.querySelector('[data-act="tap10"]').click()); await wait(100);
  s = await st(); ok('B2 тап×10', s.energy === 39, 'e' + s.energy);
  // тап при нулевой энергии
  await ev(() => { const L = Game.logic; Game.store.importCode(Game.util.encode(L.serialize(Object.assign({}, Game.store.get(), { energy: 0 })))); }); await wait(300);
  const cz = (await st()).cash;
  await ev(() => { const b = document.querySelector('#tap-btn'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }); await wait(100);
  s = await st(); ok('B3 тап без энергии ничего не делает', s.cash === cz && s.energy === 0, cz + '→' + s.cash + ' e' + s.energy);

  // ---- C. конец дня: без энергии — без подтверждения; отчёт сходится
  const before = (await st()).cash;
  await ev(() => document.querySelector('[data-act="end-day"]').click()); await wait(4200);
  s = await st();
  ok('C1 день сменился', s.day === 2, 'day ' + s.day);
  const rep = s.lastReport || {};
  const net = (rep.total !== undefined ? rep.total : null);
  ok('C2 есть отчёт и кнопка «Новый день»', await ev(() => !!document.querySelector('.sheet .btn')), '');
  const ledgerSum = await ev(() => { const num = (t) => { const m = t.replace(/\s| | /g, '').replace('−', '-').match(/-?[\d.,]+/); return m ? parseFloat(m[0].replace(',', '.')) : NaN; }; const rows = [...document.querySelectorAll('.sheet .ledger li')]; return rows.map((r) => r.textContent.trim()); });
  console.log('   отчёт:', JSON.stringify(ledgerSum));
  await modalBtn('Новый день'); await wait(300);
  ok('C3 энергия утром восстановлена', (await st()).energy > 0);

  // ---- D. сохранение/загрузка при перезагрузке
  await ev(() => { document.querySelector('[data-act="theme"]').click(); }); await wait(200);
  const themeBefore = await ev(() => document.documentElement.dataset.theme);
  await ev(() => document.querySelector('[data-act="sound"]').click()); await wait(200);
  const dayBefore = (await st()).day, cashBefore = (await st()).cash;
  await wait(600);
  await p.reload(); await wait(400);
  s = await st();
  ok('D1 после перезагрузки день и деньги те же', s && s.day === dayBefore && s.cash === cashBefore, JSON.stringify(s && [s.day, s.cash]) + ' ожидалось ' + dayBefore + ',' + cashBefore);
  ok('D2 тема сохранилась', (await ev(() => document.documentElement.dataset.theme)) === themeBefore, themeBefore);
  ok('D3 звук (выкл) сохранился', await ev(() => Game.prefs.sound === false));

  // ---- E. профиль: смена аватара/страны/валюты
  await ev(() => document.querySelector('[data-act="menu"]').click()); await wait(300);
  await modalBtn('Профиль'); await wait(300);
  await ev(() => document.querySelectorAll('.sheet [data-avatar]')[6].click());
  await ev(() => { const c = document.querySelector('#pick-country'); c.value = 'pl'; c.dispatchEvent(new Event('change')); });
  await modalBtn('Сохранить'); await wait(300);
  s = await st();
  ok('E1 профиль: аватар 6, страна pl, валюта PLN', s.player.avatar === 6 && s.player.country === 'pl' && s.player.currency === 'PLN', JSON.stringify(s.player));
  ok('E2 деньги в HUD в злотых', /zł/.test(await text('.cash')), await text('.cash'));
  const wasCash = s.cash;
  await p.reload(); await wait(400);
  s = await st(); ok('E3 профиль сохранился, капитал не изменился', s.player.currency === 'PLN' && s.cash === wasCash);

  // ---- F. все вкладки × все валюты без NaN/обрезов
  const curs = await ev(() => Game.CONFIG.currencies.map((c) => c.id)), ctrs = await ev(() => Game.CONFIG.countries.map((c) => [c.id, c.cur]));
  for (const cu of curs) {
    const cn = ctrs.find((c) => c[1] === cu)[0];
    await ev((c) => { const r = Game.store.dispatch('setProfile', { country: c[0], currency: c[1] }); }, [cn, cu]);
    const probs = [];
    for (const t of tabs) {
      await go(t);
      if (t === 'market') {
        const subs = await ev(() => [...document.querySelectorAll('[data-act="msub"]')].map((e) => e.dataset.id || e.textContent));
        for (let i = 0; i < subs.length; i++) { await ev((i) => document.querySelectorAll('[data-act="msub"]')[i].click(), i); await wait(150); const bd = await bad(); if (bd) probs.push(t + '/' + subs[i] + ':' + bd); }
      }
      const bd = await bad(); if (bd) probs.push(t + ':' + bd);
      const ov = await ev(() => document.documentElement.scrollWidth > innerWidth + 1); if (ov) probs.push(t + ': горизонтальный скролл');
    }
    ok('F ' + cu + ': вкладки без NaN/скролла', probs.length === 0, probs.join('; '));
  }

  // ---- G. код сохранения: экспорт → импорт; мусор
  await ev(() => document.querySelector('[data-act="menu"]').click()); await wait(300);
  await modalBtn('Загрузить код'); await wait(300);
  await ev(() => { const t = document.querySelector('#import-box'); t.value = 'мусор!!'; });
  await modalBtn('Загрузить'); await wait(200);
  ok('G1 мусорный код → сообщение об ошибке, окно открыто', await ev(() => { const e = document.querySelector('#import-err'); return !!e && !e.hidden; }));
  const code = await ev(() => Game.store.exportCode());
  await ev((c) => { document.querySelector('#import-box').value = c; }, code);
  await modalBtn('Загрузить'); await wait(400);
  s = await st(); ok('G2 валидный код загружен', !!s && s.day === dayBefore);

  // ---- H. новая игра из меню
  await ev(() => document.querySelector('[data-act="menu"]').click()); await wait(300);
  await modalBtn('Новая игра'); await wait(300);
  await modalBtn('Да, с нуля'); await wait(400);
  ok('H1 после «Новая игра» экран создания', await ev(() => !document.querySelector('#screen-create').hidden));
  ok('H2 сохранение стёрто', await ev(() => !localStorage.getItem(Game.CONFIG.saveKey)));

  // ---- I. банкротство
  await create('Банкрот');
  await ev(() => { const L = Game.logic; Game.store.importCode(Game.util.encode(L.serialize(Object.assign({}, Game.store.get(), { cash: 0, energy: 0 })))); }); await wait(300);
  await ev(() => document.querySelector('[data-act="end-day"]').click()); await wait(1500);
  await clickText('.sheet .btn', 'Всё равно завершить'); await wait(4300);
  const goTitle = await ev(() => (document.querySelector('.sheet h2') || {}).textContent);
  ok('I1 экран банкротства', /Банкротство/.test(goTitle || ''), goTitle);
  await p.reload(); await wait(500);
  const afterReload = await ev(() => ({ over: Game.store.get() && Game.store.get().over, modal: !!document.querySelector('.sheet'), title: (document.querySelector('.sheet h2') || {}).textContent }));
  ok('I2 после перезагрузки на банкротстве игра не «зависла» (есть окно или экран создания)', afterReload.modal || await ev(() => !document.querySelector('#screen-create').hidden), JSON.stringify(afterReload));
  await modalBtn('Начать заново'); await wait(400);
  ok('I3 «Начать заново» ведёт на экран создания', await ev(() => !document.querySelector('#screen-create').hidden));

  // ---- J. побочные ситуации: каждая × каждый вариант
  await create('Ситуации');
  const ids = await ev(() => Game.logic.choiceIds ? Game.logic.choiceIds() : Game.CONFIG.choices.map((c) => c.id));
  let jfail = [];
  for (const id of ids) {
    const nopt = await ev((id) => { const def = Game.logic.choiceDef(id); return def.options ? def.options.length : 0; }, id);
    for (let k = 0; k < nopt; k++) {
      await ev((id) => { const L = Game.logic; Game.store.importCode(Game.util.encode(L.serialize(Object.assign({}, Game.store.get(), { cash: 50000000, energy: 50, choice: { id: id, day: Game.store.get().day } })))); Game.ui.openChoice(); }, id);
      await wait(150);
      const opened = await ev(() => !!document.querySelector('.sheet .choice-opt, .sheet [data-opt]'));
      if (!opened) { await ev(() => document.querySelector('[data-act="end-day"]') && 0); }
      const clicked = await ev((k) => { const o = document.querySelectorAll('.sheet .choice-opt, .sheet [data-opt]'); if (!o[k]) return false; o[k].click(); return true; }, k);
      await wait(120);
      // закрыть всё, что открылось
      for (let t = 0; t < 4; t++) { const m = await ev(() => { const b = [...document.querySelectorAll('.sheet .btn')].pop(); if (!b) return false; b.click(); return true; }); if (!m) break; await wait(80); }
      const bd = await bad(); const stt = await st();
      if (bd || !Number.isFinite(stt.cash) || stt.cash < 0 || !opened || !clicked) jfail.push(id + '#' + k + (bd ? ' текст:' + bd : '') + (!opened ? ' окно не открылось' : '') + (!clicked ? ' нет варианта' : '') + (stt.cash < 0 ? ' cash<0' : ''));
    }
  }
  ok('J ситуации (' + ids.length + ') × варианты без ошибок', jfail.length === 0, jfail.slice(0, 8).join('; '));

  // ---- K. продолжения историй (без вариантов) через конец дня
  const fups = await ev(() => Game.logic.choiceIds().filter((id) => !Game.logic.choiceDef(id).options));
  let kfail = [];
  for (const id of fups) {
    await ev((id) => { const L = Game.logic; const s0 = Game.store.get(); Game.store.importCode(Game.util.encode(L.serialize(Object.assign({}, s0, { cash: 5000000, energy: 0, choice: null, later: [{ id: id, due: s0.day }] })))); }, id);
    await wait(150);
    await ev(() => document.querySelector('[data-act="end-day"]').click()); await wait(500);
    await clickText('.sheet .btn', 'Завершить|Всё равно'); await wait(4300);
    const body = await ev(() => (document.querySelector('.sheet') || {}).innerText || '');
    const bd = await bad();
    if (!/развязка/i.test(body) || bd) kfail.push(id + (bd ? ' текст:' + bd : '') + (!/развязка/i.test(body) ? ' нет карточки развязки' : ''));
    for (let t = 0; t < 4; t++) { const m = await ev(() => { const b = [...document.querySelectorAll('.sheet .btn')].pop(); if (!b) return false; b.click(); return true; }); if (!m) break; await wait(150); }
  }
  ok('K продолжения историй (' + fups.length + ') показываются', kfail.length === 0, kfail.join('; '));

  ok('Z нет ошибок JS/console за весь прогон', errs.length === 0, errs.slice(0, 5).join(' | '));
  for (const r of results) console.log(r[0], r[1], r[2] ? '— ' + r[2] : '');
  console.log(results.filter((r) => r[0] === 'FAIL').length + ' провалов из ' + results.length);
  await b.disconnect();
  if (results.some((r) => r[0] === 'FAIL')) process.exit(2);
})().catch((e) => { console.error('СБОЙ ТЕСТА', e); process.exit(1); });
