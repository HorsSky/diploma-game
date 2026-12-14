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
  let me = { id: '', on: true, net: 0, m1: 0, name: '' };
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

  function call(params) {
    const cfg = C().leaderboard;
    const q = Object.keys(params).map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&');
    const ctl = root.AbortController ? new root.AbortController() : null;
    const timer = setTimeout(() => { if (ctl) ctl.abort(); }, 15000);
    return root.fetch(cfg.url + '?' + q, ctl ? { signal: ctl.signal } : {})
      .then((r) => r.json())
      .then((r) => { clearTimeout(timer); return r; }, (e) => { clearTimeout(timer); throw e; });
  }

  function refreshUi() {
    if (G.ui && G.ui.currentTab && G.ui.currentTab() === 'stats') G.ui.refresh();
  }

  G.lb = {
    view: 'net', // net | fast | rich
    // Включён только на боевом адресе: тесты, локальный запуск и превью не засоряют таблицу
    enabled: () => {
      const cfg = C().leaderboard;
      if (!cfg || !cfg.url) return false;
      const host = root.location ? root.location.hostname : '';
      return !cfg.hosts || cfg.hosts.indexOf(host) >= 0;
    },
    isOn: () => me.on,
    status: () => status,
    data: () => data,

    // Результат игрока: вызывается в конце дня. Лишнего не шлёт: только если стало лучше.
    report(s, force) {
      if (!G.lb.enabled() || !me.on || !s || !s.player || !s.player.name) return;
      const net = L.netWorth(s);
      if (!(net > 0)) return;
      const h = (s.history || []).find((x) => x.net >= 100000000);
      const m1 = h ? h.day : 0;
      const name = s.player.name;
      const better = net > me.net || (m1 > 0 && (!me.m1 || m1 < me.m1)) || name !== me.name;
      if (!force && !better) return;
      const now = Date.now();
      if (!force && now - lastSend < 15000) return;
      lastSend = now;
      call({ action: 'submit', id: me.id, name, net, day: s.day, m1 })
        .then((r) => {
          if (!r || !r.ok) return;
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

    // Согласие на участие: при отказе запись игрока удаляется из таблицы
    setOn(v, s) {
      me.on = !!v;
      persist();
      if (!G.lb.enabled()) return;
      if (me.on) {
        G.lb.report(s, true);
      } else {
        me.net = 0; me.m1 = 0; me.name = '';
        persist();
        call({ action: 'remove', id: me.id }).then(() => { at = 0; }).catch(() => {});
      }
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
