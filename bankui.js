/* Вкладка «Банк» (вклады, кредиты, рейтинг) и таблица богачей для «Статистики». Подключается к ui.js через G.ui.kit и G.ui.handlers. */
(function (root) {
  'use strict';
  const G = root.Game;
  const L = G.logic;
  const C = () => G.CONFIG;
  const B = () => C().bank;
  const U = G.util;
  const esc = U.esc;
  const money = U.money;
  const kit = G.ui.kit;
  const store = () => kit.store();
  const toast = G.ui.toast;
  const big = (c) => (Math.abs(c) >= 1e8 ? U.compact(c) : money(c, { round: Math.abs(c) >= 1e5 }));
  const pct = (x, d) => (x * 100).toFixed(d == null ? 2 : d).replace(/\.?0+$/, '') + '%';
  const yearly = (rate) => Math.round(rate * 365 * 100) + G.t('% в год');
  const days = (n) => n + ' ' + U.plural(n, ['день', 'дня', 'дней']);
  const li = (rows) => '<ul class="ledger compact">' + rows.map((r) => '<li><span>' + r[0] + '</span><b class="num">' + r[1] + '</b></li>').join('') + '</ul>';

  // ---------- Рейтинг ----------
  function ratingCard(s) {
    const r = B().rating;
    const score = L.creditScore(s);
    const lvl = L.creditLevel(score);
    const share = Math.round(((score - r.min) / (r.max - r.min)) * 100);
    const cr = s.credit || {};
    const pen = Math.round(cr.penalty || 0);
    return (
      G.t('<section class="card rating"><div class="rating-top"><div><div class="eyebrow">Кредитный рейтинг</div><div class="big num">') + score + '</div></div><span class="badge">' + esc(lvl.name) + '</span></div>' +
      '<div class="bar"><div class="fill money" style="width:' + share + '%"></div></div>' +
      '<div class="rating-scale"><span>' + r.min + '</span><span>' + r.max + G.t('</span></div><p class="hint">Рейтинг растёт вместе с капиталом, Финансовой грамотностью и погашенными кредитами (') + (cr.repaid || 0) + G.t(' уже закрыто). Падает, когда счета приходится закрывать продажей имущества') + (pen ? G.t(': сейчас штраф −') + pen : '') + G.t('. Чем выше рейтинг, тем ниже ставка и больше лимит.</p></section>')
    );
  }

  function summaryTiles(s) {
    const tile = (l, v, cls) => '<div class="tile"><div class="lbl">' + l + '</div><div class="val num ' + (cls || '') + '">' + v + '</div></div>';
    const pay = (s.loans || []).reduce((a, l) => a + L.loanPayment(l).total, 0);
    return (
      '<section class="tiles">' +
      tile(G.t('На вкладах'), big(L.depositsTotal(s)), 'pos') +
      tile(G.t('Проценты в день'), '+' + big(L.depositInterest(s)), 'pos') +
      tile(G.t('Долг по кредитам'), big(L.debt(s)), L.debt(s) ? 'neg' : '') +
      tile(G.t('Платежи в день'), big(pay), pay ? 'neg' : '') +
      '</section>'
    );
  }

  // ---------- Вклады ----------
  function depositsMarkup(s) {
    const mine = (s.deposits || []).map((d) => {
      const def = L.depositDef(d.kind);
      const left = d.until != null ? d.until - s.day : null;
      return (
        '<div class="bank-item"><div class="bank-top"><b>' + esc(def.name) + '</b><span class="num">' + big(d.balance) + '</span></div>' +
        '<div class="tags"><span class="tag good">+' + big(Math.round(d.balance * d.rate)) + G.t(' в день</span><span class="tag">') + yearly(d.rate) + '</span>' +
        (left != null ? G.t('<span class="tag">До закрытия ') + days(Math.max(0, left)) + '</span>' : G.t('<span class="tag">Можно снять в любой момент</span>')) + '</div>' +
        '<button class="btn ghost small" type="button" data-act="dep-withdraw" data-uid="' + d.uid + '">' + (left != null ? G.t('Закрыть досрочно (−') + pct(B().earlyFee, 0) + ')' : G.t('Снять деньги')) + '</button></div>'
      );
    }).join('');
    const products = B().deposits.map((d) => {
      const rate = L.depositRate(s, d);
      return (
        '<div class="bank-item"><div class="bank-top"><b>' + esc(d.name) + '</b><span class="num pos">' + yearly(rate) + '</span></div>' +
        '<p class="muted">' + esc(d.blurb) + '</p>' +
        '<div class="tags"><span class="tag">' + pct(rate, 3) + G.t(' в день</span><span class="tag">') + (d.term ? G.t('Срок ') + days(d.term) : G.t('Без срока')) + '</span></div>' +
        '<button class="btn primary small" type="button" data-act="dep-open" data-kind="' + d.id + G.t('">Открыть вклад</button></div>')
      );
    }).join('');
    return G.t('<h2 class="section">Вклады</h2>') + (mine ? G.t('<h4 class="sub">Мои вклады</h4>') + mine : '') + G.t('<h4 class="sub">Открыть новый</h4>') + products +
      G.t('<p class="hint">Проценты приходят на карту каждый вечер. Срочный вклад закрывается сам в срок. Если не хватит денег на счета, сначала снимутся деньги с накопительного счёта.</p>');
  }

  // ---------- Кредиты ----------
  function loansMarkup(s) {
    const avail = L.creditAvailable(s);
    const limit = L.loanLimit(s);
    const mine = (s.loans || []).map((l) => {
      const p = L.loanPayment(l);
      return (
        G.t('<div class="bank-item"><div class="bank-top"><b>Кредит</b><span class="num neg">') + big(l.balance) + G.t('</span></div><div class="tags"><span class="tag">Платёж сегодня ') + big(p.total) + '</span><span class="tag">' + pct(l.rate, 3) + G.t(' в день</span><span class="tag">Осталось ') + days(l.daysLeft) + '</span></div>' +
        '<button class="btn ghost small" type="button" data-act="loan-repay" data-uid="' + l.uid + G.t('">Погасить досрочно</button></div>')
      );
    }).join('');
    const full = (s.loans || []).length >= B().loan.maxLoans;
    return (
      G.t('<h2 class="section">Кредиты</h2><section class="card"><div class="bank-top"><div><div class="eyebrow">Доступно сейчас</div><div class="big num">') + big(avail) + G.t('</div></div><span class="num muted">лимит ') + big(limit) + G.t('</span></div><p class="hint">Ставка сейчас ') + pct(L.loanRate(s), 3) + G.t(' в день (') + yearly(L.loanRate(s)) + G.t('). Долг уменьшает твой капитал, а платёж каждый вечер входит в счета. Кредит выгоден, только если вложенные деньги приносят больше, чем стоит заём.</p><button class="btn primary big" type="button" data-act="loan-take"') + (avail < B().loan.minLoan ? ' disabled' : '') + '>' + (full ? G.t('Уже три кредита') : avail < B().loan.minLoan ? G.t('Лимит исчерпан') : G.t('Взять кредит')) + '</button></section>' +
      (mine ? G.t('<h4 class="sub">Мои кредиты</h4>') + mine : '')
    );
  }

  G.ui.bankMarkup = (s) => ratingCard(s) + summaryTiles(s) + loansMarkup(s) + depositsMarkup(s);

  // ---------- Выбор суммы ----------
  // o: { title, lead, max, min, preview(amount) -> html, ok, onOk(amount) -> bool, extra }
  function pickAmount(o) {
    let amount = 0;
    const entry = kit.openModal({
      title: o.title,
      body:
        '<div class="trade">' + (o.lead ? '<p class="lead-sm">' + o.lead + '</p>' : '') + (o.extra || '') +
        '<div class="trade-qty"><b class="num" data-r="amt">' + big(0) + G.t('</b></div><input class="range" type="range" min="0" max="1000" step="1" value="0" aria-label="Сумма"><div class="quick"><button type="button" class="chip-btn" data-p="0.25">25%</button><button type="button" class="chip-btn" data-p="0.5">50%</button><button type="button" class="chip-btn" data-p="0.75">75%</button><button type="button" class="chip-btn" data-p="1">Максимум</button></div><div data-r="sum"></div></div>'),
      actions: [{ label: G.t('Отмена'), kind: 'ghost' }, { label: o.ok, kind: 'primary', onClick: () => apply() }],
    });
    const el = entry.el;
    const q = (x) => el.querySelector(x);
    const range = q('.range');
    const max = () => (typeof o.max === 'function' ? o.max() : o.max);
    const toAmount = (frac) => {
      const m = max();
      const euros = Math.floor((m * frac) / 100) * 100; // целые евро
      return frac >= 1 ? m : Math.min(m, euros);
    };
    function sync() {
      const m = max();
      range.disabled = m < (o.min || 100);
      q('[data-r=amt]').textContent = big(amount);
      q('[data-r=sum]').innerHTML = m < (o.min || 100) ? G.t('<p class="hint">Недостаточно денег.</p>') : amount <= 0 ? G.t('<p class="hint">Выбери сумму.</p>') : o.preview(amount);
    }
    range.addEventListener('input', () => { amount = toAmount(Number(range.value) / 1000); sync(); });
    el.querySelectorAll('.chip-btn').forEach((b) => b.addEventListener('click', () => {
      amount = toAmount(Number(b.dataset.p));
      range.value = String(Math.round(Number(b.dataset.p) * 1000));
      sync();
    }));
    function apply() {
      if (amount < (o.min || 1)) { G.audio.play('error'); kit.shake(q('.trade-qty')); return false; }
      return o.onOk(amount) !== false;
    }
    sync();
    return { entry, set: (a) => { amount = a; sync(); }, redraw: sync };
  }

  // ---------- Действия ----------
  function openDeposit(kind) {
    const s0 = store().get();
    const def = L.depositDef(kind);
    const rate = L.depositRate(s0, def);
    pickAmount({
      title: def.name,
      lead: esc(def.blurb),
      max: () => store().get().cash,
      min: B().minDeposit,
      ok: G.t('Открыть вклад'),
      preview: (a) => {
        const day = Math.round(a * rate);
        return li([
          [G.t('Процент в день'), '+' + big(day)],
          [G.t('Ставка'), yearly(rate)],
          def.term ? [G.t('За весь срок (') + days(def.term) + ')', '+' + big(day * def.term)] : [G.t('За месяц'), '+' + big(day * 30)],
          [G.t('На карте после'), big(store().get().cash - a)],
        ]) + (def.term ? G.t('<p class="hint">Деньги вернутся на карту сами через ') + days(def.term) + G.t('. Досрочно можно закрыть со штрафом ') + pct(B().earlyFee, 0) + '.</p>' : G.t('<p class="hint">Снять можно в любой момент без потерь.</p>'));
      },
      onOk: (a) => {
        const r = store().dispatch('openDeposit', kind, a);
        if (!r.ok) { G.audio.play('error'); toast(r.reason === 'no-cash' ? G.t('Не хватает денег.') : G.t('Сумма меньше минимальной ') + big(B().minDeposit) + '.', 'warn'); return false; }
        G.audio.play('buy'); toast(G.t('Вклад открыт: ') + big(a));
        return true;
      },
    });
  }

  function withdrawDeposit(uid) {
    const s = store().get();
    const d = (s.deposits || []).find((x) => x.uid === uid);
    if (!d) return;
    const def = L.depositDef(d.kind);
    if (def.term) {
      const early = s.day < d.until;
      const fee = early ? Math.round(d.balance * B().earlyFee) : 0;
      kit.confirmModal({
        title: G.t('Закрыть вклад досрочно?'),
        body: G.t('<p>Вернётся ') + big(d.balance - fee) + G.t(' из ') + big(d.balance) + G.t('. Штраф ') + pct(B().earlyFee, 0) + G.t(' составит ') + big(fee) + G.t(', проценты, которые уже пришли на карту, останутся у тебя.</p><p class="hint">До конца срока ещё ') + days(d.until - s.day) + '.</p>',
        ok: G.t('Закрыть'),
        cancel: G.t('Оставить'),
        danger: true,
      }, () => {
        const r = store().dispatch('withdrawDeposit', uid);
        if (r.ok) { G.audio.play('buy'); toast(G.t('Вклад закрыт, на карту ') + big(r.amount - r.fee)); }
      });
      return;
    }
    pickAmount({
      title: def.name,
      lead: G.t('На счёте ') + big(d.balance) + G.t('. Сними сколько нужно, это бесплатно.'),
      max: () => { const x = (store().get().deposits || []).find((y) => y.uid === uid); return x ? x.balance : 0; },
      min: 100,
      ok: G.t('Снять'),
      preview: (a) => li([[G.t('На карту'), '+' + big(a)], [G.t('Останется на счёте'), big(d.balance - a)]]),
      onOk: (a) => {
        const r = store().dispatch('withdrawDeposit', uid, a);
        if (!r.ok) { G.audio.play('error'); return false; }
        G.audio.play('buy'); toast(G.t('Снято ') + big(r.amount));
        return true;
      },
    });
  }

  function takeLoan() {
    const s0 = store().get();
    let term = B().loan.terms[1];
    const termBtns = B().loan.terms.map((t) => '<button class="seg-btn' + (t === term ? ' active' : '') + '" type="button" data-term="' + t + '">' + t + G.t(' дн.</button>')).join('');
    let api;
    api = pickAmount({
      title: G.t('Взять кредит'),
      lead: G.t('Деньги придут на карту сразу, а возвращать их придётся каждый вечер вместе с процентами. Лимит зависит от капитала и рейтинга.'),
      extra: '<div class="seg">' + termBtns + '</div>',
      max: () => L.creditAvailable(store().get()),
      min: B().loan.minLoan,
      ok: G.t('Взять'),
      preview: (a) => {
        const q = L.loanQuote(store().get(), a, term);
        const cash = store().get().cash;
        return li([
          [G.t('Ставка'), pct(q.rate, 3) + G.t(' в день (') + yearly(q.rate) + ')'],
          [G.t('Комиссия за выдачу'), big(q.fee)],
          [G.t('Придёт на карту'), big(q.payout)],
          [G.t('Платёж в первый день'), big(q.daily)],
          [G.t('Переплата за весь срок'), big(q.overpay)],
        ]) + G.t('<p class="hint">Платёж в первый день: ') + big(q.daily) + G.t(', дальше он уменьшается вместе с остатком долга. Если не хватит денег, придётся продавать имущество, а в худшем случае это банкротство.</p>');
      },
      onOk: (a) => {
        const r = store().dispatch('takeLoan', a, term);
        if (!r.ok) {
          G.audio.play('error');
          toast(r.reason === 'limit' ? G.t('Выше лимита: доступно ') + big(r.available) + '.' : r.reason === 'max-loans' ? G.t('Уже три кредита.') : G.t('Не получилось взять кредит.'), 'warn');
          return false;
        }
        G.audio.play('loan'); toast(G.tf('Кредит {a} на {d}, деньги на карте.', { a: big(a), d: days(term) }));
        return true;
      },
    });
    api.entry.el.querySelectorAll('[data-term]').forEach((b) => b.addEventListener('click', () => {
      term = Number(b.dataset.term);
      api.entry.el.querySelectorAll('[data-term]').forEach((x) => x.classList.toggle('active', x === b));
      api.redraw();
    }));
  }

  function repayLoan(uid) {
    const s = store().get();
    const l = (s.loans || []).find((x) => x.uid === uid);
    if (!l) return;
    pickAmount({
      title: G.t('Погасить кредит'),
      lead: G.t('Остаток долга ') + big(l.balance) + G.t('. Досрочное погашение бесплатное, платежи станут меньше. Полное погашение повышает рейтинг.'),
      max: () => { const c = store().get(); const x = (c.loans || []).find((y) => y.uid === uid); return x ? Math.min(x.balance, c.cash) : 0; },
      min: 100,
      ok: G.t('Погасить'),
      preview: (a) => {
        const left = l.balance - a;
        return li([[G.t('Спишется'), big(a)], [G.t('Останется долга'), big(Math.max(0, left))], [G.t('Платёж в день после'), left > 0 ? big(L.loanPayment({ ...l, balance: left }).total) : '—']]);
      },
      onOk: (a) => {
        const r = store().dispatch('repayLoan', uid, a);
        if (!r.ok) { G.audio.play('error'); return false; }
        G.audio.play('buy'); G.ui.kit.confetti(r.closed ? 30 : 0); toast(r.closed ? G.t('Кредит погашен полностью.') : G.t('Погашено ') + big(r.paid));
        return true;
      },
    });
  }

  Object.assign(G.ui.handlers, {
    'dep-open': (el) => openDeposit(el.dataset.kind),
    'dep-withdraw': (el) => withdrawDeposit(el.dataset.uid),
    'loan-take': () => takeLoan(),
    'loan-repay': (el) => repayLoan(el.dataset.uid),
  });

  // ---------- Таблица богачей страны (соперники: нужны для условия победы) ----------
  const richMarkup = function (s) {
    const rows = L.leaderboard(s);
    const win = C().winWorth;
    const me = rows.find((r) => r.you);
    const topR = L.topRival(s);
    const need = Math.max(win, topR);
    const share = Math.max(0, Math.min(100, Math.round((L.netWorth(s) / need) * 100)));
    const faceOf = (r) => (r.you ? G.avatar(s.player.avatar, s.clothes, 36) : G.avatar(C().rivals.find((x) => x.id === r.id).face, 3, 36));
    const list = rows.map((r) =>
      '<li class="lb' + (r.you ? ' you' : '') + '"><span class="lb-rank num">' + r.rank + '</span><span class="lb-face">' + faceOf(r) + '</span>' +
      '<span class="lb-name"><b>' + esc(r.name) + '</b><small>' + esc(r.title) + '</small></span><b class="num">' + U.compact(r.worth) + '</b></li>'
    ).join('');
    return (
      G.tf('<section class="card"><h3>Самые богатые люди {c}</h3>', { c: L.countryOf(s).of }) +
      '<ul class="lb-list">' + list + '</ul>' +
      '<div class="bar"><div class="fill money" style="width:' + share + G.t('%"></div></div><p class="hint">Победа: капитал не ниже ') + U.compact(win) + G.t(' и первое место. Сейчас ты на ') + me.rank + G.t('-м месте. ') +
      (me.rank === 1 ? G.t('Осталось набрать ') + U.compact(Math.max(0, win - L.netWorth(s))) + '.' : G.t('Чтобы стать первым, нужно обогнать ') + U.compact(Math.max(topR, win)) + '.') + '</p></section>'
    );
  };
  // ---------- Рейтинг игроков (Google Таблица) и богачи страны ----------
  const FLAG = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 3v18M6 4h11l-2 4 2 4H6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const VIEWS = [['net', G.t('Капитал')], ['fast', G.t('До миллиона')], ['rich', G.t('Богачи')]];
  function playersList(d, kind) {
    const rows = kind === 'fast' ? d.fast : d.top;
    if (!rows.length) return G.t('<p class="hint">Пока здесь пусто. Стань первым: рейтинг обновляется в конце каждого дня.</p>');
    return '<ul class="lb-list">' + rows.map((r, i) =>
      '<li class="lb' + (r.you ? ' you' : '') + '"><span class="lb-rank num">' + (i + 1) + '</span>' +
      '<span class="lb-name"><b>' + esc(r.name) + '</b><small>' + (kind === 'fast' ? G.t('за ') + r.m1 + ' ' + U.plural(r.m1, ['день', 'дня', 'дней']) : G.t('день ') + r.day) + '</small></span>' +
      '<b class="num">' + (kind === 'fast' ? r.m1 + G.t(' дн.') : U.compact(r.net)) + '</b>' +
      (!r.you && r.ref ? '<button type="button" class="flagbtn" data-act="lb-report" data-ref="' + esc(r.ref) + '" data-name="' + esc(r.name) + '" aria-label="' + esc(G.t('Пожаловаться на ник')) + '">' + FLAG + '</button>' : '') + '</li>').join('') + '</ul>';
  }
  G.ui.leaderboardMarkup = function (s) {
    const rich = richMarkup(s);
    if (!G.lb || !G.lb.enabled()) return rich;
    const v = G.lb.view;
    const tabs = '<div class="subtabs" role="tablist">' + VIEWS.map((x) =>
      '<button class="subtab' + (x[0] === v ? ' active' : '') + '" type="button" role="tab" aria-selected="' + (x[0] === v) + '" data-act="lb-view" data-v="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>';
    if (v === 'rich') return G.t('<section class="card lb-card"><h3>Рейтинг</h3>') + tabs + '</section>' + rich;
    if (G.lb.isOn()) G.lb.load(false);
    const st = G.lb.status();
    const d = G.lb.data();
    let body;
    if (d) {
      const me = d.me;
      body = playersList(d, v) +
        (me ? G.t('<p class="hint">Твой результат: ') + me.rank + G.t('-е место из ') + d.total + G.t(', капитал ') + U.compact(me.net) + G.t(' на день ') + me.day + '.</p>'
            : (G.lb.isOn() ? G.t('<p class="hint">Тебя пока нет в таблице. Закончи день, и результат появится.</p>') : '')) +
        (st === 'error' ? G.t('<p class="hint">Не удалось обновить, показан прошлый список.</p>') : '');
    } else if (st === 'error') {
      body = G.t('<p class="hint">Не удалось загрузить рейтинг. Проверь интернет и попробуй ещё раз.</p>');
    } else {
      body = G.t('<p class="hint">Загружаю рейтинг…</p>');
    }
    const part = G.lb.isOn()
      ? '<p class="hint">' + G.t('В рейтинг уходят ник, капитал, день и время в игре.') + ' <button type="button" class="linkbtn" data-act="lb-toggle">' + G.t('Не участвовать и удалить меня') + '</button></p>'
      : G.t('<p class="hint">Ты не участвуешь в рейтинге. <button type="button" class="linkbtn" data-act="lb-toggle">Участвовать</button></p>');
    return G.t('<section class="card lb-card"><h3>Лучшие игроки</h3>') + tabs + body +
      G.t('<button type="button" class="btn ghost small" data-act="lb-refresh">Обновить</button>') + part + '</section>';
  };
  Object.assign(G.ui.handlers, {
    'lb-view': (el) => { G.lb.view = el.dataset.v; G.ui.refresh(); },
    'lb-refresh': () => { G.lb.load(true); G.ui.refresh(); },
    'lb-report': (el) => {
      const ref = el.dataset.ref, nm = el.dataset.name;
      kit.confirmModal({
        title: G.t('Пожаловаться на ник?'),
        body: '<p><b>' + esc(nm) + '</b></p><p>' + G.t('Ник будет проверен. Если на него пожалуются несколько игроков, он пропадёт из таблицы.') + '</p>',
        ok: G.t('Пожаловаться'),
      }, () => {
        G.lb.reportPlayer(ref).then((code) => {
          if (code === 'ok') toast(G.t('Спасибо, жалоба отправлена.'));
          else if (code === 'limit') toast(G.t('На сегодня жалоб больше нельзя: не более пяти в сутки.'), 'warn');
          else if (code === 'member') toast(G.t('Жаловаться можно после первого завершённого дня.'), 'warn');
          else toast(G.t('Не удалось отправить жалобу. Попробуй позже.'), 'warn');
        });
      });
    },
    'lb-toggle': () => { G.lb.setOn(!G.lb.isOn(), store().get()); G.ui.refresh(); },
  });
})(typeof window !== 'undefined' ? window : globalThis);
