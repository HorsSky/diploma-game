/*
 * Рейтинг игроков: отправка результата и загрузка топа из Google Таблицы (Apps Script, см. server/Code.gs).
 * Без своего сервера. Адрес в config.js: leaderboard.url. Пустой адрес выключает рейтинг игроков.
 * Идентификатор игрока и согласие хранятся отдельно от сохранения игры, чтобы пережить «Начать заново».
 */
(function (root) {
  'use strict';
  const G = root.Game;
  const C = () => G.CONFIG;
  const L = G.logic;
  const KEY = 'zero-to-oligarch.lb';
  const lsGet = (k) => { try { return root.localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { root.localStorage.setItem(k, v); } catch (e) {} };

  function newId() {
    const a = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let s = '';
    try {
      const b = new Uint8Array(24);
      root.crypto.getRandomValues(b);
      for (let i = 0; i < b.length; i++) s += a[b[i] % 36];
    } catch (e) {
      for (let i = 0; i < 24; i++) s += a[Math.floor(Math.random() * 36)];
    }
    return s;
  }

  // me: id игрока, согласие на участие, лучшее из отправленного (чтобы не слать лишнего)
  let me = { id: '', on: true, net: 0, m1: 0, name: '', sec: 0, sent: 0, ses: 0 };
  try {
    const p = JSON.parse(lsGet(KEY) || 'null');
    if (p && typeof p === 'object') me = Object.assign(me, p);
  } catch (e) {}
  const persist = () => lsSet(KEY, JSON.stringify(me));
  if (!/^[a-z0-9]{8,40}$/.test(me.id)) { me.id = newId(); persist(); }

  let status = 'idle'; // idle | loading | ok | error
  let data = null;
  let at = 0;
  let lastSend = 0;

  function call(params, keepalive) {
    const cfg = C().leaderboard;
    const q = Object.keys(params).map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&');
    const ctl = root.AbortController ? new root.AbortController() : null;
    const timer = setTimeout(() => { if (ctl) ctl.abort(); }, 15000);
    const opt = ctl ? { signal: ctl.signal } : {};
    if (keepalive) opt.keepalive = true;
    return root.fetch(cfg.url + '?' + q, opt)
      .then((r) => r.json())
      .then((r) => { clearTimeout(timer); return r; }, (e) => { clearTimeout(timer); throw e; });
  }

  // Время в игре: считаются только секунды, пока вкладка открыта и игрок что-то нажимает (не дольше минуты тишины).
  // Показывать игроку это не нужно: цифры уходят в таблицу вместе с результатом.
  let lastAct = Date.now(), lastTick = Date.now();
  const touch = () => { lastAct = Date.now(); };
  const tick = () => {
    const now = Date.now();
    const dt = Math.min(now - lastTick, 10000);
    lastTick = now;
    const visible = !root.document || root.document.visibilityState !== 'hidden';
    if (me.on && visible && now - lastAct < 60000 && dt > 0) me.sec += dt / 1000;
  };
  if (root.document && root.addEventListener) {
    ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach((ev) => root.addEventListener(ev, touch, { passive: true }));
    setInterval(() => { tick(); persist(); }, 5000);
    root.document.addEventListener('visibilitychange', () => {
      tick(); persist();
      if (root.document.visibilityState === 'hidden' && me.on && me.sec - me.sent >= 30 && G.store && G.store.get) G.lb.report(G.store.get(), true, true);
    });
  }
  if (me.on) { me.ses = (me.ses || 0) + 1; persist(); }

  function refreshUi() {
    if (G.ui && G.ui.currentTab && G.ui.currentTab() === 'stats') G.ui.refresh();
  }

  G.lb = {
    view: 'net', // net | fast | rich
    // Включён только на боевом адресе: тесты, локальный запуск и превью не засоряют таблицу
    enabled: () => {
      const cfg = C().leaderboard;
      if (!cfg || !cfg.url) return false;
      // В приложении из магазина (Capacitor) рейтинг тоже включён: там адрес localhost, но это боевая версия
      const cap = root.Capacitor;
      if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) return true;
      const host = root.location ? root.location.hostname : '';
      return !cfg.hosts || cfg.hosts.indexOf(host) >= 0;
    },
    isOn: () => me.on,
    status: () => status,
    data: () => data,

    // Результат игрока: вызывается в конце дня. Лишнего не шлёт: только если стало лучше.
    report(s, force, keepalive) {
      if (!G.lb.enabled() || !me.on || !s || !s.player || !s.player.name) return;
      const net = L.netWorth(s);
      if (!(net > 0)) return;
      const h = (s.history || []).find((x) => x.net >= 100000000);
      const m1 = h ? h.day : 0;
      const name = s.player.name;
      if (G.nameProblem && G.nameProblem(name)) return; // недопустимый ник в рейтинг не отправляется
      const better = net > me.net || (m1 > 0 && (!me.m1 || m1 < me.m1)) || name !== me.name;
      tick();
      const timeDue = me.sec - me.sent >= 120;
      if (!force && !better && !timeDue) return;
      const now = Date.now();
      if (!force && now - lastSend < 15000) return;
      lastSend = now;
      const secNow = Math.round(me.sec);
      call({ action: 'submit', id: me.id, name, net, day: s.day, m1, sec: secNow, ses: me.ses || 1 }, keepalive)
        .then((r) => {
          if (!r || !r.ok) return;
          me.sent = Math.max(me.sent, secNow);
          me.net = Math.max(me.net, net);
          if (m1 && (!me.m1 || m1 < me.m1)) me.m1 = m1;
          me.name = name;
          persist();
          at = 0; // таблицу пора перечитать
        })
        .catch(() => {});
    },

    load(force) {
      if (!G.lb.enabled() || status === 'loading') return;
      const age = Date.now() - at;
      if (!force && status === 'ok' && age < (C().leaderboard.refreshMs || 120000)) return;
      if (!force && status === 'error' && age < 30000) return;
      status = 'loading';
      call({ action: 'top', id: me.id })
        .then((r) => { if (!r || !r.ok) throw new Error('bad'); data = r; status = 'ok'; })
        .catch(() => { status = 'error'; })
        .then(() => { at = Date.now(); refreshUi(); });
    },

    // Жалоба на ник из таблицы. Возвращает промис с кодом: ok | limit | member | error
    reportPlayer(ref) {
      if (!G.lb.enabled()) return Promise.resolve('error');
      return call({ action: 'report', id: me.id, ref })
        .then((r) => (r && r.ok ? 'ok' : (r && r.error === 'limit' ? 'limit' : (r && r.error === 'member' ? 'member' : 'error'))))
        .catch(() => 'error');
    },

    // Согласие на участие: при отказе запись игрока удаляется из таблицы
    setOn(v, s) {
      me.on = !!v;
      persist();
      if (!G.lb.enabled()) return;
      if (me.on) {
        G.lb.report(s, true);
      } else {
        me.net = 0; me.m1 = 0; me.name = ''; me.sent = 0;
        persist();
        call({ action: 'remove', id: me.id }).then(() => { at = 0; }).catch(() => {});
      }
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
