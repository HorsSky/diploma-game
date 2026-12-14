/* Мелкие помощники: форматирование денег, склонения, экранирование, кодирование сохранения. */
(function (root) {
  'use strict';
  const G = (root.Game = root.Game || {});
  const U = (G.util = {});

  // Валюта показа: меняется только знак валюты, суммы не пересчитываются (цены везде как в евро).
  let fx = { id: 'EUR', sym: '€', after: false };
  G.setCurrency = function (id) {
    const list = (G.CONFIG && G.CONFIG.currencies) || [];
    const c = list.find((x) => x.id === id) || list[0] || fx;
    fx = { id: c.id, sym: c.sym, after: !!c.after };
  };
  G.currencyNow = () => fx;
  const cur = (num) => (fx.after ? num + fx.sym : fx.sym + num);

  const groups = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

  // Деньги хранятся в центах (целые числа). opt.sign добавляет «+», opt.decimals всегда показывает копейки.
  U.money = function (cents, opt) {
    opt = opt || {};
    const v = Math.round(cents);
    const abs = Math.abs(v);
    const whole = opt.round ? Math.round(abs / 100) : Math.floor(abs / 100); // round: без копеек, для крупных сумм в тесном месте
    const frac = opt.round ? 0 : abs % 100;
    let s = groups(whole);
    if (frac || opt.decimals) s += '.' + String(frac).padStart(2, '0');
    const sign = v < 0 ? '−' : opt.sign && v > 0 ? '+' : '';
    return sign + cur(s);
  };

  // Крупные суммы: €1.25 млн, €3 млрд
  U.compact = function (cents) {
    const whole = cents / 100;
    const abs = Math.abs(whole);
    const trim = (x) => String(parseFloat(x.toFixed(2)));
    const sign = whole < 0 ? '−' : '';
    if (abs >= 1e12) return sign + cur(trim(abs / 1e12) + ' трлн');
    if (abs >= 1e9) return sign + cur(trim(abs / 1e9) + ' млрд');
    if (abs >= 1e6) return sign + cur(trim(abs / 1e6) + ' млн');
    return U.money(cents, { round: abs >= 1000 });
  };

  U.plural = function (n, forms) {
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b > 1 && b < 5) return forms[1];
    if (b === 1) return forms[0];
    return forms[2];
  };

  U.esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  U.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  U.clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // Текст по полу персонажа: gen(state, 'мужской вариант', 'женский вариант')
  U.gen = (s, m, f) => (s.player.gender === 'f' ? f : m);

  // Код сохранения для переноса между устройствами (base64 от JSON)
  U.encode = function (str) {
    return root.btoa(unescape(encodeURIComponent(str)));
  };
  U.decode = function (b64) {
    return decodeURIComponent(escape(root.atob(String(b64).replace(/\s+/g, ''))));
  };
})(typeof window !== 'undefined' ? window : globalThis);
