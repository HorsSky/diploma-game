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
  let me = { id: '', aid: '', old: [], secBase: 0, on: true, net: 0, m1: 0, name: '', sec: 0, sent: 0, ses: 0, first: 0, ev: {}, reviewed: false };
  try {
    const p = JSON.parse(lsGet(KEY) || 'null');
    if (p && typeof p === 'object') me = Object.assign(me, p);
  } catch (e) {}
  const persist = () => lsSet(KEY, JSON.stringify(me));
  if (!/^[a-z0-9]{8,40}$/.test(me.id)) { me.id = newId(); persist(); }
  // aid: постоянный ключ аналитики (не меняется); id: ключ строки в рейтинге (у каждой новой игры свой); old: прежние id этого устройства
  if (!/^[a-z0-9]{8,40}$/.test(me.aid)) { me.aid = me.id; persist(); }
  if (!Array.isArray(me.old)) me.old = [];
  const relSec = () => Math.max(0, me.sec - (me.secBase || 0));
  // Первый запуск: у игроков из прежних версий (уже есть результат) события «старт» не шлём, отсчёт возвратов идёт с сегодняшнего дня
  if (!me.first) {
    me.first = Date.now();
    me.legacy = me.sent > 0 || me.net > 0;
    persist();
  }
  if (!me.ev || typeof me.ev !== 'object') me.ev = {};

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
      if (root.document.visibilityState === 'hidden' && me.on && relSec() - me.sent >= 30 && G.store && G.store.get) G.lb.report(G.store.get(), true, true);
    });
  }
  if (me.on) { me.ses = (me.ses || 0) + 1; persist(); }

  // Событие при запуске игры (возврат на 1-й, 3-й, 7-й... день, если игрок открыл игру, не дожидаясь конца дня)
  if (root.setTimeout) setTimeout(() => { try { if (G.store && G.store.get && G.lb) { const st = G.store.get(); if (st && st.player && st.player.name) G.lb.track(st); } } catch (e) {} }, 4000);

  function refreshUi() {
    if (G.ui && G.ui.currentTab && G.ui.currentTab() === 'stats') G.ui.refresh();
  }

  const pending = {};
  const platform = () => {
    const cap = root.Capacitor;
    try { return cap && typeof cap.getPlatform === 'function' ? cap.getPlatform() : 'web'; } catch (e) { return 'web'; }
  };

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
      const timeDue = relSec() - me.sent >= 120;
      if (!force && !better && !timeDue) return;
      const now = Date.now();
      if (!force && now - lastSend < 15000) return;
      lastSend = now;
      const secNow = Math.round(relSec());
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

    // Аналитика: анонимные события воронки (старт, возвраты на 1/3/7/14/30-й день, дни и капитал игры). Только при включённом участии
    // в рейтинге; ключ игрока тот же случайный id (на сервере хранится его необратимый хэш). Каждое событие шлётся один раз.
    track(s, extra) {
      if (!G.lb.enabled() || !me.on || !s) return;
      const a = C().analytics;
      if (!a || !a.on) return;
      const out = [];
      if (!me.legacy) out.push('start');
      const dayStart = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
      const diff = Math.round((dayStart(Date.now()) - dayStart(me.first)) / 86400000);
      if (a.returnDays.indexOf(diff) >= 0) out.push('d' + diff);
      (a.gameDays || []).forEach((d) => { if (s.day >= d) out.push('day_' + d); });
      const net = L.netWorth(s);
      (a.nets || []).forEach((n) => { if (net >= n[1]) out.push('net_' + n[0]); });
      if (extra) out.push(extra);
      out.forEach((ev) => {
        if (me.ev[ev] || pending[ev]) return;
        pending[ev] = true;
        call({ action: 'event', id: me.aid, ev, day: s.day || 0, net: Math.max(0, Math.round(net)), plat: platform(), ver: C().version || '', lang: typeof G.lang === 'string' ? G.lang : '' })
          .then((r) => { if (r && r.ok && r.ev === 1) { me.ev[ev] = 1; persist(); } })
          .catch(() => {})
          .then(() => { delete pending[ev]; });
      });
    },

    // Просьба об оценке: один раз, когда капитал впервые достиг порога. Только в приложении из магазина; системное окно Apple
    // само решает, показывать ли его (не чаще трёх раз в год), игроку это не мешает.
    maybeReview(s) {
      const r = C().review;
      if (!r || !r.on || me.reviewed || !s) return;
      const cap = root.Capacitor;
      if (!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform())) return;
      if (!(L.netWorth(s) >= r.atNet)) return;
      const plug = cap.Plugins && cap.Plugins.InAppReview;
      if (!plug || typeof plug.requestReview !== 'function') return;
      me.reviewed = true;
      persist();
      setTimeout(() => { try { plug.requestReview().catch(() => {}); } catch (e) {} G.lb.track(s, 'review_prompt'); }, r.delayMs || 2500);
    },

    // Новая игра = новая строка в рейтинге: прежний результат остаётся под старым ником, у новой игры свой id
    newRun() {
      if (!(me.sent > 0 || me.net > 0 || me.name)) { me.secBase = me.sec; me.sent = 0; persist(); return; } // ничего ещё не отправлялось: строку не создавали
      if (me.old.indexOf(me.id) < 0) me.old.push(me.id);
      if (me.old.length > 50) me.old = me.old.slice(-50);
      me.id = newId();
      me.net = 0; me.m1 = 0; me.name = ''; me.sent = 0; me.secBase = me.sec;
      persist();
      at = 0;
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
        const ids = [me.id, me.aid].concat(me.old).filter((x, i, a) => x && a.indexOf(x) === i);
        Promise.all(ids.map((x) => call({ action: 'remove', id: x }).catch(() => {}))).then(() => { at = 0; });
      }
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
