/* Интерфейс: рендер отделён от логики. Читает состояние из store и отправляет действия через store.dispatch. */
(function (root) {
  'use strict';
  const G = (root.Game = root.Game || {});
  const C = () => G.CONFIG;
  const L = G.logic;
  const U = G.util;
  const doc = root.document;
  const $ = (sel, el) => (el || doc).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || doc).querySelectorAll(sel));
  const esc = U.esc;
  const money = U.money;
  const DAYS = [G.t('день'), G.t('дня'), G.t('дней')];

  const TABS = [
    { id: 'work', name: G.t('Работа'), icon: 'work' },
    { id: 'home', name: G.t('Дом'), icon: 'home' },
    { id: 'transport', name: G.t('Транспорт'), icon: 'transport' },
    { id: 'wardrobe', name: G.t('Гардероб'), icon: 'wardrobe' },
    { id: 'market', name: G.t('Инвестиции'), icon: 'market' },
    { id: 'bank', name: G.t('Банк'), icon: 'bank' },
    { id: 'skills', name: G.t('Обучение'), icon: 'skills' },
    { id: 'goals', name: G.t('Цели'), icon: 'g_goals' },
    { id: 'stats', name: G.t('Статистика'), icon: 'stats' },
  ];

  let store = null;
  let tab = 'work';
  let hudKey = '';
  let workBuilt = false;
  let forecastKey = '';
  let ladderKey = '';
  // Смена языка перезагружает страницу: черновик создания персонажа переживает перезагрузку
  const readDraft = () => { try { return JSON.parse(root.sessionStorage.getItem('dg.draft') || 'null'); } catch (e) { return null; } };
  const newDraft = () => Object.assign({ name: '', avatar: 0, country: C().startCountry, currency: (C().countries.find((x) => x.id === C().startCountry) || {}).cur || 'EUR' }, readDraft() || {});
  let draft = newDraft();
  const modals = [];

  // ---------- Мелочи ----------
  const prefs = () => G.prefs || (G.prefs = { sound: true, theme: null });
  function isDark() {
    const t = doc.documentElement.dataset.theme;
    if (t) return t === 'dark';
    return !!(root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function setText(sel, text) {
    const el = $(sel);
    if (el && el.textContent !== text) el.textContent = text;
  }
  function buzz(ms) {
    try { if (root.navigator && root.navigator.vibrate) root.navigator.vibrate(ms); } catch (e) {}
  }
  function toast(text, kind) {
    const host = $('#toast-root');
    if (!host) return;
    const el = doc.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = text;
    host.appendChild(el);
    setTimeout(() => el.remove(), 2800);
  }
  function shake(el) {
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  // ---------- Модальные окна ----------
  function openModal(o) {
    const host = $('#modal-root');
    const wrap = doc.createElement('div');
    wrap.className = 'backdrop';
    wrap.innerHTML =
      '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">' +
      '<h2 id="sheet-title">' + esc(o.title) + '</h2><div class="sheet-body">' + (o.body || '') + '</div>' +
      '<div class="sheet-actions"></div></div>';
    const bar = $('.sheet-actions', wrap);
    const entry = { el: wrap, dismissible: o.dismissible !== false, close: null };
    const prevFocus = doc.activeElement;
    entry.close = function () {
      const i = modals.indexOf(entry);
      if (i >= 0) modals.splice(i, 1);
      wrap.remove();
      if (prevFocus && prevFocus.focus && doc.contains(prevFocus)) { try { prevFocus.focus({ preventScroll: true }); } catch (e) {} }
    };
    (o.actions || []).forEach((a) => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'btn ' + (a.kind || 'ghost');
      b.textContent = a.label;
      b.addEventListener('click', () => {
        const keep = a.onClick ? a.onClick(b, entry) === false : false;
        if (!keep) entry.close();
      });
      bar.appendChild(b);
    });
    if (entry.dismissible) wrap.addEventListener('click', (e) => { if (e.target === wrap) entry.close(); });
    host.appendChild(wrap);
    modals.push(entry);
    const first = $('.btn.primary, .btn.danger', bar) || $('.btn', bar);
    if (first) first.focus({ preventScroll: true });
    return entry;
  }
  function confirmModal(o, onOk) {
    return openModal({
      title: o.title,
      body: o.body,
      actions: [
        { label: o.cancel || G.t('Отмена'), kind: 'ghost' },
        { label: o.ok || G.t('Да'), kind: o.danger ? 'danger' : 'primary', onClick: () => { onOk(); } },
      ],
    });
  }

  // ---------- Выбор персонажа, страны и валюты (экран создания и окно профиля) ----------
  function pickersMarkup(d) {
    const cfg = C();
    const chars = cfg.characters.map((c, i) =>
      '<button type="button" class="av-pick" role="radio" data-avatar="' + i + '" aria-checked="' + (d.avatar === i) + '" aria-label="' + esc(c.name) + '">' +
      '<span class="av-face">' + G.avatar(i, 3, 64) + '</span><span class="av-name">' + esc(c.name) + '</span></button>').join('');
    const opt = (list, cur, label) => list.map((x) => '<option value="' + x.id + '"' + (x.id === cur ? ' selected' : '') + '>' + esc(label(x)) + '</option>').join('');
    const langs = G.LANGS.map((l) => '<option value="' + l.id + '"' + (l.id === G.lang ? ' selected' : '') + '>' + esc(l.name) + '</option>').join('');
    return (
      G.t('<label for="pick-lang">Язык</label><select id="pick-lang" class="select">') + langs + G.t('</select><label>Персонаж</label><div class="av-grid" role="radiogroup" aria-label="Персонаж">') + chars + G.t('</div><label for="pick-country">Страна</label><select id="pick-country" class="select">') + opt(cfg.countries, d.country, (x) => x.name) + G.t('</select><label for="pick-cur">Валюта</label><select id="pick-cur" class="select">') + opt(cfg.currencies, d.currency, (x) => x.name + ' (' + x.sym.trim() + ')') + G.t('</select><p class="hint">Валюта меняет только значок: цены везде как в евро.</p>')
    );
  }
  // onChange вызывается после каждого выбора; d обновляется на месте
  function bindPickers(root_, d, onChange) {
    $$('[data-avatar]', root_).forEach((b) => b.addEventListener('click', () => {
      d.avatar = Number(b.dataset.avatar);
      $$('[data-avatar]', root_).forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      G.audio.play('tick');
      onChange('avatar');
    }));
    const cs = $('#pick-country', root_), cu = $('#pick-cur', root_);
    cs.addEventListener('change', () => {
      d.country = cs.value;
      d.currency = C().countries.find((x) => x.id === d.country).cur;
      cu.value = d.currency;
      onChange('country');
    });
    cu.addEventListener('change', () => { d.currency = cu.value; onChange('currency'); });
    const lg = $('#pick-lang', root_);
    lg.addEventListener('change', () => { d.lang = lg.value; onChange('lang'); });
  }

  // ---------- Экран создания персонажа ----------
  function showCreate() {
    $('#screen-game').hidden = true;
    const el = $('#screen-create');
    el.hidden = false;
    const cfg = C();
    G.setCurrency(draft.currency);
    el.innerHTML =
      '<div class="create">' +
      '<div class="create-art" id="create-avatar">' + G.avatar(draft.avatar, 0, 132) + '</div>' +
      '<h1>' + esc(cfg.title) + G.t('</h1><p class="lead" id="create-lead"></p><form id="create-form" class="card form"><label for="player-name">Имя</label><input id="player-name" type="text" maxlength="18" autocomplete="off" autocapitalize="words" placeholder="Как тебя зовут?" value="') + esc(draft.name) + '">' +
      pickersMarkup(draft) +
      '<label class="rate-opt"><input type="checkbox" id="rate-on"' + (G.lb && G.lb.isOn() ? ' checked' : '') + '><span>' + G.t('Участвовать в рейтинге игроков. Другие увидят ник, капитал и день игры. Отключить можно в разделе «Банк».') + '</span></label>' +
      G.t('<button class="btn primary big" type="submit">Начать карьеру</button></form><p class="fine" id="create-fine"></p></div>');
    const text = () => {
      G.setCurrency(draft.currency);
      const ctry = cfg.countries.find((x) => x.id === draft.country);
      $('#create-lead').textContent = G.t('Диплом вручили вчера. Сегодня у тебя ') + money(cfg.startCash) + G.t(', комната в общежитии и очень большие планы.');
      $('#create-fine').textContent = G.tf('Цель: не обанкротиться и стать самым богатым человеком {c}.', { c: ctry.of });
    };
    text();
    const input = $('#player-name', el);
    input.addEventListener('input', () => { draft.name = input.value; });
    bindPickers(el, draft, (what) => {
      if (what === 'lang') {
        try { root.sessionStorage.setItem('dg.draft', JSON.stringify({ name: draft.name, avatar: draft.avatar, country: draft.country, currency: draft.currency })); } catch (e) {}
        G.setLang(draft.lang);
        return;
      }
      if (what === 'avatar') $('#create-avatar').innerHTML = G.avatar(draft.avatar, 0, 132);
      text();
    });
    $('#create-form', el).addEventListener('submit', (e) => {
      e.preventDefault();
      const bad = draft.name && draft.name.trim() && G.nameProblem ? G.nameProblem(draft.name) : '';
      if (bad) {
        G.audio.play('error');
        toast(bad === 'contact' ? G.t('В нике нельзя использовать ссылки, @ и номера телефонов.') : bad === 'empty' ? G.t('В нике должна быть хотя бы одна буква.') : G.t('Этот ник не подойдёт: в нём есть недопустимые слова. Выбери другой.'), 'warn');
        input.focus();
        return;
      }
      G.audio.play('buy');
      const rate = $('#rate-on', el);
      store.start({ name: draft.name, avatar: draft.avatar, country: draft.country, currency: draft.currency });
      if (rate && G.lb && rate.checked !== G.lb.isOn()) G.lb.setOn(rate.checked, store.get());
    });
  }

  // Профиль в меню: сменить персонажа, страну, валюту без потери прогресса
  function openProfile() {
    const s0 = store.get();
    const d = { avatar: s0.player.avatar, country: s0.player.country, currency: s0.player.currency, lang: G.lang };
    const entry = openModal({
      title: G.t('Профиль'),
      body: '<div class="form profile-form">' + pickersMarkup(d) + '</div>',
      actions: [
        { label: G.t('Отмена'), kind: 'ghost' },
        { label: G.t('Сохранить'), kind: 'primary', onClick: () => { const r = store.dispatch('setProfile', d); if (r && r.ok) { G.audio.play('buy'); hudKey = ''; forecastKey = ''; ladderKey = ''; G.ui.refresh(); if (d.lang && d.lang !== G.lang) G.setLang(d.lang); } } },
      ],
    });
    bindPickers(entry.el, d, () => {});
  }

  // ---------- Игра: каркас ----------
  function showGame() {
    $('#screen-create').hidden = true;
    $('#screen-create').innerHTML = '';
    try { root.sessionStorage.removeItem('dg.draft'); } catch (e) {}
    $('#screen-game').hidden = false;
    tab = 'work';
    hudKey = '';
    lastStatus = null;
    shownCash = null;
    workBuilt = false;
    buildNav();
    const s = store.get();
    updateHud(s);
    setTab('work', true);
    if (G.ui.afterRefresh) G.ui.afterRefresh(s);
    if (s.over === 'bankrupt') showGameOver();
    else if (s.choice) openChoice();
  }

  function buildNav() {
    $('#nav').innerHTML = TABS.map(
      (t, i) =>
        '<button class="tab" type="button" data-act="tab" data-tab="' + t.id + '" title="' + (i + 1) + '">' +
        '<span class="tab-ico">' + G.pic(t.icon, 30) + '<span class="tab-dot" aria-hidden="true"></span></span><span class="tab-name">' + t.name + '</span></button>'
    ).join('');
  }
  function updateNav() {
    const nav = $('#nav');
    $$('.tab', nav).forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
      if (on && nav.scrollTo) nav.scrollTo({ left: b.offsetLeft - (nav.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
    });
  }

  function setTab(id, force) {
    if (!force && id === tab) return;
    tab = id;
    updateNav();
    workBuilt = false;
    const view = $('#view');
    view.scrollTop = 0;
    view.classList.remove('enter');
    if (id === 'work') mountWork();
    else renderTab(store.get());
    void view.offsetWidth;
    view.classList.add('enter');
    setTimeout(() => view.classList.remove('enter'), 400);
    G.audio.play('tick');
  }

  // ---------- Шапка ----------
  function hudMarkup(s, st) {
    const snd = prefs().sound;
    return (
      '<div class="hud-top">' +
      '<div class="who"><div class="avatar">' + G.avatar(s.player.avatar, s.clothes, 44) + '</div>' +
      '<div class="who-text"><div class="who-name">' + esc(s.player.name) + '</div><span class="chip">' + esc(st.name) + '</span></div></div>' +
      '<div class="hud-actions">' +
      '<button class="iconbtn" type="button" data-act="sound" aria-label="' + (snd ? G.t('Выключить звук') : G.t('Включить звук')) + '" aria-pressed="' + snd + '">' + G.pic(snd ? 'sound' : 'mute', 30) + G.t('</button><button class="iconbtn" type="button" data-act="theme" aria-label="Сменить тему">') + G.pic(isDark() ? 'sun' : 'moon', 30) + G.t('</button><button class="iconbtn" type="button" data-act="menu" aria-label="Меню">') + G.pic('dots', 30) + G.t('</button></div></div><div class="hud-money"><div class="money-col"><div class="lbl">Наличные</div><div class="cash num" id="hud-cash"></div><div class="net-line">Капитал <b class="num" id="hud-net"></b></div></div><button class="end-day" id="end-day" type="button" data-act="end-day">') + G.pic('moon', 24) + '<span id="end-day-label"></span></button>' +
      '</div>' +
      '<div class="energy"><span class="energy-ico">' + G.pic('bolt', 20) + G.t('</span><div class="bar" role="img" aria-label="Энергия"><div class="fill" id="hud-fill"></div></div><b class="num" id="hud-energy"></b></div>')
    );
  }

  // Плавный счётчик наличных: цифры бегут к новому значению, зелёная или красная вспышка показывает знак изменения
  let shownCash = null, cashRaf = 0;
  const fmtCash = (c) => (c >= 1e9 ? U.compact(c) : money(c, { round: c >= 1e6 }));
  // Наличные всегда помещаются рядом с кнопкой «Завершить день»: шрифт уменьшается, а если и этого мало, сумма сокращается до млн/млрд
  function setCashText(el, c) {
    el.style.fontSize = '';
    el.textContent = fmtCash(c);
    const w = el.clientWidth;
    if (!w || el.scrollWidth <= w) return;
    const base = parseFloat(getComputedStyle(el).fontSize) || 30;
    const fit = Math.floor(base * w / el.scrollWidth * 10) / 10;
    if (fit >= 20) { el.style.fontSize = fit + 'px'; return; }
    el.textContent = U.compact(c);
    if (el.scrollWidth > w) el.style.fontSize = Math.max(18, Math.floor(base * w / el.scrollWidth * 10) / 10) + 'px';
  }
  function animateCash(target) {
    const el = $('#hud-cash');
    if (!el) return;
    if (shownCash === null || reduceMotion() || Math.abs(target - shownCash) < 2) { shownCash = target; setCashText(el, target); return; }
    const from = shownCash, delta = target - from, t0 = performance.now();
    el.classList.remove('flash-up', 'flash-down');
    void el.offsetWidth;
    el.classList.add(delta > 0 ? 'flash-up' : 'flash-down');
    cancelAnimationFrame(cashRaf);
    const dur = Math.min(700, 250 + Math.abs(delta) / Math.max(1, Math.abs(from)) * 900);
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      shownCash = Math.round(from + delta * e);
      const cur = $('#hud-cash');
      if (cur) setCashText(cur, shownCash);
      if (k < 1) cashRaf = requestAnimationFrame(step); else shownCash = target;
    };
    cashRaf = requestAnimationFrame(step);
  }
  // Ширина колонки меняется, когда меняется подпись кнопки «День N · Завершить» или размер экрана: сумма подгоняется заново
  const refitCash = () => { const el = $('#hud-cash'); if (el && shownCash !== null) setCashText(el, shownCash); };
  root.addEventListener('resize', refitCash);
  let cashObs = null;
  function watchCash() {
    const col = $('.money-col');
    if (!col || typeof ResizeObserver === 'undefined') return;
    if (cashObs) cashObs.disconnect();
    cashObs = new ResizeObserver(refitCash);
    cashObs.observe(col);
  }
  const reduceMotion = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // Новый статус: короткое поздравление
  let lastStatus = null;
  function checkStatus(st) {
    if (lastStatus && lastStatus !== st.id) { G.audio.play('levelup'); confetti(40); toast(G.t('Новый статус: ') + st.name); }
    lastStatus = st.id;
  }

  function updateHud(s) {
    const net = L.netWorth(s);
    const st = L.statusOf(net);
    checkStatus(st);
    const key = [s.player.name, s.player.avatar, s.player.currency, s.clothes, st.id, prefs().sound, isDark()].join('|');
    if (key !== hudKey) {
      hudKey = key;
      $('#hud').innerHTML = hudMarkup(s, st);
      shownCash = null;
      watchCash();
    }
    animateCash(s.cash);
    setText('#hud-net', U.compact(net));
    setText('#hud-energy', s.energy + ' / ' + s.energyMax);
    setText('#end-day-label', G.t('День ') + s.day + G.t(' · Завершить'));
    const fill = $('#hud-fill');
    if (fill) fill.style.width = (s.energyMax ? U.clamp((s.energy / s.energyMax) * 100, 0, 100) : 0) + '%';
    const btn = $('#end-day');
    if (btn) btn.classList.toggle('pulse', s.energy <= 0 && !s.over);
  }

  // ---------- Общий рендер ----------
  function refresh() {
    if ($('#screen-game').hidden) return;
    const s = store.get();
    updateHud(s);
    if (tab === 'work') updateWork(s);
    else renderTab(s);
    if (G.ui.afterRefresh) G.ui.afterRefresh(s); // значок и уведомления о готовых целях
  }

  function renderTab(s) {
    const view = $('#view');
    let html;
    if (tab === 'home') html = homeMarkup(s);
    else if (tab === 'transport') html = transportMarkup(s);
    else if (tab === 'wardrobe') html = wardrobeMarkup(s);
    else if (tab === 'skills') html = skillsMarkup(s);
    else if (tab === 'stats') html = statsMarkup(s);
    else if (tab === 'goals' && G.ui.goalsMarkup) html = G.ui.goalsMarkup(s);
    else if (tab === 'market' && G.ui.marketMarkup) html = G.ui.marketMarkup(s);
    else if (tab === 'bank' && G.ui.bankMarkup) html = G.ui.bankMarkup(s);
    else html = soonMarkup(tab);
    view.innerHTML = html;
  }

  // ---------- Работа ----------
  const skillName = (id) => C().skills.find((x) => x.id === id).name;
  const courseName = (id, fromLevel) => C().skills.find((x) => x.id === id).courses[fromLevel - 1];

  const reqChips = (reqs) => reqs.map((r) => {
    const label = r.key === 'clothes' ? G.t('Одежда: ') + C().clothes[r.need].name : skillName(r.key) + ' ' + (r.ok ? r.need : r.have + '/' + r.need);
    return '<span class="req ' + (r.ok ? 'ok' : '') + '">' + esc(label) + '</span>';
  }).join('');
  const tapText = (v) => money(v, { decimals: v % 100 !== 0 }) + G.t(' за тап');

  function ladderMarkup(s) {
    const cur = L.jobOf(s);
    const vs = L.vacancies(s);
    const upOk = vs.filter((v) => v.kind === 'up' && v.ok).length;
    const upAll = vs.filter((v) => v.kind === 'up').length;
    const sideOk = vs.filter((v) => v.kind === 'side' && v.ok).length;
    const rows = [];
    for (let t = 0; t <= L.maxTier(); t++) {
      const jobs = L.jobsOfTier(t);
      const isCur = t === cur.tier;
      const done = t < cur.tier;
      const isNext = t === cur.tier + 1;
      const lo = Math.min.apply(null, jobs.map(L.jobTap));
      const hi = Math.max.apply(null, jobs.map(L.jobTap));
      const range = lo === hi ? tapText(lo) : G.t('от ') + money(lo, { decimals: lo % 100 !== 0 }) + G.t(' до ') + tapText(hi);
      let names = jobs.map((j) => (isCur && j.id === cur.id ? '<b>' + esc(j.name) + '</b>' : esc(j.name))).join(' · ');
      let tags = '';
      if (isCur) tags = G.t('<span class="badge">Сейчас</span>');
      else if (done) tags = G.t('<span class="badge soft">Пройдено</span>');
      else if (isNext) tags = '<button class="btn ' + (upOk ? 'primary' : 'ghost') + ' small" type="button" data-act="vacancies">' + (upOk ? G.t('Вакансии: доступно ') + upOk + G.t(' из ') + upAll : G.t('Смотреть вакансии')) + '</button>';
      else tags = '<span class="lock">' + G.pic('lock', 16) + '</span>';
      rows.push(
        '<li class="rung' + (isCur ? ' current' : '') + (done ? ' done' : '') + (!isCur && !done && !isNext ? ' locked' : '') + G.t('"><div class="rung-main"><span class="eyebrow">Уровень ') + t + '</span><span class="num">' + range + '</span></div>' +
        '<div class="rung-names">' + names + '</div>' +
        '<div class="rung-tags">' + tags + '</div></li>'
      );
    }
    const hint = upAll && !upOk ? G.t('Недостающее закрывается во вкладках «Обучение» и «Гардероб».') : '';
    const side = sideOk ? G.t('<button class="btn ghost small" type="button" data-act="vacancies">Сменить профиль: доступно ') + sideOk + '</button>' : '';
    return G.t('<h3>Карьерная лестница</h3><ul class="ladder-list">') + rows.join('') + '</ul>' + side + (hint ? '<p class="hint">' + hint + '</p>' : '');
  }

  // Окно выбора вакансий: повышение и смена профиля
  function openVacancies() {
    const s = store.get();
    const cur = L.jobOf(s);
    const vs = L.vacancies(s);
    const card = (v) => {
      const j = v.job;
      const bonus = Math.round(j.bonus * 100);
      const diff = v.income - L.tapIncome(s);
      const cmp = v.kind === 'side' ? ' <span class="' + (diff >= 0 ? 'pos' : 'neg') + '">' + (diff >= 0 ? '+' : '−') + money(Math.abs(diff), { decimals: Math.abs(diff) % 100 !== 0 }) + G.t(' к текущему</span>') : '';
      return (
        '<div class="vac' + (v.ok ? '' : ' off') + '"><div class="vac-top"><b>' + esc(j.name) + '</b><span class="num">' + tapText(v.income) + '</span></div>' +
        '<p class="muted">' + esc(j.blurb) + G.t('</p><p class="hint">Профильный навык: ') + esc(skillName(j.skill)) + ' (' + L.skillLevel(s, j.skill) + '), +' + bonus + G.t('% за уровень') + (j.bonus >= 0.1 ? G.t(', сдельная вакансия: платит тем больше, чем выше навык') : '') + cmp + '</p>' +
        '<div class="reqs">' + reqChips(v.reqs) + '</div>' +
        '<button class="btn ' + (v.ok ? 'primary' : 'ghost is-off') + ' small" type="button" data-job="' + j.id + '"' + (v.ok ? '' : ' disabled') + '>' + (v.kind === 'up' ? G.t('Принять предложение') : G.t('Перейти')) + '</button></div>'
      );
    };
    const up = vs.filter((v) => v.kind === 'up');
    const side = vs.filter((v) => v.kind === 'side');
    const entry = openModal({
      title: up.length ? G.t('Вакансии') : G.t('Ты на вершине'),
      body:
        G.t('<p class="hint">Сейчас: ') + esc(cur.name) + ', ' + tapText(L.tapIncome(s)) + G.t('. Доходы ниже посчитаны под твои навыки.</p>') +
        (up.length ? G.t('<h4>Повышение</h4>') + up.map(card).join('') : G.t('<p class="lead-sm">Выше должностей нет. Дальше растёт только капитал.</p>')) +
        (side.length ? G.t('<h4>Тот же уровень, другой профиль</h4>') + side.map(card).join('') : ''),
      actions: [{ label: G.t('Закрыть'), kind: 'ghost' }],
    });
    $$('[data-job]:not([disabled])', entry.el).forEach((b) => b.addEventListener('click', () => {
      const r = store.dispatch('promote', b.dataset.job);
      if (!r || !r.ok) { G.audio.play('error'); return; }
      entry.close();
      G.audio.play('levelup');
      confetti(r.kind === 'up' ? 70 : 20);
      const gain = r.income - r.before;
      openModal({
        title: r.kind === 'up' ? G.t('Повышение!') : G.t('Новая работа'),
        body: G.t('<p class="lead">Теперь ты ') + esc(r.job.name.toLowerCase()) + G.t('. Доход за тап: <b>') + tapText(r.income) + '</b> (' + (gain >= 0 ? '+' : '−') + money(Math.abs(gain), { decimals: Math.abs(gain) % 100 !== 0 }) + ').</p><p class="muted">' + esc(r.job.blurb) + '</p>',
        actions: [{ label: G.t('Отлично'), kind: 'primary' }],
      });
    }));
  }

  function forecastMarkup(s) {
    const f = L.forecast(s);
    const inc = f.passive > 0 ? G.t('<li><span>Доход от активов, примерно</span><b class="num pos">') + money(f.passive, { sign: true }) + '</b></li>' : '';
    const rows = inc + f.bills.map((b) => '<li><span>' + esc(b.label) + '</span><b class="num neg">' + money(-b.amount) + '</b></li>').join('');
    const warn = f.shortfall > 0
      ? (f.rescue
          ? G.t('<div class="alert">Вечером не хватит ') + money(f.shortfall) + G.t('. Придётся продать часть имущества, это дешевле банкротства.</div>')
          : G.t('<div class="alert">Вечером не хватит ') + money(f.shortfall) + G.t('. Заработай ещё или урежь расходы, иначе это банкротство.</div>'))
      : '';
    return (
      G.t('<h3>Вечером спишется</h3><ul class="ledger">') +
      (rows || G.t('<li class="muted"><span>Сегодня ничего. Можно выдохнуть.</span></li>')) +
      '</ul>' +
      (f.bills.length ? G.t('<div class="ledger-total"><span>Расходы за вечер</span><b class="num">') + money(-f.total) + '</b></div>' : '') +
      warn +
      G.t('<p class="hint">Утром энергии будет: <b>') + f.energy.total + '</b></p>'
    );
  }

  function mountWork() {
    const s = store.get();
    $('#view').innerHTML =
      G.t('<div class="scene-wrap" id="scene"></div><section class="card job"><div class="job-head"><div><div class="eyebrow">Должность</div><div class="job-title" id="job-name"></div></div><div class="job-rate num" id="job-rate"></div></div><p class="muted" id="job-blurb"></p></section><section class="tap-zone" id="tap-zone"><button class="tap-btn" id="tap-btn" type="button" aria-label="Работать"><span class="tap-label" id="tap-label">Работать</span><span class="tap-sub num" id="tap-sub"></span></button><div class="tap-note" id="tap-note"></div><div class="tap-flavor" id="tap-flavor"></div><button class="btn ghost" id="tap-batch" type="button" data-act="tap10">×') + C().batchTaps + G.t(' тапов сразу</button></section><section class="card" id="forecast"></section><section class="card" id="ladder"></section>');
    workBuilt = true;
    forecastKey = '';
    ladderKey = '';
    bindTap();
    setFlavor(s);
    updateWork(s);
  }

  function updateWork(s) {
    if (!workBuilt) return mountWork();
    const job = L.jobOf(s);
    const inc = L.tapIncome(s);
    const can = s.energy > 0 && !s.over;
    const sk = job.tier + '|' + isDark();
    const sc = $('#scene');
    if (sc && sc.dataset.k !== sk) { sc.dataset.k = sk; sc.innerHTML = G.art.scene(job.tier, L.maxTier(), isDark()); }
    setText('#job-name', job.name);
    setText('#job-rate', money(inc, { decimals: inc % 100 !== 0 }) + G.t(' за тап'));
    setText('#job-blurb', job.blurb);
    const btn = $('#tap-btn');
    btn.classList.toggle('is-empty', !can);
    btn.setAttribute('aria-disabled', String(!can));
    setText('#tap-label', can ? G.t('Работать') : G.t('Нет сил'));
    setText('#tap-sub', can ? money(inc, { sign: true, decimals: inc % 100 !== 0 }) : G.t('Завершай день'));
    setText('#tap-note', s.over ? '' : G.t('Энергии осталось: ') + s.energy + G.t(' из ') + s.energyMax + (s.sick ? G.t(' · простуда') : ''));
    const batch = $('#tap-batch');
    batch.classList.toggle('is-off', !can);
    const fc = L.forecast(s);
    const fk = JSON.stringify([fc.bills.map((b) => b.amount), fc.shortfall > 0, fc.rescue, fc.passive, s.day, s.housing, s.food, s.transport]);
    if (fk !== forecastKey) { forecastKey = fk; $('#forecast').innerHTML = forecastMarkup(s); }
    const lk = [s.job, s.clothes, JSON.stringify(s.skills)].join('|');
    if (lk !== ladderKey) { ladderKey = lk; $('#ladder').innerHTML = ladderMarkup(s); }
  }

  function setFlavor(s) {
    const t = C().texts.flavor;
    setText('#tap-flavor', U.pick(t[s.job] || t._default));
  }

  // Тапы: нажатие, удержание, пробел
  let holdDelay = 0;
  let holdTimer = 0;
  let lastX = 0;
  let lastY = 0;
  function stopHold() {
    clearTimeout(holdDelay);
    clearInterval(holdTimer);
    holdDelay = holdTimer = 0;
  }
  function bindTap() {
    const btn = $('#tap-btn');
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    btn.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      e.preventDefault();
      try { btn.setPointerCapture(e.pointerId); } catch (err) {}
      lastX = e.clientX;
      lastY = e.clientY;
      doTap(lastX, lastY, 1);
      stopHold();
      holdDelay = setTimeout(() => {
        holdTimer = setInterval(() => doTap(lastX, lastY, 1), C().holdRepeatMs);
      }, C().holdStartMs);
    });
    btn.addEventListener('pointermove', (e) => { lastX = e.clientX; lastY = e.clientY; });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => btn.addEventListener(ev, stopHold));
    // Если палец или курсор «потерялся» (свернули приложение, сменили вкладку), автоповтор останавливается
    root.addEventListener('blur', stopHold);
    doc.addEventListener('visibilitychange', () => { if (doc.hidden) stopHold(); });
    doc.addEventListener('pointerup', stopHold, true);
    doc.addEventListener('pointercancel', stopHold, true);
  }

  function doTap(x, y, n) {
    if (!$('#tap-btn') || modals.length) { stopHold(); return; } // кнопка исчезла или открыто окно: удержание не должно «залипать»
    const r = store.dispatch('tap', n);
    if (!r.ok) {
      stopHold();
      if (r.reason === 'no-energy') {
        G.audio.play('error');
        shake($('#tap-btn'));
        toast(G.t('Сил больше нет. Пора завершать день.'), 'warn');
      }
      return;
    }
    G.audio.play('tap');
    buzz(8);
    floatText(money(r.gained, { sign: true, decimals: r.gained % 100 !== 0 }), x, y);
    const btn = $('#tap-btn');
    if (btn) { btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
    const s = store.get();
    if (s.stats.taps % 7 === 0) setFlavor(s);
  }

  function floatText(text, x, y) {
    const zone = $('#tap-zone');
    if (!zone) return;
    const r = zone.getBoundingClientRect();
    const el = doc.createElement('span');
    el.className = 'float';
    el.textContent = text;
    el.style.left = x - r.left + (Math.random() * 24 - 12) + 'px';
    el.style.top = y - r.top - 10 + 'px';
    zone.appendChild(el);
    const kill = () => el.remove();
    el.addEventListener('animationend', kill);
    setTimeout(kill, 1000);
    const list = zone.getElementsByClassName('float');
    while (list.length > 14) list[0].remove();
  }

  // ---------- Дом и питание ----------
  function energyCard(s) {
    const p = L.forecast(s).energy;
    const parts = [G.t('жильё ') + p.base];
    if (p.food) parts.push(G.t('еда +') + p.food);
    if (p.endurance) parts.push(G.t('выносливость +') + p.endurance);
    if (p.unfedLoss) parts.push(G.t('голод −') + p.unfedLoss);
    parts.push(G.t('дорога −') + p.commute);
    if (p.comfort) parts.push(G.t('комфорт машины +') + p.comfort);
    return (
      G.t('<section class="card energy-card"><div class="eyebrow">Завтра утром</div><div class="big num">') + p.total + G.t(' <small>энергии</small></div><div class="muted">') + parts.join(' · ') + '</div></section>'
    );
  }

  function homeMarkup(s) {
    const housing = C().housing.map((h) => {
      const cur = h.id === s.housing;
      return (
        '<article class="opt' + (cur ? ' selected' : '') + '">' +
        '<div class="opt-art">' + G.housingArt(h.id) + '</div>' +
        '<div class="opt-main"><h3>' + esc(h.name) + '</h3><p>' + esc(h.blurb) + '</p>' +
        '<div class="tags"><span class="tag">' + money(L.rentOf(s, h)) + G.t(' в день</span><span class="tag energy">') + G.pic('bolt', 16) + h.energy + G.t(' энергии</span></div></div><div class="opt-side">') + (cur ? G.t('<span class="badge">Живёшь здесь</span>') : '<button class="btn ghost small" type="button" data-act="move" data-id="' + h.id + G.t('">Переехать</button>')) + '</div>' +
        '</article>'
      );
    }).join('');
    const curE = L.energyParts({ ...s, sick: false }, L.foodOf(s).id !== 'none').total;
    const sickTag = (m) => (m >= 2 ? G.t('Простуда: намного чаще') : m > 1 ? G.t('Простуда: чаще') : m >= 0.7 ? G.t('Простуда: как обычно') : m >= 0.4 ? G.t('Простуда: реже') : G.t('Простуда: намного реже'));
    const foods = C().foods.map((f) => {
      const e = L.energyParts({ ...s, food: f.id, sick: false }, f.id !== 'none').total;
      const d = e - curE;
      const cls = f.sickMult > 1 ? 'tag bad' : f.sickMult < 1 ? 'tag good' : 'tag';
      return (
        '<button class="opt choice food' + (f.id === s.food ? ' selected' : '') + '" type="button" data-act="food" data-id="' + f.id + '" aria-pressed="' + (f.id === s.food) + '">' +
        '<div class="opt-main"><h3>' + esc(f.name) + '</h3><p>' + esc(f.blurb) + '</p>' +
        '<div class="tags"><span class="tag energy">' + G.pic('bolt', 16) + G.t('Утром ') + e + (f.id !== s.food && d !== 0 ? ' (' + (d > 0 ? '+' : '−') + Math.abs(d) + ')' : '') + '</span>' +
        '<span class="' + cls + '">' + sickTag(f.sickMult) + '</span></div></div>' +
        '<div class="opt-price num">' + (f.cost ? money(f.cost) + G.t('<small> в день</small>') : G.t('бесплатно')) + '</div></button>'
      );
    }).join('');
    return (
      energyCard(s) +
      G.t('<h2 class="section">Жильё</h2>') + housing +
      G.t('<h2 class="section">Питание</h2>') + foods
    );
  }

  function transportMarkup(s) {
    const opts = C().transports.map((t) => {
      const sel = t.id === s.transport;
      const locked = L.transportLocked(s, t);
      const cost = L.transportCost(s, t);
      const car = t.id === 'car' && s.car ? L.carDef(s.car.id) : null;
      const blurb = car ? car.blurb + (car.comfort ? G.t(' Добавляет ') + car.comfort + G.t(' энергии по утрам.') : '') : t.blurb;
      return (
        '<button class="opt choice' + (sel ? ' selected' : '') + (locked ? ' is-locked' : '') + '" type="button" data-act="transport" data-id="' + t.id + '" aria-pressed="' + sel + '"' + (locked ? ' aria-disabled="true"' : '') + '>' +
        '<div class="opt-art">' + G.transportArt(t.id) + '</div>' +
        '<div class="opt-main"><h3>' + esc(L.transportName(s, t)) + (locked ? ' ' + G.pic('lock', 16) : '') + '</h3><p>' + esc(blurb) + '</p>' +
        '<div class="tags"><span class="tag">' + (cost ? money(cost) + G.t(' в день') : G.t('бесплатно')) + '</span>' +
        '<span class="tag energy">' + G.pic('bolt', 16) + '−' + t.energy + G.t(' на дорогу</span></div></div></button>')
      );
    }).join('');
    return (
      energyCard(s) + G.t('<h2 class="section">Как добираешься на работу</h2>') + opts +
      (G.ui.carsMarkup ? G.t('<h2 class="section">Автосалон</h2>') + G.ui.carsMarkup(s) : '')
    );
  }

  // ---------- Гардероб ----------
  function wardrobeMarkup(s) {
    const cl = C().clothes;
    const unlocks = (lvl) => {
      const names = C().jobs.filter((j) => j.req.clothes === lvl).map((j) => j.name);
      return names.length > 3 ? names.slice(0, 3).concat([G.tf('ещё {n}', { n: names.length - 3 })]) : names;
    };
    const rows = cl.map((c) => {
      const cur = c.level === s.clothes;
      const past = c.level < s.clothes;
      const next = c.level === s.clothes + 1;
      const un = unlocks(c.level);
      let side;
      if (cur) side = G.t('<span class="badge">Надето</span>');
      else if (past) side = G.t('<span class="muted">Было</span>');
      else if (next) side = '<button class="btn ' + (s.cash >= c.cost ? 'primary' : 'ghost') + G.t(' small" type="button" data-act="buy-clothes">Купить за ') + money(c.cost) + '</button>';
      else side = '<span class="lock-line">' + G.pic('lock', 16) + G.t('Сначала предыдущий уровень</span>');
      return (
        '<article class="opt' + (cur ? ' selected' : '') + (past ? ' is-past' : '') + '">' +
        '<div class="opt-art"><span class="mini-avatar">' + (G.pic2('ou' + c.level, 56, 'outfit-img') || G.avatar(s.player.avatar, c.level, 56)) + '</span></div>' +
        '<div class="opt-main"><h3>' + esc(c.name) + '</h3>' +
        '<p>' + (un.length ? G.t('Открывает должность: ') + esc(un.join(', ')) : G.t('С этого все начинают.')) + '</p>' +
        '<div class="tags"><span class="tag">' + (c.cost ? money(c.cost) : G.t('бесплатно')) + '</span></div></div>' +
        '<div class="opt-side">' + side + '</div></article>'
      );
    }).join('');
    return (
      '<section class="card outfit"><div class="outfit-art">' + (G.pic2('ou' + s.clothes, 96, 'outfit-img') || G.avatar(s.player.avatar, s.clothes, 96)) + G.t('</div><div><div class="eyebrow">Сейчас на тебе</div><div class="big">') + esc(cl[s.clothes].name) + G.t('</div><p class="muted">Одежда открывает должности и дорогие сделки. Улучшать её нужно по порядку.</p></div></section><h2 class="section">Уровни одежды</h2>') + rows
    );
  }

  // ---------- Навыки ----------
  function skillsMarkup(s) {
    const job = L.jobOf(s);
    const max = C().skillMaxLevel;
    const cards = C().skills.map((sk) => {
      const lvl = L.skillLevel(s, sk.id);
      const need = lvl < max ? L.skillNeed(sk.id, lvl) : null;
      const prog = s.skillProgress[sk.id] || 0;
      const pct = need ? Math.round((prog / need.energy) * 100) : 100;
      const restE = need ? need.energy - prog : 0;
      const restC = need ? need.cost - Math.round((need.cost * prog) / need.energy) : 0;
      const tags = [];
      const pk = C().perks;
      if (job.skill === sk.id) tags.push(G.t('<span class="tag">Профильный на твоей работе: +') + Math.round(job.bonus * 100) + G.t('% за уровень</span>'));
      if (sk.id === 'education') tags.push(G.t('<span class="tag">Доход за тап на любой работе +') + Math.round(pk.educationIncome * 100 * (lvl - 1)) + '%</span>');
      if (sk.id === 'communication') tags.push(G.t('<span class="tag">Доход за тап на любой работе +') + Math.round(pk.communicationIncome * 100 * (lvl - 1)) + '%</span>');
      if (sk.id === 'finance') tags.push(G.t('<span class="tag">Ежедневные счета −') + Math.round(pk.financeBills * 100 * (lvl - 1)) + '%</span>');
      if (sk.id === 'trading') tags.push(G.t('<span class="tag">Аренда недвижимости +') + Math.round(pk.tradingRent * 100 * (lvl - 1)) + '%</span>');
      if (sk.id === 'endurance') tags.push(G.t('<span class="tag good">Простуда реже на ') + Math.round(pk.enduranceSick * 100 * (lvl - 1)) + '%</span>');
      if (sk.id === 'finance') tags.push(G.t('<span class="tag">Комиссия на бирже ') + (L.stockFee(s) * 100).toFixed(1).replace(/\.0$/, '') + '%</span>');
      if (sk.id === 'trading') tags.push(G.t('<span class="tag">Комиссия при продаже имущества ') + (L.sellFee(s) * 100).toFixed(1).replace(/\.0$/, '') + '%</span>');
      if (sk.id === 'business') tags.push(G.t('<span class="tag">Прибыль бизнеса +') + Math.round(C().market.business.profitPerLevel * 100 * (L.skillLevel(s, 'business') - 1)) + '%</span>');
      if (sk.id === 'endurance') tags.push('<span class="tag energy">' + G.pic('bolt', 16) + '+' + C().enduranceEnergyPerLevel + G.t(' энергии за уровень</span>'));
      // что откроется дальше: ближайшие по уровню вакансии и рынки
      const nextJobs = C().jobs.filter((j) => (j.req[sk.id] || 0) > lvl).sort((a, b) => a.req[sk.id] - b.req[sk.id] || a.tier - b.tier);
      const jobNames = nextJobs.slice(0, 2).map((j) => j.name + ' (' + j.req[sk.id] + ')').concat(nextJobs.length > 2 ? [G.tf('ещё вакансий: {n}', { n: nextJobs.length - 2 })] : []);
      const unlocks = jobNames.concat(L.marketUnlocks(sk.id).filter((x) => x.level > lvl).slice(0, 2).map((x) => x.name + ' (' + x.level + ')'));
      const nowName = lvl <= 1 ? sk.start : sk.courses[lvl - 2];
      const nextName = need ? sk.courses[lvl - 1] : null;
      let action;
      if (sk.soon) action = '<span class="lock-line">' + G.pic('lock', 16) + G.t('Откроется позже</span>');
      else if (!need) action = G.t('<span class="badge">Высшая ступень</span>');
      else {
        action =
          '<div class="study-row"><button class="btn ghost small' + (s.energy <= 0 ? ' is-off' : '') + '" type="button" data-act="study" data-skill="' + sk.id + G.t('" data-n="10">Занятие: 10 энергии</button><button class="btn primary small') + (s.energy <= 0 ? ' is-off' : '') + '" type="button" data-act="study" data-skill="' + sk.id + G.t('" data-n="max">Учиться на все силы</button></div>');
      }
      return (
        '<article class="skill' + (sk.soon ? ' is-locked' : '') + '">' +
        '<div class="skill-head"><h3>' + esc(sk.name) + G.t('</h3><span class="level num">Ур. ') + lvl + G.t(' из ') + max + '</span></div>' +
        '<p class="muted">' + esc(sk.blurb) + G.t('</p><div class="course-now"><span class="eyebrow">Пройдено</span><b>') + esc(nowName) + '</b></div>' +
        (unlocks.length ? G.t('<p class="hint">Нужен для: ') + esc(unlocks.join(', ')) + '</p>' : '') +
        (tags.length ? '<div class="tags">' + tags.join('') + '</div>' : '') +
        (need && !sk.soon
          ? G.t('<div class="course-next"><span class="eyebrow">Идёт курс</span><b>') + esc(nextName) + '</b></div>' +
            '<div class="progress"><div class="bar small"><div class="fill money" style="width:' + pct + '%"></div></div><span class="num">' + pct + G.t('%</span></div><p class="hint">До конца курса: ') + restE + G.t(' энергии и ') + money(restC) + G.t(' за обучение. Оплата идёт по мере занятий, прогресс не пропадает между днями.</p>')
          : '') +
        '<div class="skill-action">' + action + '</div></article>'
      );
    }).join('');
    return (
      G.t('<section class="card energy-card"><div class="eyebrow">Сил на занятия сегодня</div><div class="big num">') + s.energy + G.t(' <small>из ') + s.energyMax + G.t('</small></div><div class="muted">Занятия тратят ту же энергию, что и работа: чем больше учишься, тем меньше зарабатываешь сегодня и тем быстрее растёшь потом.</div></section>') +
      cards
    );
  }

  // ---------- Конфетти ----------
  function confetti(n) {
    if (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const host = doc.createElement('div');
    host.className = 'confetti';
    const colors = ['var(--money)', 'var(--energy)', 'var(--spend)', '#4f8fd6', '#e8b923'];
    for (let i = 0; i < n; i++) {
      const p = doc.createElement('i');
      p.style.left = Math.random() * 100 + '%';
      p.style.background = colors[i % colors.length];
      p.style.animationDelay = Math.random() * 0.35 + 's';
      p.style.animationDuration = 1.4 + Math.random() * 1.1 + 's';
      p.style.setProperty('--dx', Math.random() * 160 - 80 + 'px');
      host.appendChild(p);
    }
    doc.body.appendChild(host);
    setTimeout(() => host.remove(), 3200);
  }

  // ---------- Статистика ----------
  function chartMarkup(hist) {
    if (hist.length < 2) return G.t('<div class="empty">Пока мало данных. Заверши первый день, и здесь появится график капитала.</div>');
    const W = 320, H = 150, pad = 10;
    let min = Infinity, max = -Infinity;
    hist.forEach((h) => { if (h.net < min) min = h.net; if (h.net > max) max = h.net; });
    const spanY = Math.max(1, max - min);
    const x0 = hist[0].day;
    const spanX = Math.max(1, hist[hist.length - 1].day - x0);
    const pts = hist.map((h) => [pad + ((h.day - x0) / spanX) * (W - 2 * pad), H - pad - ((h.net - min) / spanY) * (H - 2 * pad)]);
    const line = pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
    const last = pts[pts.length - 1];
    const area = 'M' + pts[0][0].toFixed(1) + ',' + (H - pad) + ' L' + line.replace(/ /g, ' L') + ' L' + last[0].toFixed(1) + ',' + (H - pad) + ' Z';
    return (
      '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + G.t('" role="img" aria-label="График чистого капитала по дням"><line x1="') + pad + '" y1="' + (H - pad) + '" x2="' + (W - pad) + '" y2="' + (H - pad) + '" class="axis"/>' +
      '<path d="' + area + '" class="area"/><polyline points="' + line + '" class="line"/>' +
      '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + G.t('" r="4" class="dot"/></svg><div class="chart-legend"><span>День ') + hist[0].day + ': ' + U.compact(hist[0].net) + G.t('</span><span>День ') + hist[hist.length - 1].day + ': ' + U.compact(hist[hist.length - 1].net) + '</span></div>'
    );
  }

  function netBreakdown(s) {
    const a = L.assets(s);
    const row = (label, v) => '<li><span>' + label + '</span><b class="num">' + U.compact(v) + '</b></li>';
    const pf = L.passiveForecast(s);
    return (
      '<ul class="ledger">' + row(G.t('Наличные'), s.cash) + row(G.t('Акции'), a.stocks) + row(G.t('Автомобиль'), a.car) + row(G.t('Недвижимость'), a.estate) + row(G.t('Бизнес'), a.business) + (a.deposits ? row(G.t('Вклады'), a.deposits) : '') + (a.debt ? row(G.t('Долги по кредитам'), -a.debt) : '') + G.t('</ul><div class="ledger-total"><span>Всего</span><b class="num">') + U.compact(L.netWorth(s)) + G.t('</b></div><p class="hint">Пассивный доход, примерно: <b class="num">') + U.compact(pf.total) + G.t('</b> в день. Это дивиденды, аренда, прибыль бизнеса и проценты по вкладам.</p>')
    );
  }

  function statsMarkup(s) {
    const net = L.netWorth(s);
    const tile = (lbl, val, cls) => '<div class="tile"><div class="lbl">' + lbl + '</div><div class="val num ' + (cls || '') + '">' + val + '</div></div>';
    return (
      G.t('<section class="card chart-card"><h3>Капитал по дням</h3>') + chartMarkup(s.history) + '</section>' +
      '<section class="tiles">' +
      tile(G.t('Чистый капитал'), U.compact(net)) +
      tile(G.t('Статус'), esc(L.statusOf(net).name)) +
      tile(G.t('Место среди богачей'), L.rankOf(s) + G.t(' из ') + (C().rivals.length + 1)) +
      tile(G.t('Кредитный рейтинг'), String(L.creditScore(s))) +
      tile(G.t('Заработано'), money(s.stats.earned), 'pos') +
      tile(G.t('Потрачено'), money(-s.stats.spent), 'neg') +
      tile(G.t('Тапов'), String(s.stats.taps)) +
      tile(G.t('Идёт день'), String(s.day)) +
      G.t('</section><section class="card"><h3>Из чего состоит капитал</h3>') + netBreakdown(s) + '</section>' +
      (G.ui.leaderboardMarkup ? G.ui.leaderboardMarkup(s) : '')
    );
  }

  function soonMarkup(id) {
    const t = C().texts.soon[id];
    const tabInfo = TABS.find((x) => x.id === id);
    return (
      '<section class="card soon"><div class="soon-ico">' + G.icon(tabInfo.icon, 36) + '</div>' +
      '<h2>' + esc(t.title) + '</h2><p>' + esc(t.text) + G.t('</p><span class="badge">Скоро</span></section>')
    );
  }

  // ---------- Действия ----------
  function requestEndDay() {
    const s = store.get();
    if (s.over || modals.length) return; // уже открыто окно (двойной тап): второе не нужно
    const f = L.forecast(s);
    const go = () => runEndDay();
    if (f.shortfall > 0 && f.rescue) {
      confirmModal({
        title: G.t('Денег на вечер не хватит'),
        body: G.t('<p>Спишется ') + money(f.total) + G.t(', а у тебя ') + money(s.cash) + G.t('. Игра продаст часть имущества, чтобы закрыть счета.</p><p>Продажа идёт с комиссией, так что лучше заработать самому.</p>'),
        ok: G.t('Завершить день'),
        cancel: G.t('Ещё поработаю'),
      }, go);
      return;
    }
    if (f.shortfall > 0) {
      confirmModal({
        title: G.t('Денег на вечер не хватает'),
        body: G.t('<p>Спишется ') + money(f.total) + G.t(', а у тебя ') + money(s.cash) + G.t('. Нехватка ') + money(f.shortfall) + G.t('.</p><p>Продавать нечего, так что это <b>банкротство</b> и конец игры.</p>'),
        ok: G.t('Всё равно завершить'),
        cancel: G.t('Ещё поработаю'),
        danger: true,
      }, go);
      return;
    }
    if (s.energy > 0) {
      confirmModal({
        title: G.t('Завершить день?'),
        body: G.t('<p>Осталось ') + s.energy + G.t(' энергии. Утром она восстановится, так что можно ещё подзаработать.</p>'),
        ok: G.t('Завершить'),
        cancel: G.t('Ещё поработаю'),
      }, go);
      return;
    }
    go();
  }

  function runEndDay() {
    const r = store.dispatch('endDay');
    if (!r.ok) return;
    if (r.report.bankrupt) {
      G.audio.play('bad');
      showGameOver();
      return;
    }
    G.audio.play('day');
    playDaybreak(r.report, () => showReport(r.report));
  }

  function playDaybreak(rep, done) {
    const reduce = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return done();
    const el = doc.createElement('div');
    el.className = 'daybreak';
    el.innerHTML = G.t('<div class="db-sky"></div><div class="db-text"><span class="db-a">Вечер</span><span class="db-b">Утро</span><b>День ') + rep.day + ' → ' + (rep.day + 1) + '</b></div>';
    doc.body.appendChild(el);
    setTimeout(() => { el.remove(); done(); }, 1500);
  }

  function showReport(rep) {
    const s = store.get();
    const sc = (c) => (c > 0 ? '+' : '') + U.compact(c);
    // value: число, по знаку которого выбирается цвет (расходы красные, доходы зелёные); text: что показать
    const row = (label, text, value) => '<li><span>' + esc(label) + '</span><b class="num ' + (value < 0 ? 'neg' : 'pos') + '">' + text + '</b></li>';
    const bill = rep.bills.map((b) => row(b.label, money(-b.amount), -1)).join('');
    const pas = (rep.passive || []).map((x) => row(x.label, sc(x.amount), x.amount)).join('');
    const sit = rep.situations ? row(G.t('Ситуации и квесты'), sc(rep.situations), rep.situations) : '';
    const gl = rep.goals ? row(G.t('Награды за цели'), sc(rep.goals), rep.goals) : '';
    const spent = rep.spent ? row(G.t('Учёба и одежда'), money(-rep.spent), -1) : '';
    const sold = (rep.sold || []).map((x) => row(G.t('Продано: ') + x.label, sc(x.amount), 1)).join('');
    const inv = rep.invest ? row(G.t('Покупки, вклады, займы'), sc(rep.invest), rep.invest) : '';
    const news = (rep.news || []).map((t) => '<p class="news">' + esc(t) + '</p>').join('');
    const tcls = rep.dayTotal < 0 ? 'neg' : 'pos';
    const body =
      '<p class="lead">' + esc(U.pick(C().texts.dayEnd)) + '</p>' +
      '<ul class="ledger">' + row(G.t('Заработано за день'), money(rep.earned, { sign: true }), rep.earned) + pas + sit + gl + spent + bill + G.t('</ul><div class="ledger-total day-total"><span>Итог дня</span><b class="num ') + tcls + '">' + money(rep.dayTotal, { sign: true }) + '</b></div>' +
      (sold || inv ? '<ul class="ledger">' + sold + inv + '</ul>' : '') +
      G.t('<div class="ledger-total"><span>Наличные сейчас</span><b class="num">') + money(rep.cashAfter) + '</b></div>' +
      news +
      (rep.event
        ? '<div class="event-card ' + (rep.event.cash < 0 ? 'bad' : rep.event.cash > 0 ? 'good' : '') + '"><div class="eyebrow">' + (rep.event.quest ? G.t('Побочный квест: развязка') : G.t('Событие дня')) + '</div><h3>' + esc(rep.event.title) + '</h3><p>' + esc(rep.event.text) + '</p></div>'
        : '') +
      G.t('<p class="hint">Утро дня ') + s.day + G.t(': энергии ') + rep.energyNext + (rep.sick ? G.t(' (простуда)') : '') + '.</p>';
    openModal({ title: G.t('День ') + rep.day + G.t(' позади'), body, dismissible: false, actions: [{ label: G.t('Новый день'), kind: 'primary', onClick: () => { if (rep.won) setTimeout(() => showWin(rep.won), 60); else if (store.get().choice) setTimeout(openChoice, 60); } }] });
  }

  // ---------- Победа ----------
  function showWin(won) {
    const s = store.get();
    G.audio.play('win');
    confetti(160);
    const top = L.leaderboard(s).filter((r) => !r.you)[0];
    openModal({
      title: G.tf('Ты самый богатый человек {c}!', { c: L.countryOf(s).of }),
      dismissible: false,
      body:
        G.t('<p class="lead">Капитал ') + U.compact(won.net) + G.t(' на день ') + won.day + G.t('. Все девять соперников остались позади: ближайший, ') + esc(top.name) + G.t(', имеет ') + U.compact(top.worth) + G.t('.</p><ul class="ledger"><li><span>Заработано руками</span><b class="num pos">') + money(s.stats.earned, { round: true }) + G.t('</b></li><li><span>Тапов</span><b class="num">') + s.stats.taps + G.t('</b></li><li><span>Должность</span><b>') + esc(L.jobOf(s).name) + G.t('</b></li><li><span>Кредитный рейтинг</span><b class="num">') + L.creditScore(s) + G.t('</b></li></ul><p class="hint">Можно играть дальше: рейтинг богачей продолжит меняться, и первое место придётся удерживать.</p>'),
      actions: [
        { label: G.t('Играть дальше'), kind: 'primary', onClick: () => { if (store.get().choice) setTimeout(openChoice, 60); } },
        { label: G.t('Начать заново'), kind: 'ghost', onClick: () => { askNewGame(); } },
      ],
    });
  }

  // ---------- Ситуации с выбором и побочные квесты ----------
  function chipCash(c) { return '<span class="chip ' + (c < 0 ? 'neg' : 'pos') + '">' + money(c, { sign: true, round: true }) + '</span>'; }

  let choiceOpen = false;
  function openChoice() {
    const s = store.get();
    if (!s.choice || choiceOpen) return;
    const def = L.choiceDef(s.choice.id);
    if (!def || !def.options) return;
    const opts = def.options.map((o, i) => {
      const cost = L.optionCost(s, o);
      const off = cost > s.cash;
      return (
        '<button type="button" class="choice-opt" data-i="' + i + '"' + (off ? ' disabled' : '') + '>' +
        '<span class="co-top"><b>' + esc(o.label) + '</b>' + (cost ? '<span class="chip neg">' + money(-cost, { round: true }) + '</span>' : '') + '</span>' +
        '<span class="co-hint">' + esc(o.hint) + (off ? G.t(' Не хватает денег.') : '') + '</span></button>'
      );
    }).join('');
    const entry = openModal({
      title: def.title,
      dismissible: false,
      body: '<div class="eyebrow">' + (def.quest ? G.t('Побочный квест') : G.t('Ситуация')) + '</div><p class="lead-sm">' + esc(def.text) + '</p><div class="choice-list">' + opts + '</div>',
      actions: [],
    });
    choiceOpen = true;
    $$('.choice-opt', entry.el).forEach((b) => b.addEventListener('click', () => {
      const r = store.dispatch('resolveChoice', Number(b.dataset.i));
      if (!r || !r.ok) { G.audio.play('error'); toast(G.t('Не хватает денег на этот вариант.'), 'warn'); return; }
      choiceOpen = false;
      entry.close();
      showChoiceResult(r.result);
    }));
  }

  function showChoiceResult(r) {
    const chips = [];
    if (r.paid) chips.push(G.t('<span class="chip neg">Заплачено ') + money(-r.paid, { round: true }) + '</span>');
    const gain = r.cash + (r.paid || 0);
    if (gain) chips.push(chipCash(gain));
    if (r.energy) chips.push('<span class="chip ' + (r.energy < 0 ? 'neg' : 'pos') + '">' + (r.energy > 0 ? '+' : '') + r.energy + G.t(' энергии</span>'));
    (r.xp || []).forEach((x) => chips.push('<span class="chip pos">' + esc(x.name) + (x.leveled ? G.t(': новый уровень ') + x.level : ' +' + x.pts) + '</span>'));
    if (gain > 0 || (r.xp || []).some((x) => x.leveled)) { G.audio.play('buy'); } else if (gain < 0 || r.energy < 0) { G.audio.play('bad'); }
    openModal({
      title: r.title,
      dismissible: false,
      body:
        G.t('<p class="hint">Ты выбрал: ') + esc(r.option) + '</p><p class="lead-sm">' + esc(r.text) + '</p>' +
        (chips.length ? '<div class="chips">' + chips.join('') + '</div>' : '') +
        (r.follow ? G.t('<p class="hint">История не закончилась: примерно через ') + r.follow.days + ' ' + U.plural(r.follow.days, ['день', 'дня', 'дней']) + G.t(' ты узнаешь, чем всё кончится.</p>') : ''),
      actions: [{ label: G.t('Дальше'), kind: 'primary' }],
    });
  }

  function showGameOver() {
    const s = store.get();
    const rep = s.lastReport || {};
    const days = s.day;
    openModal({
      title: G.t('Банкротство'),
      dismissible: false,
      body:
        '<p class="lead">' + esc(s.player.name) + ', ' + U.gen(s, G.t('ты продержался'), G.t('ты продержалась')) + ' ' + days + ' ' + U.plural(days, DAYS) +
        G.t('. Вечером не хватило ') + money(rep.shortfall || 0) + G.t(' на обязательные расходы.</p><ul class="ledger"><li><span>Заработано за всё время</span><b class="num pos">') + money(s.stats.earned) + G.t('</b></li><li><span>Потрачено</span><b class="num neg">') + money(-s.stats.spent) + G.t('</b></li><li><span>Тапов сделано</span><b class="num">') + s.stats.taps + G.t('</b></li></ul><p class="hint">Все великие состояния начинались с первой ошибки. Попробуй ещё раз.</p>'),
      actions: [{ label: G.t('Начать заново'), kind: 'primary', onClick: () => { store.reset(); draft = newDraft(); showCreate(); } }],
    });
  }

  function askMove(id) {
    const s = store.get();
    const h = C().housing.find((x) => x.id === id);
    const old = L.housingOf(s);
    const diff = L.rentOf(s, h) - L.rentOf(s, old);
    const diffText = diff === 0 ? G.t('Цена та же.') : G.tf(diff > 0 ? 'Дороже на {m} в день.' : 'Дешевле на {m} в день.', { m: money(Math.abs(diff)) });
    const eDiff = h.energy - old.energy;
    confirmModal({
      title: G.t('Переехать в «') + h.name + '»?',
      body:
        G.t('<p>Аренда ') + money(L.rentOf(s, h)) + G.t(' в день. ') + diffText + G.t('</p><p>Утром энергии станет ') + h.energy + ' (' + (eDiff >= 0 ? '+' : '\u2212') + Math.abs(eDiff) + G.t('). Аренду списывают каждый вечер, а с завтрашнего утра ты уже живёшь по-новому.</p>'),
      ok: G.t('Переехать'),
      cancel: G.t('Остаться'),
    }, () => {
      const r = store.dispatch('moveHousing', id);
      if (r.ok) { G.audio.play('buy'); toast(G.t('Новый адрес: ') + h.name); } else { G.audio.play('error'); }
    });
  }

  function openMenu() {
    const body =
      G.t('<p class="muted">Сохранение лежит в браузере этого устройства. Код сохранения поможет перенести игру или подстраховаться.</p><textarea id="code-box" class="code-box" rows="4" readonly hidden></textarea>');
    openModal({
      title: G.t('Меню'),
      body,
      actions: [
        {
          label: G.t('Скопировать код сохранения'),
          kind: 'ghost',
          onClick: (btn) => {
            const code = store.exportCode();
            const box = $('#code-box');
            const fallback = () => { box.hidden = false; box.value = code; box.focus(); box.select(); btn.textContent = G.t('Выдели код и скопируй вручную'); };
            try {
              root.navigator.clipboard.writeText(code).then(() => { btn.textContent = G.t('Скопировано'); }, fallback);
            } catch (e) { fallback(); }
            return false;
          },
        },
        { label: G.t('Профиль: персонаж, страна, валюта'), kind: 'ghost', onClick: () => { openProfile(); } },
        { label: G.t('Загрузить код сохранения'), kind: 'ghost', onClick: () => { openImport(); } },
        { label: G.t('Новая игра'), kind: 'danger', onClick: () => { askNewGame(); } },
        { label: G.t('Закрыть'), kind: 'primary' },
      ],
    });
  }

  function openImport() {
    openModal({
      title: G.t('Загрузить сохранение'),
      body: G.t('<p class="muted">Вставь код, который копировал в меню. Текущая игра будет заменена.</p><textarea id="import-box" class="code-box" rows="4" placeholder="Код сохранения"></textarea><p class="alert" id="import-err" hidden>Не получилось прочитать код. Проверь, что скопирован весь текст.</p>'),
      actions: [
        { label: G.t('Отмена'), kind: 'ghost' },
        {
          label: G.t('Загрузить'),
          kind: 'primary',
          onClick: () => {
            if (store.importCode($('#import-box').value)) { G.audio.play('buy'); return true; }
            $('#import-err').hidden = false;
            return false;
          },
        },
      ],
    });
  }

  function askNewGame() {
    confirmModal({
      title: G.t('Начать новую игру?'),
      body: G.t('<p>Текущий прогресс будет удалён.</p>'),
      ok: G.t('Да, с нуля'),
      cancel: G.t('Отмена'),
      danger: true,
    }, () => { store.reset(); draft = newDraft(); showCreate(); });
  }

  // ---------- События ----------
  const handlers = {
    tab: (el) => { el.blur(); setTab(el.dataset.tab); },
    'end-day': (el) => { el.blur(); requestEndDay(); },
    tap10: (el) => {
      const r = store.dispatch('tap', C().batchTaps);
      if (!r.ok) { G.audio.play('error'); shake(el); return; }
      G.audio.play('tap');
      buzz(14);
      const z = $('#tap-btn').getBoundingClientRect();
      floatText(money(r.gained, { sign: true, decimals: r.gained % 100 !== 0 }), z.left + z.width / 2, z.top + z.height / 2);
    },
    sound: () => { prefs().sound = !prefs().sound; G.audio.setEnabled(prefs().sound); G.savePrefs(); updateHud(store.get()); if (prefs().sound) G.audio.play('buy'); },
    theme: () => {
      const next = isDark() ? 'light' : 'dark';
      doc.documentElement.dataset.theme = next;
      prefs().theme = next;
      G.savePrefs();
      updateHud(store.get());
    },
    study: (el) => {
      const id = el.dataset.skill;
      const n = el.dataset.n === 'max' ? 99999 : Number(el.dataset.n);
      const r = store.dispatch('study', id, n);
      if (!r.ok) {
        G.audio.play('error');
        const why = { 'no-energy': G.t('Энергии нет. Заниматься можно, пока есть силы.'), 'no-cash': G.t('Не хватает денег на учёбу.'), max: G.t('Уровень уже максимальный.'), locked: G.t('Этот навык откроется позже.') };
        toast(why[r.reason] || G.t('Не получилось.'), 'warn');
        return;
      }
      if (r.leveledUp) {
        G.audio.play('levelup');
        confetti(28);
        toast(G.t('Курс завершён: ') + courseName(r.skill, r.level - 1));
      } else G.audio.play('tap');
    },
    'buy-clothes': () => {
      const r = store.dispatch('buyClothes');
      if (r.ok) {
        G.audio.play('buy');
        confetti(24);
        toast(G.t('Новый образ: ') + r.clothes.name);
      } else {
        G.audio.play('error');
        toast(r.reason === 'no-cash' ? G.t('Не хватает ') + money(r.price - store.get().cash) + G.t(' на этот костюм.') : G.t('Выше уже некуда.'), 'warn');
      }
    },
    promote: openVacancies,
    vacancies: openVacancies,
    menu: openMenu,
    move: (el) => askMove(el.dataset.id),
    food: (el) => { const r = store.dispatch('setFood', el.dataset.id); if (r.ok) G.audio.play('buy'); },
    transport: (el) => {
      const r = store.dispatch('setTransport', el.dataset.id);
      if (r.ok) G.audio.play('buy');
      else { G.audio.play('error'); toast(G.t('Сначала купи машину в автосалоне ниже.'), 'warn'); }
    },
  };

  function onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = ((e.target && e.target.tagName) || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    if ($('#screen-game').hidden) return;
    if (modals.length) {
      if (e.key === 'Escape') { const top = modals[modals.length - 1]; if (top.dismissible) top.close(); }
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      const b = $('#tap-btn');
      const r = b ? b.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
      doTap(r.left + r.width / 2, r.top + r.height / 2, 1);
    } else if (e.key === 'Enter' && tag !== 'button') {
      e.preventDefault();
      requestEndDay();
    } else if (/^[1-9]$/.test(e.key)) {
      setTab(TABS[Number(e.key) - 1].id);
    }
  }

  function init(storeApi) {
    store = storeApi;
    // Вернулись в приложение (iPad: свернули/развернули): синхронизируем вид кнопки с состоянием
    const resync = () => { if (!doc.hidden && store.get()) { try { workBuilt = false; refresh(); } catch (err) {} } };
    doc.addEventListener('visibilitychange', resync);
    root.addEventListener('pageshow', resync);
    doc.addEventListener('click', (e) => {
      const el = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!el || !handlers[el.dataset.act]) return;
      handlers[el.dataset.act](el, e);
    });
    doc.addEventListener('keydown', onKey);
    root.addEventListener('blur', stopHold);
  }

  G.ui = { init, showCreate, showGame, refresh, openChoice, currentTab: () => tab, toast, handlers, kit: { openModal, confirmModal, confetti, shake, buzz, store: () => store } };
})(typeof window !== 'undefined' ? window : globalThis);
