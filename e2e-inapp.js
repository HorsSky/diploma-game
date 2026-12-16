/* Самопроверка ВНУТРИ приложения на iOS (WKWebView в симуляторе iPhone/iPad). Подключается только в тестовой сборке
 * (node app-build.js www --e2e). Результаты уходят тремя путями: в консоль (строки «E2E|…»), на сервер-сборщик
 * http://127.0.0.1:8787 и на экран (итоговая плашка попадает на снимок экрана). Платформа определяется самим приложением. */
(function () {
  'use strict';
  var SS = window.sessionStorage;
  var KEY = 'e2e-state';
  var state;
  try { state = JSON.parse(SS.getItem(KEY) || 'null'); } catch (e) { state = null; }
  if (!state) state = { stage: 1, res: [], errs: [], monkey: null, info: null };
  var errs = state.errs;

  function save() { try { SS.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  function emit(o) {
    var line = 'E2E|' + JSON.stringify(o);
    try { console.log(line); } catch (e) {}
    try { fetch('http://127.0.0.1:8787/log', { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: line }).catch(function () {}); } catch (e) {}
  }
  window.addEventListener('error', function (e) { errs.push('error: ' + (e.message || e) + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno); save(); });
  window.addEventListener('unhandledrejection', function (e) { errs.push('rejection: ' + (e.reason && e.reason.message || e.reason)); save(); });
  var ce = console.error; console.error = function () { try { errs.push('console.error: ' + [].slice.call(arguments).join(' ').slice(0, 200)); save(); } catch (e) {} return ce.apply(console, arguments); };

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function ok(id, name, cond, info) { var r = { id: id, name: name, ok: !!cond, info: cond ? '' : String(info || '') }; state.res.push(r); emit({ t: 'check', id: id, name: name, ok: !!cond, info: r.info }); save(); }
  function G() { return window.Game; }
  function st() { return JSON.parse(JSON.stringify(G().store.get())); }
  function q(s) { return document.querySelector(s); }
  function bad() { var m = document.body.innerText.match(/NaN|undefined|Infinity|\[object/); return m ? m[0] : ''; }
  function click(sel) { var e = q(sel); if (!e) return false; e.click(); return true; }
  function clickText(sel, re) { var e = [].slice.call(document.querySelectorAll(sel)).find(function (x) { return new RegExp(re).test(x.textContent); }); if (!e) return false; e.click(); return true; }
  function pointerTap(el) {
    ['pointerdown', 'pointerup'].forEach(function (t) { el.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerType: 'touch', isPrimary: true })); });
  }
  var TABS = ['work', 'home', 'transport', 'wardrobe', 'market', 'bank', 'skills', 'goals', 'stats'];

  function probeChecks(prefix, where) {
    var r = window.LayoutProbe.run();
    var fails = [];
    if (r.overflowX) fails.push('горизонтальная прокрутка');
    if (r.overflowY) fails.push('прокрутка всей страницы');
    if (!r.navInside) fails.push('панель вкладок за экраном');
    if (!r.hudInside) fails.push('шапка за экраном');
    if (r.offscreen.length) fails.push('за краем: ' + r.offscreen.slice(0, 2).map(function (x) { return x.el; }).join(';'));
    if (r.smallFont.length) fails.push('шрифт поля < 16px');
    if (r.tiny.length) fails.push('кнопки < 28px: ' + r.tiny.slice(0, 2).map(function (x) { return x.el; }).join(';'));
    if (r.badText) fails.push('текст «' + r.badText + '»');
    // шапка не под вырезом/Dynamic Island
    var hud = q('#hud');
    if (hud && r.safe.top > 0) { var pt = parseFloat(getComputedStyle(hud).paddingTop) || 0; if (pt + 0.5 < r.safe.top) fails.push('шапка под вырезом: отступ ' + pt + ' < ' + r.safe.top); }
    return { r: r, fails: fails };
  }

  async function stage1() {
    try { localStorage.removeItem('e2e-done'); } catch (e) {}
    var info = {
      ua: navigator.userAgent, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, touchPoints: navigator.maxTouchPoints,
      platform: (window.Capacitor && Capacitor.getPlatform && Capacitor.getPlatform()) || 'web',
      native: !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()),
      origin: location.origin, safe: window.LayoutProbe.run().safe, audioSession: !!(navigator.audioSession),
      scale: window.visualViewport ? window.visualViewport.scale : 1, lang: navigator.language
    };
    state.info = info; emit({ t: 'info', info: info });
    ok('N01', 'приложение запущено как нативное iOS (Capacitor)', info.native && info.platform === 'ios', JSON.stringify({ n: info.native, p: info.platform }));
    ok('N02', 'страница из пакета приложения (capacitor://localhost)', /^capacitor:/.test(location.protocol) || /localhost/.test(location.host), location.origin);
    ok('N03', 'касания поддерживаются', info.touchPoints > 0, info.touchPoints);
    // экран создания персонажа
    if (q('#screen-create') && q('#screen-create').hidden) { // уже есть игра (не первый запуск): начинаем заново
      G().store.reset && G().store.reset();
      location.reload(); await wait(5000); return;
    }
    var pc = probeChecks('N04', 'create');
    ok('N04', 'экран создания: раскладка без ошибок', pc.fails.length === 0, pc.fails.join('; '));
    var c = q('#rate-on'); if (c && c.checked) c.click();
    var inp = q('#player-name'); inp.value = 'Тестер'; inp.dispatchEvent(new Event('input', { bubbles: true }));
    q('#create-form button[type=submit]').click();
    await wait(600);
    var s = st();
    ok('N05', 'старт игры: €3000 и 50 энергии', s.cash === 300000 && s.energy === 50, s.cash + '/' + s.energy);
    var c0 = s.cash;
    pointerTap(q('#tap-btn')); await wait(150);
    s = st(); ok('N06', 'тап по «Работать» даёт деньги и тратит энергию', s.cash > c0 && s.energy === 49, c0 + '→' + s.cash + ' e' + s.energy);
    // все вкладки + раскладка
    var tabFails = [], shotsIdx = 0;
    for (var i = 0; i < TABS.length; i++) {
      var t = TABS[i];
      var b = q('[data-tab="' + t + '"]'); if (!b) { tabFails.push(t + ': нет кнопки'); continue; }
      b.click(); await wait(350);
      var p = probeChecks('N07', t);
      if (p.fails.length) tabFails.push(t + ': ' + p.fails.join(', '));
      emit({ t: 'layout', tab: t, vw: p.r.vw, vh: p.r.vh, column: p.r.column, small: p.r.small.length, nav: p.r.nav, hud: p.r.hud });
    }
    ok('N07', 'все 9 вкладок открываются, раскладка без ошибок', tabFails.length === 0, tabFails.join(' | '));
    var smallTotal = window.LayoutProbe.run().small.length;
    emit({ t: 'note', text: 'мелких (<44pt) нажимаемых элементов на последнем экране: ' + smallTotal });
    click('[data-tab="work"]'); await wait(200);
    // меню и конец дня
    click('[data-act="menu"]'); await wait(450);
    try { await Promise.all(document.getAnimations().filter(function (a) { try { return isFinite(a.effect.getComputedTiming().endTime); } catch (e) { return false; } }).map(function (a) { return a.finished.catch(function () {}); })); } catch (e) {}
    await wait(150);
    var pm = probeChecks('N08', 'menu');
    ok('N08', 'окно меню: раскладка без ошибок', pm.fails.length === 0 && (!pm.r.sheet || pm.r.sheet.inside), pm.fails.join('; ') + ' окно: ' + JSON.stringify(pm.r.sheet));
    var last = [].slice.call(document.querySelectorAll('.sheet .btn')).pop(); if (last) last.click(); await wait(300);
    // энергия 0 → конец дня → отчёт → новый день
    G().store.importCode(G().util.encode(G().logic.serialize(Object.assign({}, G().store.get(), { energy: 0 })))); await wait(300);
    click('[data-act="end-day"]'); await wait(4500);
    s = st(); ok('N09', 'конец дня: день сменился, есть отчёт', s.day === 2 && !!q('.sheet .btn'), 'day ' + s.day);
    clickText('.sheet .btn', 'Новый день'); await wait(400);
    ok('N10', 'утром энергия восстановлена', st().energy > 0, st().energy);
    // сохраняемся и перезагружаем страницу
    state.expect = [st().day, st().cash]; state.stage = 2; save();
    await wait(700);
    location.reload();
  }

  // Monkey внутри страницы: случайные нажатия, свайпы, долгие нажатия по всему экрану.
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  async function monkey(n, seed) {
    var rnd = mulberry(seed), done = 0, healthFails = [], wipes = 0;
    var start = Date.now();
    for (var i = 0; i < n; i++) {
      var x = 2 + rnd() * (innerWidth - 4), y = 2 + rnd() * (innerHeight - 4), k = rnd();
      var el = document.elementFromPoint(x, y);
      if (el && !el.closest('a[href]:not([href^="#"])')) {
        if (k < 0.72) { pointerTap(el); try { el.click(); } catch (e) {} }
        else if (k < 0.82) { pointerTap(el); try { el.click(); el.click(); } catch (e) {} }
        else if (k < 0.92) { // свайп: прокрутка ближайшего прокручиваемого контейнера
          for (var n2 = el; n2 && n2 !== document.body; n2 = n2.parentElement) { if (n2.scrollHeight > n2.clientHeight + 2) { n2.scrollTop += (rnd() - 0.5) * 600; break; } }
        } else { el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', isPrimary: true })); await wait(300); el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', isPrimary: true })); }
      }
      done++;
      // экран создания (после «Новая игра») — создаём персонажа, чтобы Monkey не застрял
      if (i % 25 === 0 && q('#screen-create') && !q('#screen-create').hidden) { var c = q('#rate-on'); if (c && c.checked) c.click(); var f = q('#create-form button[type=submit]'); if (f) f.click(); wipes++; }
      if (i % 200 === 199) {
        var b = bad(); var s = null; try { s = G().store.get(); } catch (e) {}
        if (b) healthFails.push('шаг ' + i + ': текст «' + b + '»');
        if (s && (!isFinite(s.cash) || !isFinite(s.energy))) healthFails.push('шаг ' + i + ': не число cash/energy');
        emit({ t: 'monkey-progress', i: i + 1, of: n });
      }
      await wait(6);
    }
    return { events: done, secs: Math.round((Date.now() - start) / 1000), healthFails: healthFails, restarts: wipes };
  }

  async function stage2() {
    var s = st();
    ok('N11', 'после перезагрузки страницы день и деньги те же', s && state.expect && s.day === state.expect[0] && s.cash === state.expect[1], JSON.stringify([s && s.day, s && s.cash]) + ' ожидалось ' + JSON.stringify(state.expect));
    var p = probeChecks('N12', 'после перезагрузки');
    ok('N12', 'после перезагрузки раскладка без ошибок', p.fails.length === 0, p.fails.join('; '));
    emit({ t: 'monkey-start' });
    var m = await monkey(3000, 101);
    state.monkey = m;
    var errsBefore = errs.length;
    ok('N13', 'Monkey в приложении: ' + m.events + ' случайных событий за ' + m.secs + ' с, игра жива', m.healthFails.length === 0 && !!q('#app'), m.healthFails.slice(0, 3).join('; '));
    var fin = probeChecks('N14', 'после Monkey');
    ok('N14', 'после Monkey раскладка без ошибок', fin.fails.length === 0, fin.fails.join('; '));
    ok('N15', 'нет ошибок JS за весь прогон', errs.length === 0, errs.slice(0, 4).join(' | '));
    finish();
  }

  function finish() {
    var pass = state.res.filter(function (r) { return r.ok; }).length, fail = state.res.length - pass;
    emit({ t: 'summary', pass: pass, fail: fail, monkey: state.monkey, errs: errs.slice(0, 10) });
    var d = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#06202f;color:#e8f3ee;font:14px/1.4 -apple-system,monospace;padding:calc(env(safe-area-inset-top)+16px) 16px 16px;overflow:hidden;pointer-events:none;white-space:pre-wrap';
    d.textContent = 'E2E в приложении (' + (state.info && state.info.platform) + ', ' + (state.info && state.info.w + '×' + state.info.h) + ')\n' +
      (fail === 0 ? '✅ ВСЕ ПРОВЕРКИ ПРОЙДЕНЫ ' : '❌ ПРОВАЛОВ: ' + fail + ' ') + pass + '/' + state.res.length + '\n\n' +
      state.res.map(function (r) { return (r.ok ? '✓ ' : '✗ ') + r.id + ' ' + r.name + (r.ok ? '' : ' — ' + r.info); }).join('\n') +
      '\n\nMonkey: ' + (state.monkey ? state.monkey.events + ' событий, ' + state.monkey.secs + ' с' : '—');
    document.body.appendChild(d);
    try { localStorage.setItem('e2e-done', '1'); } catch (e) {}
    emit({ t: 'done' });
    console.log('E2E|DONE|' + JSON.stringify({ pass: pass, fail: fail }));
  }

  // повторный запуск после прогона: без проверок, только замер шапки и безопасной зоны, чтобы снять экран самой игры
  function mini() {
    var tries = 0;
    (function tick() {
      if (window.Game && G().store && window.LayoutProbe && q('#app') && !q('#screen-game').hidden) {
        setTimeout(function () {
          var r = window.LayoutProbe.run(), hud = q('#hud'), btn = q('#hud .iconbtn');
          var hb = hud && hud.getBoundingClientRect(), bb = btn && btn.getBoundingClientRect();
          emit({ t: 'mini', safe: r.safe, vw: r.vw, vh: r.vh, hud: hb && [Math.round(hb.top), Math.round(hb.bottom)], hudPadTop: hud && getComputedStyle(hud).paddingTop, btnTop: bb && Math.round(bb.top), column: r.column });
          console.log('E2E|MINI');
        }, 2500);
      } else if (++tries < 40) setTimeout(tick, 250);
    })();
  }

  function boot() {
    try { if (localStorage.getItem('e2e-done') === '1') { mini(); return; } } catch (e) {}
    var tries = 0;
    (function tick() {
      if (window.Game && G().store && window.LayoutProbe && q('#app') && (!q('#screen-create').hidden || !q('#screen-game').hidden)) {
        setTimeout(function () { (state.stage === 1 ? stage1() : stage2()).catch(function (e) { ok('N99', 'проверка не дошла до конца', false, e && e.message || e); finish(); }); }, 2200);
      } else if (++tries < 120) setTimeout(tick, 250);
      else { emit({ t: 'fatal', text: 'игра не загрузилась за 30 с' }); }
    })();
  }
  boot();
})();
