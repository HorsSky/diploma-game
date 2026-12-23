/* Запуск: хранилище состояния, сохранение, настройки, старт. */
(function (root) {
  'use strict';
  const G = root.Game;
  const C = () => G.CONFIG;
  const L = G.logic;
  const U = G.util;

  // ---------- Настройки (звук, тема) ----------
  G.prefs = { sound: true, theme: null };
  function safeGet(key) {
    try { return root.localStorage.getItem(key); } catch (e) { return null; }
  }
  function safeSet(key, val) {
    try { root.localStorage.setItem(key, val); } catch (e) {}
  }
  function safeDel(key) {
    try { root.localStorage.removeItem(key); } catch (e) {}
  }
  G.savePrefs = () => safeSet(C().prefsKey, JSON.stringify(G.prefs));
  (function loadPrefs() {
    try {
      const p = JSON.parse(safeGet(C().prefsKey) || 'null');
      if (p && typeof p === 'object') G.prefs = Object.assign(G.prefs, p);
    } catch (e) {}
    if (G.prefs.theme === 'light' || G.prefs.theme === 'dark') root.document.documentElement.dataset.theme = G.prefs.theme;
    G.audio.setEnabled(G.prefs.sound !== false);
  })();

  // ---------- Хранилище ----------
  let state = null;
  let saveTimer = 0;
  const actions = {
    tap: (s, n) => L.tap(s, n),
    endDay: (s) => L.endDay(s),
    resolveChoice: (s, i) => L.resolveChoice(s, i),
    openDeposit: (s, kind, a) => L.openDeposit(s, kind, a),
    withdrawDeposit: (s, uid, a) => L.withdrawDeposit(s, uid, a),
    takeLoan: (s, a, term) => L.takeLoan(s, a, term),
    repayLoan: (s, uid, a) => L.repayLoan(s, uid, a),
    moveHousing: (s, id) => L.moveHousing(s, id),
    setFood: (s, id) => L.setFood(s, id),
    setTransport: (s, id) => L.setTransport(s, id),
    study: (s, id, n) => L.study(s, id, n),
    buyClothes: (s) => L.buyClothes(s),
    promote: (s) => L.promote(s),
    buyStock: (s, id, n) => L.buyStock(s, id, n),
    sellStock: (s, id, n) => L.sellStock(s, id, n),
    buyCar: (s, id) => L.buyCar(s, id),
    sellCar: (s) => L.sellCar(s),
    buyEstate: (s, id) => L.buyEstate(s, id),
    sellEstate: (s, id) => L.sellEstate(s, id),
    buyBiz: (s, id) => L.buyBiz(s, id),
    buyEstateMany: (s, id, n) => L.buyEstateMany(s, id, n),
    donate: (s, id) => L.donate(s, id),
    buyBizMany: (s, id, n) => L.buyBizMany(s, id, n),
    sellBiz: (s, id) => L.sellBiz(s, id),
    setProfile: (s, patch) => L.setProfile(s, patch),
    claimGoal: (s, id) => L.claimGoal(s, id),
    claimAllGoals: (s) => L.claimAllGoals(s),
  };

  function saveNow() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    if (state) safeSet(C().saveKey, L.serialize(state));
  }
  function scheduleSave() {
    if (!saveTimer) saveTimer = setTimeout(saveNow, 400);
  }

  const syncCurrency = () => G.setCurrency(state && state.player ? state.player.currency : null);
  const store = {
    get: () => state,
    dispatch(name) {
      const args = Array.prototype.slice.call(arguments, 1);
      const r = actions[name].apply(null, [state].concat(args));
      if (r && r.ok && r.state) {
        if (L.trackGoals) r.state = L.trackGoals(state, r.state, name, r); // счётчики для целей
        state = r.state;
        syncCurrency();
        scheduleSave();
        if (name === 'endDay' && G.lb) { G.lb.report(state); G.lb.track(state); G.lb.maybeReview(state); } // рейтинг игроков: только лучший результат; аналитика; просьба об оценке
        G.ui.refresh();
      }
      return r;
    },
    start(opts) {
      if (G.lb && G.lb.newRun) G.lb.newRun(); // каждая новая игра — отдельная строка рейтинга
      state = L.newGame(opts);
      syncCurrency();
      saveNow();
      G.ui.showGame();
      G.ui.toast(G.t('Первый рабочий день. Жми «Работать».'));
    },
    reset() {
      state = null;
      syncCurrency();
      clearTimeout(saveTimer);
      saveTimer = 0;
      safeDel(C().saveKey);
    },
    exportCode: () => U.encode(L.serialize(state)),
    importCode(code) {
      try {
        const s = L.deserialize(U.decode(code));
        if (!s) return false;
        state = s;
        syncCurrency();
        saveNow();
        G.ui.showGame();
        return true;
      } catch (e) {
        return false;
      }
    },
  };

  root.addEventListener('pagehide', saveNow);
  root.document.addEventListener('visibilitychange', () => { if (root.document.hidden) saveNow(); });

  // ---------- Старт ----------
  G.ui.init(store);
  const hot = root.claude && root.claude.hot;
  function start(data) {
    data = data || {};
    let s = null;
    if (data.save) s = L.deserialize(data.save);
    if (!s) s = L.deserialize(safeGet(C().saveKey));
    if (s) {
      state = s;
      syncCurrency();
      G.ui.showGame();
    } else {
      G.ui.showCreate();
    }
  }
  if (hot && hot.snapshot) hot.snapshot(() => (state ? { save: L.serialize(state) } : {}));
  if (hot && hot.ready) hot.ready(start);
  else start((hot && hot.data) || {});

  G.store = store;
})(typeof window !== 'undefined' ? window : globalThis);
