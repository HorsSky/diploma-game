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
  const yearly = (rate) => Math.round(rate * 365 * 100) + '% в год';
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
      '<section class="card rating"><div class="rating-top"><div><div class="eyebrow">Кредитный рейтинг</div><div class="big num">' + score + '</div></div><span class="badge">' + esc(lvl.name) + '</span></div>' +
      '<div class="bar"><div class="fill money" style="width:' + share + '%"></div></div>' +
      '<div class="rating-scale"><span>' + r.min + '</span><span>' + r.max + '</span></div>' +
      '<p class="hint">Рейтинг растёт вместе с капиталом, Финансовой грамотностью и погашенными кредитами (' + (cr.repaid || 0) + ' уже закрыто). ' +
      'Падает, когда счета приходится закрывать продажей имущества' + (pen ? ': сейчас штраф −' + pen : '') + '. Чем выше рейтинг, тем ниже ставка и больше лимит.</p></section>'
    );
  }

  function summaryTiles(s) {
    const tile = (l, v, cls) => '<div class="tile"><div class="lbl">' + l + '</div><div class="val num ' + (cls || '') + '">' + v + '</div></div>';
    const pay = (s.loans || []).reduce((a, l) => a + L.loanPayment(l).total, 0);
    return (
      '<section class="tiles">' +
      tile('На вкладах', big(L.depositsTotal(s)), 'pos') +
      tile('Проценты в день', '+' + big(L.depositInterest(s)), 'pos') +
      tile('Долг по кредитам', big(L.debt(s)), L.debt(s) ? 'neg' : '') +
      tile('Платежи в день', big(pay), pay ? 'neg' : '') +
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
        '<div class="tags"><span class="tag good">+' + big(Math.round(d.balance * d.rate)) + ' в день</span><span class="tag">' + yearly(d.rate) + '</span>' +
        (left != null ? '<span class="tag">До закрытия ' + days(Math.max(0, left)) + '</span>' : '<span class="tag">Можно снять в любой момент</span>') + '</div>' +
        '<button class="btn ghost small" type="button" data-act="dep-withdraw" data-uid="' + d.uid + '">' + (left != null ? 'Закрыть досрочно (−' + pct(B().earlyFee, 0) + ')' : 'Снять деньги') + '</button></div>'
      );
    }).join('');
    const products = B().deposits.map((d) => {
      const rate = L.depositRate(s, d);
      return (
        '<div class="bank-item"><div class="bank-top"><b>' + esc(d.name) + '</b><span class="num pos">' + yearly(rate) + '</span></div>' +
        '<p class="muted">' + esc(d.blurb) + '</p>' +
        '<div class="tags"><span class="tag">' + pct(rate, 3) + ' в день</span><span class="tag">' + (d.term ? 'Срок ' + days(d.term) : 'Без срока') + '</span></div>' +
        '<button class="btn primary small" type="button" data-act="dep-open" data-kind="' + d.id + '">Открыть вклад</button></div>'
      );
    }).join('');
    return '<h2 class="section">Вклады</h2>' + (mine ? '<h4 class="sub">Мои вклады</h4>' + mine : '') + '<h4 class="sub">Открыть новый</h4>' + products +
      '<p class="hint">Проценты приходят на карту каждый вечер. Срочный вклад закрывается сам в срок. Если не хватит денег на счета, сначала снимутся деньги с накопительного счёта.</p>';
  }

  // ---------- Кредиты ----------
  function loansMarkup(s) {
    const avail = L.creditAvailable(s);
    const limit = L.loanLimit(s);
    const mine = (s.loans || []).map((l) => {
      const p = L.loanPayment(l);
      return (
        '<div class="bank-item"><div class="bank-top"><b>Кредит</b><span class="num neg">' + big(l.balance) + '</span></div>' +
        '<div class="tags"><span class="tag">Платёж сегодня ' + big(p.total) + '</span><span class="tag">' + pct(l.rate, 3) + ' в день</span><span class="tag">Осталось ' + days(l.daysLeft) + '</span></div>' +
        '<button class="btn ghost small" type="button" data-act="loan-repay" data-uid="' + l.uid + '">Погасить досрочно</button></div>'
      );
    }).join('');
    const full = (s.loans || []).length >= B().loan.maxLoans;
    return (
      '<h2 class="section">Кредиты</h2>' +
      '<section class="card"><div class="bank-top"><div><div class="eyebrow">Доступно сейчас</div><div class="big num">' + big(avail) + '</div></div><span class="num muted">лимит ' + big(limit) + '</span></div>' +
      '<p class="hint">Ставка сейчас ' + pct(L.loanRate(s), 3) + ' в день (' + yearly(L.loanRate(s)) + '). Долг уменьшает твой капитал, а платёж каждый вечер входит в счета. ' +
      'Кредит выгоден, только если вложенные деньги приносят больше, чем стоит заём.</p>' +
      '<button class="btn primary big" type="button" data-act="loan-take"' + (avail < B().loan.minLoan ? ' disabled' : '') + '>' + (full ? 'Уже три кредита' : avail < B().loan.minLoan ? 'Лимит исчерпан' : 'Взять кредит') + '</button></section>' +
      (mine ? '<h4 class="sub">Мои кредиты</h4>' + mine : '')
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
        '<div class="trade-qty"><b class="num" data-r="amt">' + big(0) + '</b></div>' +
        '<input class="range" type="range" min="0" max="1000" step="1" value="0" aria-label="Сумма">' +
        '<div class="quick"><button type="button" class="chip-btn" data-p="0.25">25%</button><button type="button" class="chip-btn" data-p="0.5">50%</button><button type="button" class="chip-btn" data-p="0.75">75%</button><button type="button" class="chip-btn" data-p="1">Максимум</button></div>' +
        '<div data-r="sum"></div></div>',
      actions: [{ label: 'Отмена', kind: 'ghost' }, { label: o.ok, kind: 'primary', onClick: () => apply() }],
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
      q('[data-r=sum]').innerHTML = m < (o.min || 100) ? '<p class="hint">Недостаточно денег.</p>' : amount <= 0 ? '<p class="hint">Выбери сумму.</p>' : o.preview(amount);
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
      ok: 'Открыть вклад',
      preview: (a) => {
        const day = Math.round(a * rate);
        return li([
          ['Процент в день', '+' + big(day)],
          ['Ставка', yearly(rate)],
          def.term ? ['За весь срок (' + days(def.term) + ')', '+' + big(day * def.term)] : ['За месяц', '+' + big(day * 30)],
          ['На карте после', big(store().get().cash - a)],
        ]) + (def.term ? '<p class="hint">Деньги вернутся на карту сами через ' + days(def.term) + '. Досрочно можно закрыть со штрафом ' + pct(B().earlyFee, 0) + '.</p>' : '<p class="hint">Снять можно в любой момент без потерь.</p>');
      },
      onOk: (a) => {
        const r = store().dispatch('openDeposit', kind, a);
        if (!r.ok) { G.audio.play('error'); toast(r.reason === 'no-cash' ? 'Не хватает денег.' : 'Сумма меньше минимальной ' + big(B().minDeposit) + '.', 'warn'); return false; }
        G.audio.play('buy'); toast('Вклад открыт: ' + big(a));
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
        title: 'Закрыть вклад досрочно?',
        body: '<p>Вернётся ' + big(d.balance - fee) + ' из ' + big(d.balance) + '. Штраф ' + pct(B().earlyFee, 0) + ' составит ' + big(fee) + ', проценты, которые уже пришли на карту, останутся у тебя.</p><p class="hint">До конца срока ещё ' + days(d.until - s.day) + '.</p>',
        ok: 'Закрыть',
        cancel: 'Оставить',
        danger: true,
      }, () => {
        const r = store().dispatch('withdrawDeposit', uid);
        if (r.ok) { G.audio.play('buy'); toast('Вклад закрыт, на карту ' + big(r.amount - r.fee)); }
      });
      return;
    }
    pickAmount({
      title: def.name,
      lead: 'На счёте ' + big(d.balance) + '. Сними сколько нужно, это бесплатно.',
      max: () => { const x = (store().get().deposits || []).find((y) => y.uid === uid); return x ? x.balance : 0; },
      min: 100,
      ok: 'Снять',
      preview: (a) => li([['На карту', '+' + big(a)], ['Останется на счёте', big(d.balance - a)]]),
      onOk: (a) => {
        const r = store().dispatch('withdrawDeposit', uid, a);
        if (!r.ok) { G.audio.play('error'); return false; }
        G.audio.play('buy'); toast('Снято ' + big(r.amount));
        return true;
      },
    });
  }

  function takeLoan() {
    const s0 = store().get();
    let term = B().loan.terms[1];
    const termBtns = B().loan.terms.map((t) => '<button class="seg-btn' + (t === term ? ' active' : '') + '" type="button" data-term="' + t + '">' + t + ' дн.</button>').join('');
    let api;
    api = pickAmount({
      title: 'Взять кредит',
      lead: 'Деньги придут на карту сразу, а возвращать их придётся каждый вечер вместе с процентами. Лимит зависит от капитала и рейтинга.',
      extra: '<div class="seg">' + termBtns + '</div>',
      max: () => L.creditAvailable(store().get()),
      min: B().loan.minLoan,
      ok: 'Взять',
      preview: (a) => {
        const q = L.loanQuote(store().get(), a, term);
        const cash = store().get().cash;
        return li([
          ['Ставка', pct(q.rate, 3) + ' в день (' + yearly(q.rate) + ')'],
          ['Комиссия за выдачу', big(q.fee)],
          ['Придёт на карту', big(q.payout)],
          ['Платёж в первый день', big(q.daily)],
          ['Переплата за весь срок', big(q.overpay)],
        ]) + '<p class="hint">Платёж в первый день: ' + big(q.daily) + ', дальше он уменьшается вместе с остатком долга. Если не хватит денег, придётся продавать имущество, а в худшем случае это банкротство.</p>';
      },
      onOk: (a) => {
        const r = store().dispatch('takeLoan', a, term);
        if (!r.ok) {
          G.audio.play('error');
          toast(r.reason === 'limit' ? 'Выше лимита: доступно ' + big(r.available) + '.' : r.reason === 'max-loans' ? 'Уже три кредита.' : 'Не получилось взять кредит.', 'warn');
          return false;
        }
        G.audio.play('loan'); toast('Кредит ' + big(a) + ' на ' + days(term) + ', деньги на карте.');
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
      title: 'Погасить кредит',
      lead: 'Остаток долга ' + big(l.balance) + '. Досрочное погашение бесплатное, платежи станут меньше. Полное погашение повышает рейтинг.',
      max: () => { const c = store().get(); const x = (c.loans || []).find((y) => y.uid === uid); return x ? Math.min(x.balance, c.cash) : 0; },
      min: 100,
      ok: 'Погасить',
      preview: (a) => {
        const left = l.balance - a;
        return li([['Спишется', big(a)], ['Останется долга', big(Math.max(0, left))], ['Платёж в день после', left > 0 ? big(L.loanPayment({ ...l, balance: left }).total) : '—']]);
      },
      onOk: (a) => {
        const r = store().dispatch('repayLoan', uid, a);
        if (!r.ok) { G.audio.play('error'); return false; }
        G.audio.play('buy'); G.ui.kit.confetti(r.closed ? 30 : 0); toast(r.closed ? 'Кредит погашен полностью.' : 'Погашено ' + big(r.paid));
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

  // ---------- Таблица богачей ----------
  G.ui.leaderboardMarkup = function (s) {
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
      '<section class="card"><h3>Самые богатые люди ' + L.countryOf(s).of + '</h3>' +
      '<ul class="lb-list">' + list + '</ul>' +
      '<div class="bar"><div class="fill money" style="width:' + share + '%"></div></div>' +
      '<p class="hint">Победа: капитал не ниже ' + U.compact(win) + ' и первое место. Сейчас ты на ' + me.rank + '-м месте. ' +
      (me.rank === 1 ? 'Осталось набрать ' + U.compact(Math.max(0, win - L.netWorth(s))) + '.' : 'Чтобы стать первым, нужно обогнать ' + U.compact(Math.max(topR, win)) + '.') + '</p></section>'
    );
  };
})(typeof window !== 'undefined' ? window : globalThis);
